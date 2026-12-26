import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { setUp } from './agent-setup';
import { lineUp, rowsOf, skipWaits, test } from './queue-steps';

/*
 * SPEC 4.9: "It runs 2 applications at a time by default, and the user can choose 1 to 3. When
 * the AI provider hits a rate limit, the queue slows down instead of failing." The queue's jobs
 * are the Greenhouse stand-in's, and the model's turns are played by the stand-in for OpenRouter,
 * which ends each run with a stop.
 */

/** Chooses how many queued applications run at once in Settings, as a person does, and waits till it's kept. */
async function choosePace(page: Page, extensionId: string, pace: string) {
  const settings = `chrome-extension://${extensionId}/dashboard.html#/settings/applying`;
  await page.goto(settings);
  const section = page.getByRole('region', { name: 'Applying for you' });
  await section.getByText(pace, { exact: true }).click();
  await expect(section.getByRole('radio', { name: pace })).toBeChecked();
  // Kept: it's there in Settings opened again elsewhere, once the write is done.
  const again = await page.context().newPage();
  await again.goto(settings);
  await expect
    .poll(async () => {
      await again.reload();
      return again.getByRole('radio', { name: pace }).isChecked();
    })
    .toBe(true);
  await again.close();
}

/** Each row's state and why, in no particular order. */
const outcomes = async (page: Page) =>
  (await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`).sort();

test('runs no more applications at once than the person chose in Settings', async ({
  page,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await setUp(page, extensionId);
  await choosePace(page, extensionId, 'Three');
  // The model's turns wait, so what's running at once can be counted while it runs.
  const turns = Promise.withResolvers<undefined>();
  openRouter.agentHold = turns.promise;
  const jobs = [1, 2, 3, 4, 5, 6];
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);

  await lineUp(page, jobs);

  // Three reach the model, and no fourth starts while they wait.
  await expect.poll(() => openRouter.seen.agentRequests.length, { timeout: 30_000 }).toBe(3);
  expect((await rowsOf(page)).filter(({ state }) => state === 'running')).toHaveLength(3);
  turns.resolve(undefined);
  let most = 0;
  await expect
    .poll(
      async () => {
        const rows = await rowsOf(page);
        most = Math.max(most, rows.filter(({ state }) => state === 'running').length);
        return rows.filter(({ state }) => state === 'waiting' || state === 'running').length;
      },
      { timeout: 120_000, intervals: [250] },
    )
    .toBe(0);

  expect(most).toBe(3);
  // Each at its form's end, where they're asked what it still needs.
  expect(await outcomes(page)).toEqual(jobs.map(() => 'paused asked'));
});

test('a provider answering with rate limits slows the queue, and every application still finishes', async ({
  page,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(120_000);
  await setUp(page, extensionId);
  // The provider says "too many requests" to the first two turns.
  openRouter.agentLimited = 2;
  const jobs = [1, 2, 3];
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);

  await lineUp(page, jobs);
  // The queue's own slowing down, seen on the rows: each refused turn's application waits in
  // its tab, not before a minute's time, which the test cuts short once it's seen. Nothing below
  // the queue retries an agent's turn.
  const waited: Record<string, number> = {};
  await expect
    .poll(
      async () => {
        Object.assign(waited, await skipWaits(page));
        const rows = await rowsOf(page);
        return rows.filter(({ state }) => state === 'waiting' || state === 'running').length;
      },
      { timeout: 90_000, intervals: [1_000] },
    )
    .toBe(0);

  expect(Object.keys(waited).sort()).toEqual(['Harbour Pilot 1', 'Harbour Pilot 2']);
  // Each was to wait about a minute: what's left once seen is most of it.
  for (const left of Object.values(waited)) expect(left).toBeGreaterThan(45_000);
  // None failed for it: each ran to the model's last turn, the two refused asked again.
  // Each at its form's end, where they're asked what it still needs.
  expect(await outcomes(page)).toEqual(jobs.map(() => 'paused asked'));
  expect(openRouter.agentLimited).toBe(0);
  expect(openRouter.seen.agentRequests).toHaveLength(jobs.length + 2);
});
