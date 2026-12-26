import type { Worker } from '@playwright/test';
import { expect } from './fixtures';
import { API, chooseMode, IN_OSLO, keepAnswer, setUp } from './agent-setup';
import { lineUp, rowsOf, test } from './queue-steps';
import { answerBoards } from './sites';
import { putRecord } from './storage';

/*
 * SPEC 4.9: "A pause ... holds only that application. The rest of the queue keeps going. Each
 * pause sends the notification above and appears in a "one for you" list", and "When the queue
 * is done, one notification sums it up: submitted, waiting for review, needs you, and skipped
 * (with the reason). Inside a queue, a finished application sends no notification of its own."
 */

const QUESTION = 'Which of our two offices would you work from?';

/** The model's turn that presses the submit, found by its words in that page's view. */
const SUBMIT = { action: 'click', on: 'Submit application' };

/** Keeps every notification fillfree's background sends, in `sentNotices`, as well as sending it. */
const recordNotices = (worker: Worker) =>
  worker.evaluate(() => {
    const sent: { title?: string; message?: string }[] = [];
    Object.assign(globalThis, { sentNotices: sent });
    const send = chrome.notifications.create.bind(chrome.notifications);
    Object.assign(chrome.notifications, {
      create: (id: string, options: chrome.notifications.NotificationCreateOptions) => {
        sent.push({ title: options.title, message: options.message });
        return send(id, options);
      },
    });
  });

const noticesFrom = (worker: Worker) =>
  worker.evaluate(
    () =>
      (globalThis as unknown as { sentNotices: { title: string; message: string }[] }).sentNotices,
  );

test('a mixed queue tells of each pause and sums itself up once, with nothing of its own for a finished application', async ({
  page,
  context,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await setUp(page, extensionId);
  await keepAnswer(page);
  await chooseMode(page, extensionId, 'Submit for me', '1');
  const jobs = [1, 2, 3];
  await answerBoards(
    context,
    Object.fromEntries(jobs.map((job) => [`${API}/${String(4100 + job)}`, IN_OSLO])),
  );
  // One job's turn asks the person a question only they can answer; the others press submit:
  // one is sent, and today's limit of 1 holds the other for the person.
  openRouter.agentSteps.push({ action: 'ask_user', ids: [], question: QUESTION }, SUBMIT, SUBMIT);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  // And a LinkedIn job, as a backup could bring one: the queue refuses it (SPEC 2.4).
  await putRecord(page, 'fillfree', 'queue', {
    id: 'queued-linkedin',
    createdAt: 1_000,
    updatedAt: 1_000,
    address: 'https://www.linkedin.com/jobs/view/4100000000/',
    title: 'Deckhand',
    state: 'waiting',
  });
  await recordNotices(serviceWorker);

  await lineUp(page, jobs);
  await expect
    .poll(
      async () =>
        (await rowsOf(page)).filter(({ state }) => state === 'waiting' || state === 'running')
          .length,
      { timeout: 120_000, intervals: [500] },
    )
    .toBe(0);

  const rows = await rowsOf(page);
  expect(rows.map(({ state, why }) => `${state} ${String(why)}`).sort()).toEqual([
    'ended refused',
    'ended sent',
    'paused asked',
    'paused daily-cap',
  ]);
  const asked = rows.find(({ why }) => why === 'asked')?.title;
  // The paused one held only itself, and is in the list of what needs the person.
  await expect(page.getByRole('region', { name: /^Needs you/ })).toContainText(QUESTION);
  // One notification for the pause, none for the one sent nor the one ready to submit, and one
  // that sums the queue up, once, as it turns itself off.
  await expect.poll(() => noticesFrom(serviceWorker)).toHaveLength(2);
  expect(await noticesFrom(serviceWorker)).toEqual([
    // Its AI's words, said to be its AI's, as its row has no card for them.
    { title: asked, message: `Your AI asks: “${QUESTION}”` },
    {
      title: 'Your queue is done',
      message:
        '1 sent. 1 is ready for you to submit. 1 needs you. 1 LinkedIn job skipped: LinkedIn jobs stay hands-on.',
    },
  ]);
});
