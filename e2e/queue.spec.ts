import type { Page, Worker } from '@playwright/test';
import { expect, extensionWorker } from './fixtures';
import { QUESTION, setUp } from './agent-setup';
import { lineUp, rowsOf, test } from './queue-steps';

/*
 * The agent's queue run from the background (SPEC 4.9's batch applying): the real
 * extension, its runner and the agent in each tab, the model's turns played by the stand-in for
 * OpenRouter, and the Greenhouse stand-in served under its real host for the tabs the queue
 * opens itself.
 */

/**
 * Stops fillfree's service worker, as the browser does to one it puts to sleep: by its version,
 * from one of fillfree's pages.
 */
async function stopWorker(page: Page, worker: Worker) {
  const devTools = await page.context().newCDPSession(page);
  const statuses: { versionId: string; scriptURL: string; runningStatus: string }[] = [];
  devTools.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
    statuses.push(...versions);
  });
  await devTools.send('ServiceWorker.enable');
  const status = () => statuses.findLast(({ scriptURL }) => scriptURL === worker.url());
  await expect.poll(() => status()?.runningStatus).toBe('running');
  await devTools.send('ServiceWorker.stopWorker', { versionId: status()?.versionId ?? '' });
  await expect.poll(() => status()?.runningStatus).toBe('stopped');
  await devTools.detach();
}

/** The window that has focus, as the browser says. */
const focusedWindow = (worker: Worker) =>
  worker.evaluate(async () => (await chrome.windows.getLastFocused()).id);

test('a queue of 20 runs to its end, two at a time in a window of its own, while the person works in another tab', async ({
  page,
  context,
  extensionId,
  serviceWorker,
  openRouter,
  sites,
}) => {
  test.setTimeout(180_000);
  await setUp(page, extensionId);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  // The person goes on in a tab of their own while the queue works, typing, and keeps their
  // window.
  const working = await context.newPage();
  await working.setContent('<label>Notes <textarea></textarea></label>');
  const notes = working.getByRole('textbox', { name: 'Notes' });
  const mine = await focusedWindow(serviceWorker);
  const jobs = Array.from({ length: 20 }, (_, index) => index + 1);

  await lineUp(page, jobs);

  let typed = '';
  let most = 0;
  const focus = new Set<number | undefined>();
  await expect
    .poll(
      async () => {
        await notes.pressSequentially('a');
        typed += 'a';
        const rows = await rowsOf(page);
        most = Math.max(most, rows.filter(({ state }) => state === 'running').length);
        focus.add(await focusedWindow(serviceWorker));
        return rows.filter(({ state }) => state === 'waiting' || state === 'running').length;
      },
      { timeout: 150_000, intervals: [250] },
    )
    .toBe(0);

  const rows = await rowsOf(page);
  // Each was worked on and left for the person in its tab: code filled what it knew, and the
  // model's turn said it was done, as the stand-in's script ends.
  expect(rows.map(({ state, why }) => `${state} ${String(why)}`)).toEqual(
    jobs.map(() => 'paused stopped'),
  );
  expect(openRouter.seen.agentRequests).toHaveLength(20);
  expect(most).toBe(2);
  const windows = new Set(rows.map(({ windowId }) => windowId));
  expect(windows.size).toBe(1);
  expect(windows.has(mine)).toBe(false);
  expect(new Set(rows.map(({ tabId }) => tabId)).size).toBe(20);
  expect(sites.asked.filter((address) => address.includes('/practice-studio/jobs/'))).toHaveLength(
    20,
  );
  // Focus never moved to the queue's window, and nothing the person typed went astray.
  expect([...focus]).toEqual([mine]);
  await expect(notes).toHaveValue(typed);
});

test('a queue carries on after the browser stops its service worker mid-run', async ({
  page,
  context,
  extensionId,
  serviceWorker,
  openRouter,
  sites,
}) => {
  test.setTimeout(180_000);
  await setUp(page, extensionId);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  // The model's turns wait, so the worker is stopped with two runs under way.
  const turns = Promise.withResolvers<undefined>();
  openRouter.agentHold = turns.promise;
  await serviceWorker.evaluate(() => Object.assign(globalThis, { firstWorker: true }));

  await lineUp(page, [1, 2, 3, 4]);
  // Two runs reach the model once their tabs have loaded and code has filled them, which on a
  // machine busy with the rest of the suite can take longer than a poll's 5 seconds.
  await expect.poll(() => openRouter.seen.agentRequests.length, { timeout: 30_000 }).toBe(2);
  await stopWorker(page, serviceWorker);
  turns.resolve(undefined);

  // Within the minute, the alarm the browser kept starts a new worker. It carries the two on in
  // their tabs and runs the other two.
  await expect
    .poll(async () => (await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`), {
      timeout: 100_000,
      intervals: [1_000],
    })
    .toEqual(['paused stopped', 'paused stopped', 'paused stopped', 'paused stopped']);
  const woken = await extensionWorker(context, 'fillfree');
  expect(await woken.evaluate(() => 'firstWorker' in globalThis)).toBe(false);
  // The two under way weren't opened again: their turns were asked again in the tabs they had.
  expect(sites.asked.filter((address) => address.includes('/practice-studio/jobs/'))).toHaveLength(
    4,
  );
  expect(openRouter.seen.agentRequests).toHaveLength(6);
  expect(new Set((await rowsOf(page)).map(({ tabId }) => tabId)).size).toBe(4);
});

test.describe('in the background', () => {
  // Playwright fits a new page's window to a viewport, which would bring the minimised window
  // back as the queue opens a tab in it.
  test.use({ viewport: null });

  test('a queue finishes covered, then minimised, with its tabs slowed and two stopped for a time', async ({
    page,
    context,
    extensionId,
    serviceWorker,
    openRouter,
  }) => {
    test.setTimeout(180_000);
    await setUp(page, extensionId);
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    const mine = await focusedWindow(serviceWorker);
    // Playwright's Chromium never hides, slows or freezes a page itself, so the test does what
    // Chrome does to a queue in the background: each tab it opens runs 20 times slower, as a
    // background tab's work is put back.
    // Nothing else opens a tab from here on, so every new one is the queue's.
    const tabs: Page[] = [];
    const slowed: Promise<unknown>[] = [];
    context.on('page', (tab) => {
      tabs.push(tab);
      slowed.push(
        context
          .newCDPSession(tab)
          .then((devTools) => devTools.send('Emulation.setCPUThrottlingRate', { rate: 20 })),
      );
    });
    // The first two runs fill the open question, each once its turn is let go.
    const turns = Promise.withResolvers<undefined>();
    openRouter.agentHold = turns.promise;
    openRouter.agentSteps = [
      { action: 'fill', on: QUESTION, value: 'Open water.' },
      { action: 'fill', on: QUESTION, value: 'Open water.' },
    ];

    await lineUp(page, [1, 2, 3, 4]);
    // Its tabs run 20 times slower from the moment they open, so reaching the model takes them
    // longer than a poll's 5 seconds when the rest of the suite is running too.
    await expect.poll(() => openRouter.seen.agentRequests.length, { timeout: 30_000 }).toBe(2);
    // The two under way are the queue's first two jobs, each in its own slowed tab.
    await Promise.all(slowed);
    expect(tabs.map((tab) => new URL(tab.url()).pathname)).toEqual([
      '/practice-studio/jobs/4101',
      '/practice-studio/jobs/4102',
    ]);
    // The person's window covers the queue's, in its place and with focus, and both pages under
    // way stop dead for 8 seconds, as a frozen page's script does: nothing in them answers until
    // it's over.
    const queueWindow =
      (await rowsOf(page)).find(({ windowId }) => windowId !== undefined)?.windowId ?? 0;
    await serviceWorker.evaluate(
      async ({ under, over }) => {
        const { left, top, width, height } = await chrome.windows.get(under);
        await chrome.windows.update(over, { left, top, width, height, focused: true });
      },
      { under: queueWindow, over: mine ?? 0 },
    );
    const stopped = tabs.slice(0, 2).map((tab) =>
      tab.evaluate(() => {
        const until = Date.now() + 8_000;
        while (Date.now() < until) {
          // Nothing else on this page runs meanwhile.
        }
      }),
    );
    turns.resolve(undefined);
    // Once those two are done, the person minimises the queue's window for the rest.
    await expect
      .poll(async () => (await rowsOf(page)).filter(({ state }) => state === 'paused').length, {
        timeout: 60_000,
      })
      .toBeGreaterThanOrEqual(2);
    await serviceWorker.evaluate(
      (id) => chrome.windows.update(id, { state: 'minimized' }),
      queueWindow,
    );

    await expect
      .poll(async () => (await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`), {
        timeout: 120_000,
        intervals: [1_000],
      })
      .toEqual(['paused stopped', 'paused stopped', 'paused stopped', 'paused stopped']);
    await Promise.all(stopped);
    await Promise.all(slowed);
    expect(tabs).toHaveLength(4);
    // The fills waited for their pages, and went in.
    for (const tab of tabs.slice(0, 2)) {
      await expect(tab.getByRole('textbox', { name: QUESTION })).toHaveValue('Open water.');
    }
    // Its window stayed minimised, and focus never moved there.
    expect(
      await serviceWorker.evaluate(async (id) => (await chrome.windows.get(id)).state, queueWindow),
    ).toBe('minimized');
    expect(await focusedWindow(serviceWorker)).toBe(mine);
  });
});
