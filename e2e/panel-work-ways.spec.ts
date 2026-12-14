import type { Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { beside, card, URGENT, withResume } from './panel-page';
import { applicationsWorkedOn, runStatus } from './sites';

/*
 * The how-you-work card's ways of working from their AI, end to end (SPEC 4.14), with its request
 * in the usage log under the application. Their AI is an Anthropic key's stand-in. Nothing
 * reaches a real AI.
 */

const DOES = ['Sort by deadline', 'Ask the skipper first'];
const USES = ['Keeping a crossing on time', 'Keeping the crew calm'];

/** Their AI's stand-in, suggesting `DOES` and `USES`. Gives back what each request asked for. */
async function serveAnthropic(panel: Page) {
  const asked: string[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const shape = JSON.stringify(sent.output_config ?? {});
    asked.push(shape.includes('"does"') ? 'ways' : shape);
    await route.fulfill({
      json: message([{ type: 'text', text: JSON.stringify({ does: DOES, uses: USES }) }]),
    });
  });
  return asked;
}

test.use({ grantedSites: [API_SITES.anthropic] });

test('offers what their AI suggests they do on the how-you-work card, writes only what they tapped, and logs its request against the application', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  await connectAnthropic(page, extensionId);
  let asked: string[] = [];
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/how',
    before: async (opened) => {
      asked = await serveAnthropic(opened);
    },
  });

  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await expect(card(panel).getByRole('heading')).toHaveText(URGENT);
  for (const words of [...DOES, ...USES]) await expect(card(panel).getByText(words)).toBeVisible();
  expect(asked).toEqual(['ways']);

  await card(panel).getByRole('button', { name: 'Sort by deadline' }).click();
  await card(panel).getByRole('button', { name: 'Keeping a crossing on time' }).click();
  await card(panel).getByRole('radio', { name: 'A habit' }).click();
  await card(panel)
    .getByLabel('A real example (optional)')
    .fill('Last winter I moved the refit so the morning run kept going');
  await card(panel).getByRole('button', { name: 'Write it' }).click();
  const draft =
    'I sort by deadline, for keeping a crossing on time. It’s a habit for me. Last winter I moved the refit so the morning run kept going.';
  await expect(card(panel).getByLabel('The answer')).toHaveValue(draft);
  await card(panel).getByRole('button', { name: 'Use this' }).click();
  await expect(job.locator('#question_1')).toHaveValue(draft);

  // Its one request in the usage log under the application.
  await expect(await applicationsWorkedOn(page, extensionId)).toHaveText([/1 request$/]);
});
