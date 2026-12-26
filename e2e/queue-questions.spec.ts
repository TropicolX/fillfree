import type { Worker } from '@playwright/test';
import { expect } from './fixtures';
import { setUp } from './agent-setup';
import { lineUpOnly, rowsOf, test } from './queue-steps';
import { answerBoards, standInQuestions, type ReadField } from './sites';

/*
 * SPEC 4.9: "Before starting, fillfree checks the queued applications for questions that the
 * profile and the answer bank can't cover, and asks them all at once, so the batch can then run
 * without interruptions." The queue's jobs are the Greenhouse stand-in's, whose form its board's
 * API gives, as Greenhouse's does, so what they ask is read before any tab is open.
 */

const AUTHORISED = 'Are you legally authorised to work in the country this job is based in?';
const SPONSORSHIP = 'Will you now or in the future need sponsorship to work there?';

const yesNo = [
  { label: 'Yes', value: 1 },
  { label: 'No', value: 0 },
];

/**
 * The stand-in job's form as Greenhouse's API gives a job's questions: the two the stand-in's
 * page asks about the job's own country, and its open questions, the same for both jobs. Its board
 * doesn't say where the job is, so nothing saved can answer the two: only the person can.
 */
const FORM = {
  questions: [
    {
      label: 'First Name',
      required: true,
      fields: [{ name: 'first_name', type: 'input_text', values: [] }],
    },
    {
      label: AUTHORISED,
      required: true,
      fields: [{ name: 'question_4102', type: 'multi_value_single_select', values: yesNo }],
    },
    {
      label: SPONSORSHIP,
      required: true,
      fields: [{ name: 'question_4103', type: 'multi_value_single_select', values: yesNo }],
    },
    ...standInQuestions(4101),
  ],
};

/** A tab's questions, as fillfree's script there reads them now. */
async function fieldsIn(worker: Worker, tabId: number): Promise<ReadField[]> {
  const reply = await worker.evaluate<{ value: { fields: ReadField[] } }, number>(
    (tab) => chrome.tabs.sendMessage(tab, { fillfree: 1, type: 'readPage', payload: {} }),
    tabId,
  );
  return reply.value.fields;
}

test('asks what only the person can answer before the queue starts, all in one step, then runs to the end without asking again', async ({
  page,
  context,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await setUp(page, extensionId);
  const jobs = [1, 2];
  await answerBoards(
    context,
    Object.fromEntries(
      jobs.map((job) => [
        `https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/${String(4100 + job)}?questions=true`,
        FORM,
      ]),
    ),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);

  await lineUpOnly(page, jobs);

  // Both questions, once for both jobs, a card at a time, before anything has started.
  const before = page.getByRole('region', { name: /^Before fillfree starts/ });
  const question = before.getByRole('heading', { level: 4 });
  await expect(question).toHaveText(AUTHORISED, { timeout: 15_000 });
  await expect(before).toContainText('Asked by Harbour Pilot 1 and Harbour Pilot 2.');
  await before.getByRole('button', { name: 'Yes' }).click();
  await expect(question).toHaveText(SPONSORSHIP);
  await before.getByRole('button', { name: 'No' }).click();
  // Then the why each asks of its own, which nothing of theirs answers: skipped, it's the run's,
  // as one nothing covers is.
  for (const title of ['Harbour Pilot 1', 'Harbour Pilot 2']) {
    await expect(question).toHaveText('What draws you to working on the water?');
    await expect(before).toContainText(`Asked by ${title}`);
    await before.getByRole('button', { name: 'Skip this question' }).click();
  }
  await expect(before).toBeHidden();
  expect((await rowsOf(page)).map(({ state }) => state)).toEqual(['waiting', 'waiting']);
  const why = {
    on: 'What draws you to working on the water?',
    value: 'The harbour at first light.',
  };
  openRouter.agentSteps.push({ action: 'fill', ...why }, { action: 'fill', ...why });
  // Both runs' first turns are waited for, so each has one of those.
  const turns = Promise.withResolvers<undefined>();
  openRouter.agentHold = turns.promise;

  await page.getByRole('button', { name: 'Start applying' }).click();
  await expect.poll(() => openRouter.seen.agentRequests.length, { timeout: 30_000 }).toBe(2);
  turns.resolve(undefined);

  await expect
    .poll(
      async () =>
        (await rowsOf(page)).filter(({ state }) => state === 'waiting' || state === 'running')
          .length,
      { timeout: 120_000, intervals: [500] },
    )
    .toBe(0);
  // Each ran to its form's end, its why written by the model: none stopped to ask.
  expect((await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`)).toEqual([
    'paused ready-to-submit',
    'paused ready-to-submit',
  ]);
  expect(openRouter.seen.agentRequests).toHaveLength(4);
  // What was answered before it started went into both forms, each in its own tab, as the
  // person said it (one tab read proves only one of them).
  const answered = await Promise.all(
    (await rowsOf(page)).map(async ({ tabId }) => {
      const fields = await fieldsIn(serviceWorker, tabId ?? -1);
      const valueOf = (label: string) =>
        fields.find((field) => field.label.startsWith(label))?.value;
      return [valueOf(AUTHORISED), valueOf(SPONSORSHIP)];
    }),
  );
  expect(answered).toEqual([
    ['Yes', 'No'],
    ['Yes', 'No'],
  ]);
});
