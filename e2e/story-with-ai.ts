import type { BrowserContext, Locator, Page, Route } from '@playwright/test';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect } from './fixtures';
import { giveResume } from './onboarding-steps';
import { cardIn, runStatus, skipTo } from './sites';
import { TAPPED_TOLD, TAPS } from './three-taps';
import { asksToTell, toldAs } from './told';

/*
 * A story told in three taps with their AI connected, for the walks that show what's on screen
 * while it works (the panel's gallery and strips): an Anthropic key's stand-in, which answers when
 * it's told to.
 */

/** The question on the stand-in's form that a story answers. */
export const LED = 'Tell us about a time you took the lead on a crossing.';

/** Alex Rivera's resume read and their Anthropic key connected, with no AI in the browser. */
export async function withTheirAi(context: BrowserContext, page: Page, extensionId: string) {
  await context.addInitScript(() => {
    Reflect.deleteProperty(globalThis, 'LanguageModel');
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
}

/**
 * The story told on the panel beside the posting, up to its last tap, how it ended. Gives back the
 * card, and `answers`, which lets their AI write the answer: it says nothing of it until then.
 */
export async function tappedToItsEnd(panel: Page): Promise<{ card: Locator; answers: () => void }> {
  let asked = Promise.withResolvers<undefined>();
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const format = JSON.stringify(
      (route.request().postDataJSON() as { output_config?: unknown }).output_config ?? {},
    );
    const tells = asksToTell(format);
    // What could be tapped is asked for as the form is read, and the story is told without it.
    if (tells) await asked.promise;
    const answer = tells ? toldAs(TAPPED_TOLD) : {};
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/u);
  await skipTo(panel, LED);
  const card = cardIn(panel);
  await card.getByRole('button', { name: TAPS.about, exact: true }).click();
  await card.getByRole('button', { name: TAPS.did, exact: true }).click();
  await expect(card.getByRole('button', { name: TAPS.ended, exact: true })).toBeVisible();
  return {
    card,
    answers: () => {
      asked.resolve(undefined);
      asked = Promise.withResolvers<undefined>();
    },
  };
}
