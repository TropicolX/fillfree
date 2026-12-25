import type { Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { violations } from './accessibility';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { beside, card, CHARTS, SPONSORSHIP, withPilot } from './panel-page';
import { applicationsWorkedOn, runStatus } from './sites';

/*
 * The taps on a question's own card, end to end (SPEC 4.14; DESIGN 6, "Taps on a question's own
 * card"): their AI, an Anthropic key's stand-in, reads the question with the job and the resume,
 * and writes the answer from what's tapped. Nothing reaches a real AI.
 */

const SORT = {
  kind: 'skill-check',
  after: 'which charts you’ve used, and what for',
  taps: ['Radar plotting', 'Tidewater', 'Kelpscript', 'Seamark'],
  more: 'What did you use them for?',
};
const WRITTEN = 'I’ve worked with Tidewater and radar plotting, for planning the night crossings.';
const TYPED = 'planning the night crossings';

/** Their AI's stand-in: what the question is, then its answer. Gives back each request's words. */
async function serveAnthropic(panel: Page) {
  const asked: { kind: 'sort' | 'write'; words: string }[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown; messages?: unknown };
    const kind = JSON.stringify(sent.output_config ?? {}).includes('"taps"') ? 'sort' : 'write';
    asked.push({ kind, words: JSON.stringify(sent.messages) });
    const answer = kind === 'sort' ? SORT : { parts: [WRITTEN] };
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  return asked;
}

test.use({ grantedSites: [API_SITES.anthropic] });

test('offers taps for what they’ve used, and writes the answer from the ones they tap', async ({
  context,
  page,
  extensionId,
}) => {
  await connectAnthropic(page, extensionId);
  await withPilot(page);
  let asked: Awaited<ReturnType<typeof serveAnthropic>> = [];
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/charts',
    before: async (opened) => {
      asked = await serveAnthropic(opened);
    },
  });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  const asking = card(panel);
  await expect(asking.getByRole('heading')).toHaveText(CHARTS);

  // The one the resume shows first, on its own; nothing tapped for them.
  const theirs = asking.getByRole('toolbar', { name: 'On your resume' });
  await expect(theirs.getByRole('button')).toHaveText(['Radar plotting']);
  const others = asking.getByRole('toolbar', { name: 'Others they may look for' });
  await expect(others.getByRole('button')).toHaveText(['Tidewater', 'Kelpscript', 'Seamark']);
  await expect(
    asking.getByText(/^They likely want to know which charts you’ve used/),
  ).toBeVisible();
  await expect(asking.getByRole('button', { pressed: true })).toHaveCount(0);
  expect(await violations(panel)).toEqual([]);

  await theirs.getByRole('button', { name: 'Radar plotting' }).click();
  await others.getByRole('button', { name: 'Tidewater' }).click();
  await asking.getByRole('textbox', { name: 'What did you use them for? (optional)' }).fill(TYPED);
  expect(await violations(panel)).toEqual([]);
  await asking.getByRole('button', { name: 'Write it' }).click();
  const box = asking.getByRole('textbox', { name: CHARTS });
  await expect(box).toHaveValue(WRITTEN);
  await expect(box).toBeFocused();

  // Back to the taps as they were, and written again.
  await asking.getByRole('button', { name: 'Change what I tapped' }).click();
  await expect(asking.getByRole('button', { pressed: true })).toHaveText([
    'Radar plotting',
    'Tidewater',
  ]);
  await expect(asking.getByRole('textbox')).toHaveValue(TYPED);
  await asking.getByRole('button', { name: 'Write it' }).click();
  await expect(box).toHaveValue(WRITTEN);
  await asking.getByRole('button', { name: 'Fill it in' }).click();
  await expect(asking.getByRole('heading')).toHaveText(SPONSORSHIP);
  await expect(job.getByLabel(CHARTS)).toHaveValue(WRITTEN);

  // The question was read once, with the job and their resume; each answer was one request, from
  // what they tapped and typed.
  expect(asked.map(({ kind }) => kind)).toEqual(['sort', 'write', 'write']);
  expect(asked[0]?.words).toContain('Harbour Pilot');
  expect(asked[0]?.words).toContain('Passage planning');
  for (const { words } of asked.slice(1)) {
    expect(words).toContain('Radar plotting\\nTidewater');
    expect(words).toContain(TYPED);
  }
  await expect(await applicationsWorkedOn(page, extensionId)).toHaveText([/3 requests$/]);
});
