import type { Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { writeIn } from '../src/questions/language';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume, putSetting } from './onboarding-steps';
import {
  answerBoards,
  cardIn,
  GREENHOUSE,
  panelBeside,
  runStatus,
  skipTo,
  type StandIn,
} from './sites';
import { putRecord } from './storage';

/*
 * The language of an answer (SPEC 4.14: "Answers are in the language of the question or
 * posting"), in the side panel beside the Greenhouse stand-in. A question too short to tell its
 * own language is answered in its posting's, which the board gives in German. Their AI is an
 * Anthropic key's stand-in, and the board is a stand-in too: nothing reaches a real one.
 */

/** A posting on the stand-in's board whose form asks a question too short to tell its language. */
const GREENHOUSE_GERMAN: StandIn = {
  ...GREENHOUSE,
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/5100',
};
const BOARD_JOB = 'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/5100';
const ABOUT = 'Erzähl uns von dir.';

/** A made-up posting in German, as Greenhouse's board gives one: its HTML, its marks escaped. */
const POSTING = [
  '<p>Wir suchen eine Person, die mit uns und unseren Kunden auf den Fähren arbeitet.</p>',
  '<p>Du bist bei jedem Wetter auf dem Wasser und kennst die Inseln.</p>',
]
  .join('')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

/** A made-up note about them, told in English, as the bank keeps one: every field. */
const NOTE = {
  id: 'about',
  createdAt: 1,
  updatedAt: 1,
  profileId: null,
  shelf: 'about-me',
  label: 'Grew up on the ferries',
  words: 'I grew up on the island ferries, and I’ve crewed them since I left school.',
  where: null,
  taps: [],
  facts: [],
  when: null,
  questionKinds: ['about-you'],
  people: [],
  exactFigures: false,
  private: false,
  source: 'typed',
  uses: [],
};

/** What their AI's stand-in writes. */
const DRAFTED = 'Ich bin mit den Inselfähren aufgewachsen und fahre seit der Schule auf ihnen.';

/** Every piece of text in a request, a line each. */
const textOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'object' && value !== null
      ? Object.values(value).map(textOf).join('\n')
      : '';

/** Their Anthropic key's stand-in: each request to write an answer gets `drafted`, and is kept. */
async function serveAnthropic(panel: Page, drafted: string) {
  const writings: string[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const writes = JSON.stringify(sent.output_config ?? {}).includes('"parts"');
    if (writes) writings.push(textOf(sent));
    const answer = writes ? { fits: true, parts: [drafted] } : {};
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  return writings;
}

test.use({ grantedSites: [API_SITES.anthropic] });

test('answers a question too short to tell its language in its posting’s, from a note told in English', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  await putRecord(page, 'fillfree', 'bank', NOTE);
  // Past the first three cards that show two versions to pick from (DESIGN 6): each draft is one.
  await putSetting(page, 'twoVersionsShown', 3);
  await answerBoards(context, { [BOARD_JOB]: { content: POSTING } });

  const { panel } = await panelBeside(context, extensionId, GREENHOUSE_GERMAN);
  const writings = await serveAnthropic(panel, DRAFTED);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await skipTo(panel, ABOUT);

  await expect(cardIn(panel).getByRole('textbox', { name: ABOUT })).toHaveValue(DRAFTED);
  expect(writings).toHaveLength(1);
  expect(writings[0]).toContain(writeIn('de'));
  expect(writings[0]).not.toContain(writeIn('en'));
});
