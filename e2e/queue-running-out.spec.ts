import type { Worker } from '@playwright/test';
import { clockTime } from '../src/app/clock';
import { expect, extensionWorker } from './fixtures';
import { API, IN_OSLO, keepAnswer, setUp } from './agent-setup';
import { putSetting } from './onboarding-steps';
import { lineUp, rowsOf, skipWaits, stopWorker, test } from './queue-steps';
import { answerBoards, GREENHOUSE, panelBeside, runStatus } from './sites';

/*
 * Running out (SPEC 4.9): with every free allowance used up, the queue rests with one
 * notification, asks nothing more till the first comes back, then carries on by itself; and
 * meanwhile, filling by hand still works with no AI. The real extension and its background, the
 * stand-in for OpenRouter playing the model and refusing the day's requests till a set time.
 */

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

test('with every free allowance used up, the queue rests with one notification, asks nothing till the first is back, then carries on, and filling by hand works meanwhile', async ({
  page,
  context,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  test.setTimeout(120_000);
  await setUp(page, extensionId);
  await keepAnswer(page);
  const jobs = [1, 2];
  await answerBoards(
    context,
    Object.fromEntries(jobs.map((job) => [`${API}/${String(4100 + job)}`, IN_OSLO])),
  );
  // One at a time, so what the hold keeps from starting is plain.
  await putSetting(page, 'queueAtOnce', 1);
  // OpenRouter's free requests, the only free AI connected, are used up for the next ten minutes: a
  // reset within two minutes of the request is the per-minute limit's, waited out as one, and a slow
  // machine can take a while to get to it.
  const back = Date.now() + 10 * 60_000;
  openRouter.agentUsedUpUntil = back;
  openRouter.agentSteps.push(SUBMIT, SUBMIT);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await recordNotices(serviceWorker);
  // On the person's clock, as the browser has it.
  const locale = await page.evaluate(() => new Intl.DateTimeFormat().resolvedOptions().locale);
  const held = `Your free AIs have used up today’s allowance. It carries on at ${clockTime(back, locale)}.`;

  await lineUp(page, jobs);

  // The first application rests in its tab, the queue is held till the allowance is back, and
  // one notification says so.
  await expect(page.getByText(held)).toBeVisible();
  await expect
    .poll(() => noticesFrom(serviceWorker))
    .toEqual([{ title: 'Your queue is waiting', message: held }]);
  expect((await rowsOf(page)).map(({ state }) => state).sort()).toEqual(['running', 'waiting']);
  expect(openRouter.seen.agentRequests).toHaveLength(1);

  // Meanwhile, filling by hand: the side panel fills what code knows, and asks no AI.
  const chats = openRouter.seen.chats.length;
  const { panel } = await panelBeside(context, extensionId, GREENHOUSE);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  expect(openRouter.seen.chats).toHaveLength(chats);
  // Nothing more was asked of the AI while the queue waited.
  expect(openRouter.seen.agentRequests).toHaveLength(1);

  // The allowance comes back, and the hold's alarm carries the queue on, the first in its tab,
  // then the next. Held for hours, as a day's allowance is, the background has long been stopped
  // by then, as Chrome stops one idle for 30 seconds, and the alarm wakes another: the test stops
  // it, and brings the time the allowance is back to now, with the hold's end and the resting
  // application's wait.
  openRouter.agentUsedUpUntil = undefined;
  const turns = Promise.withResolvers<undefined>();
  openRouter.agentHold = turns.promise;
  await stopWorker(page, serviceWorker);
  await putSetting(page, 'aiSpent', {});
  await putSetting(page, 'queueHeldUntil', Date.now());
  const rested = await skipWaits(page);
  expect(Object.keys(rested)).toEqual(['Harbour Pilot 1']);
  expect(Object.values(rested)[0]).toBeGreaterThan(60_000);
  const woken = await extensionWorker(context, 'fillfree');
  await recordNotices(woken);
  turns.resolve(undefined);
  await expect
    .poll(async () => (await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`), {
      timeout: 60_000,
      intervals: [500],
    })
    .toEqual(['paused ready-to-submit', 'paused ready-to-submit']);
  expect(openRouter.seen.agentRequests).toHaveLength(3);
  // Told once of the hold, then, by the background woken, once the queue was done.
  await expect
    .poll(async () => (await noticesFrom(woken)).map(({ title }) => title))
    .toEqual(['Your queue is done']);
});
