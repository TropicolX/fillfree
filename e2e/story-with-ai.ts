import type { BrowserContext, Locator, Page, Route } from '@playwright/test';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect } from './fixtures';
import { giveResume, putSetting } from './onboarding-steps';
import { cardIn, runStatus, skipTo } from './sites';

/*
 * The story card with their AI connected, for the walks that show what's on screen while it works
 * (the panel's gallery and strips): an Anthropic key's stand-in, which answers when it's told to.
 */

/** The question on the stand-in's form that a story answers. */
export const LED = 'Tell us about a time you took the lead on a crossing.';
const HEARD = ['route screen kept crashing', 'a short call each morning', 'two engineers'];
const WRITTEN =
  'A week before the holiday rush, our driver app’s route screen kept crashing, and the lead who owned it was off sick. I ran a short call each morning with the two engineers and redrew the screen so it loaded one stop at a time. It shipped on time, and the drivers had a screen they could trust for the busiest week of the year.';

/** Alex Rivera's resume read and their Anthropic key connected, with no AI in the browser. */
export async function withTheirAi(context: BrowserContext, page: Page, extensionId: string) {
  await context.addInitScript(() => {
    Reflect.deleteProperty(globalThis, 'LanguageModel');
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  // Past the first three cards that show two versions to pick from: the story's draft is one.
  await putSetting(page, 'twoVersionsShown', 3);
}

/**
 * The story told on the panel beside the posting, up to its last question, how it ended. Gives
 * back the card, and `answers`, which lets their AI answer what it's been asked: it says nothing
 * until then.
 */
export async function toldToItsEnd(panel: Page): Promise<{ card: Locator; answers: () => void }> {
  let asked = Promise.withResolvers<undefined>();
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const format = JSON.stringify(
      (route.request().postDataJSON() as { output_config?: unknown }).output_config ?? {},
    );
    await asked.promise;
    const answer = format.includes('"facts"') ? { facts: HEARD } : { parts: [WRITTEN] };
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/u);
  await skipTo(panel, LED);
  const card = cardIn(panel);
  await card.getByRole('button', { name: 'Someone was stuck and you stepped in' }).click();
  await card.getByRole('button', { name: 'Parcel' }).click();
  await card
    .getByLabel('Tell me what happened, like you’d tell a friend.')
    .fill(
      'A week before the holiday rush the driver app’s route screen kept crashing, and the lead who owned it was off sick',
    );
  await card.getByRole('button', { name: 'Next' }).click();
  await card
    .getByRole('textbox', { name: 'What was your part?' })
    .fill(
      'I ran a short call each morning with the two engineers and redrew the screen to load one stop at a time',
    );
  await card.getByRole('button', { name: 'Next' }).click();
  await expect(card.getByRole('button', { name: 'Shipped on time' })).toBeVisible();
  return {
    card,
    answers: () => {
      asked.resolve(undefined);
      asked = Promise.withResolvers<undefined>();
    },
  };
}
