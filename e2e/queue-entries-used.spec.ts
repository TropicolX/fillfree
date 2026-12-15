import { applicationName } from '../src/tracker/record';
import { API, IN_OSLO, setUp } from './agent-setup';
import { expect } from './fixtures';
import { queueTabs, rowsOf, settled, startApplying, test } from './queue-steps';
import { KEPT, REUSED, rowOf } from './reused-answers';
import { answerBoards, siteSaw } from './sites';
import { putRecord, readStore } from './storage';

/*
 * SPEC 4.14: each entry in the bank keeps "which applications used it". A queue of one of the
 * Greenhouse stand-in's postings (job 4300), which asks about a time they took the lead and what
 * draws them to the water. A story of theirs answers the first, written on their AI's stand-in as
 * the run's draft, and what they answered at Harbour Ferries the second, reused but for the
 * company's name. The run fills both and waits at the submit, as the draft is new to the form.
 * Each entry then names the application.
 */

const LED = 'Tell us about a time you took the lead on a crossing.';
const POSTING = 4300;

/** A made-up deckhand's story on the question's theme, as the bank keeps one: every field. */
const STORY = {
  id: 'lead',
  createdAt: 1,
  updatedAt: 1,
  profileId: null,
  shelf: 'stories',
  label: 'Took the night crossing',
  words: 'The skipper was ill, so I took the crossing.',
  // Not at Harbour Ferries: words kept for a company they worked at aren't reused elsewhere.
  where: { kind: 'job', name: 'Island Lines' },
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

/** What their AI's stand-in writes from it. */
const WRITTEN = 'When the skipper was ill, I took the crossing myself.';

test('a story a queued run’s draft was written from shows that application under “Used in”, and an answer it reused names it too', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await setUp(page, extensionId);
  await answerBoards(context, { [`${API}/${String(POSTING)}`]: IN_OSLO });
  openRouter.written = WRITTEN;
  // The model's one turn: the submit, which waits for them, as the draft is new.
  openRouter.agentSteps.push({ action: 'click', on: 'Submit application' });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'bank', KEPT);
  await putRecord(page, 'fillfree', 'bank', STORY);
  const { job, row } = rowOf(POSTING);
  await putRecord(page, 'fillfree', 'jobs', job);
  await putRecord(page, 'fillfree', 'queue', row);
  // Written past Dexie, which a page's live reads don't hear of: the page is read afresh.
  await page.reload();
  await startApplying(page);
  await settled(page);

  expect((await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`)).toEqual([
    'paused ready-to-submit',
  ]);
  // The story's draft is in the form, written once on their AI, and nothing is submitted.
  expect(openRouter.seen.writeRequests).toHaveLength(1);
  const [held] = queueTabs(page);
  const saw = held === undefined ? undefined : await siteSaw(held);
  expect(saw?.submissions).toBe(0);
  expect(saw?.state).toMatchObject({ question_4106: WRITTEN, question_4105: REUSED });

  // The story notes the application's record, whose answer to the question is the draft.
  const story = (await readStore(page, 'fillfree', 'bank', STORY.id)) as typeof STORY;
  expect(story.uses).toHaveLength(1);
  const [use] = story.uses as { applicationId: string; at: number }[];
  const record = (await readStore(page, 'fillfree', 'records', use?.applicationId)) as {
    title: string;
    address: string;
    answers: { question: string; answer: string }[];
  };
  expect(record.address).toBe(row.address);
  expect(record.answers.find(({ question }) => question === LED)?.answer).toBe(WRITTEN);
  // The answer kept from another form, reused here, names the same record.
  const kept = (await readStore(page, 'fillfree', 'bank', KEPT.id)) as typeof KEPT;
  expect(kept.uses).toEqual([{ applicationId: use?.applicationId, at: expect.any(Number) }]);

  // The stories page names it there, with its company, from the job, and the day.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/stories`);
  await page
    .getByRole('region', { name: /^Your stories/ })
    .getByRole('link', { name: STORY.label })
    .click();
  const day = await page.evaluate(
    (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    use?.at ?? 0,
  );
  await expect(page.getByRole('region', { name: 'Used in' })).toHaveText(
    `Used in${applicationName(record)} at ${job.company}${day}`,
  );
});
