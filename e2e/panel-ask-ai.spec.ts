import type { Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { TIMING_WORDS } from '../src/writing/write';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { cardIn, GREENHOUSE, panelBeside, runStatus, siteSaw, skipTo, type StandIn } from './sites';
import { putRecord } from './storage';
import { asksToTell, toldAs } from './told';

/*
 * An open question's answer, drafted and put in (SPEC 4.8, with 4.14's "How fillfree writes"),
 * in the side panel beside the Greenhouse stand-in. Its question's box takes 600 characters, and
 * the line under it asks for three sentences at most. The answer is written from a story in their
 * bank, at a job their resume says they've left, on an Anthropic key's stand-in: nothing reaches
 * a real AI or the real site.
 */

/** A posting on the stand-in's board whose open question has a limit and a rule of its own. */
const GREENHOUSE_LIMITED: StandIn = {
  ...GREENHOUSE,
  address: 'https://job-boards.greenhouse.io/practice-studio/jobs/5200',
};
const LED = 'Tell us about a time you led a change in how your team worked.';

/** A made-up story at the fixture resume's earlier job, as the bank keeps one: every field. */
const STORY = {
  id: 'story-1',
  createdAt: 1,
  updatedAt: 1,
  profileId: null,
  shelf: 'stories',
  label: 'Weekly design reviews',
  words: 'Our handoffs kept slipping, so I set up a weekly review with the engineers.',
  where: { kind: 'job', name: 'Tessel' },
  taps: [],
  facts: [],
  when: null,
  questionKinds: ['a-time-when', 'lead'],
  people: [],
  exactFigures: false,
  private: false,
  source: 'typed',
  uses: [],
};

/** What their AI's stand-in writes, and the draft as they changed it before filling it in. */
const DRAFTED =
  'Handoffs kept slipping, so I set up a weekly review with the engineers. I wanted us all to see the same thing.';
const CHANGED =
  'Handoffs kept slipping, so I started a weekly review with the engineers. I wanted us all to see the same thing.';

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
    const writes = asksToTell(JSON.stringify(sent.output_config ?? {}));
    if (writes) writings.push(textOf(sent));
    const answer = writes ? toldAs(drafted) : {};
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  return writings;
}

test.use({ grantedSites: [API_SITES.anthropic] });

test('drafts an open question’s answer from their story, as their resume and the form say, and puts it in only when they say, as they changed it', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  await putRecord(page, 'fillfree', 'bank', STORY);

  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE_LIMITED);
  const writings = await serveAnthropic(panel, DRAFTED);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await skipTo(panel, LED);

  // The draft, in the card's box and not on the page.
  const box = cardIn(panel).getByRole('textbox', { name: LED });
  await expect(box).toHaveValue(DRAFTED);
  await expect(job.getByLabel(LED)).toHaveValue('');
  // One request, from the story, in the tense their resume gives it, within the form's rule and
  // of a length that fits its box.
  expect(writings).toHaveLength(1);
  const [asked = ''] = writings;
  expect(asked).toContain(STORY.words);
  expect(asked).toContain('Where it happened: Tessel.');
  expect(asked).toContain(TIMING_WORDS.left);
  expect(asked).toContain('The form asks for 3 sentences at most, in all.');
  expect(asked).toMatch(/Between \d+ and \d+ words/u);
  // With the job it's for and their resume, which say what to tell of it.
  expect(asked).toContain('Harbour Pilot, at Practice Studio');
  expect(asked).toContain('Senior Product Designer, Parcel');

  // Changed, then in at their press: as they left it, and nothing sent.
  await box.fill(CHANGED);
  await expect(job.getByLabel(LED)).toHaveValue('');
  await cardIn(panel).getByRole('button', { name: 'Fill it in' }).click();
  await expect(job.getByLabel(LED)).toHaveValue(CHANGED);
  expect((await siteSaw(job)).submissions).toBe(0);
});
