import type { BrowserContext, Page } from '@playwright/test';
import { expect } from './fixtures';
import { API, chooseMode, IN_OSLO, keepAnswer, QUESTION, setUp } from './agent-setup';
import { lineUp, rowsOf, skipWaits, test } from './queue-steps';
import { answerBoards } from './sites';
import { putRecord } from './storage';

/*
 * A queue of 20 of the Greenhouse stand-in's jobs in each of the agent's modes (SPEC
 * 4.9), with a LinkedIn job among them, as a backup could bring one. The jobs are placed in Oslo by
 * their board, so the answers saved cover their forms, and the model's turn in each presses its
 * submit. The real extension and its background throughout.
 */

const JOBS = Array.from({ length: 20 }, (_, index) => index + 1);

/** The model's turn on each page: the submit, found by its words in that page's view. */
const SUBMIT = { action: 'click', on: 'Submit application' };

/** Onboarding, the mode chosen as a person chooses it, the boards placing every job, the dashboard. */
async function ready(
  page: Page,
  extensionId: string,
  context: BrowserContext,
  mode?: [string, string?],
) {
  await setUp(page, extensionId);
  if (mode !== undefined) await chooseMode(page, extensionId, ...mode);
  await answerBoards(
    context,
    Object.fromEntries(JOBS.map((job) => [`${API}/${String(4100 + job)}`, IN_OSLO])),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await putRecord(page, 'fillfree', 'queue', {
    id: 'queued-linkedin',
    createdAt: 1_000,
    updatedAt: 1_000,
    address: 'https://www.linkedin.com/jobs/view/4100000000/',
    title: 'Deckhand',
    state: 'waiting',
  });
}

/**
 * Each row's state and why, counted, once nothing is waiting or under way, with each wait for a
 * rate limit cut short once it's seen (`skipWaits`), kept in `waited`.
 */
async function settledCounts(
  page: Page,
  waited: Record<string, number> = {},
): Promise<Record<string, number>> {
  await expect
    .poll(
      async () => {
        Object.assign(waited, await skipWaits(page));
        const rows = await rowsOf(page);
        return rows.filter(({ state }) => state === 'waiting' || state === 'running').length;
      },
      { timeout: 120_000, intervals: [500] },
    )
    .toBe(0);
  const counts: Record<string, number> = {};
  for (const { state, why } of await rowsOf(page)) {
    const key = `${state} ${String(why)}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

test('“review before submit”: 20 run to their submit and wait for the person, one asks, a rate limit only slows it, and LinkedIn is refused', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(300_000);
  await ready(page, extensionId, context);
  await keepAnswer(page);
  // The first turn asked meets "too many requests"; one asks the person a question only they
  // can answer; the rest press their submit.
  openRouter.agentLimited = 1;
  openRouter.agentSteps.push(
    { action: 'ask_user', ids: [], question: 'Which of our two offices would you work from?' },
    ...JOBS.slice(1).map(() => SUBMIT),
  );

  await lineUp(page, JOBS);

  const waited: Record<string, number> = {};
  expect(await settledCounts(page, waited)).toEqual({
    'paused ready-to-submit': 19,
    'paused asked': 1,
    'ended refused': 1,
  });
  // The one refused was to wait about a minute: what's left once seen is most of it.
  expect(Object.values(waited)).toEqual([expect.any(Number)]);
  expect(Object.values(waited)[0]).toBeGreaterThan(45_000);
  // 20 turns answered, and the one refused for the rate limit asked again in its tab.
  expect(openRouter.seen.agentRequests).toHaveLength(21);
  await expect(
    page.getByRole('region', { name: /^Ready to submit/ }).getByRole('listitem'),
  ).toHaveCount(19);
});

test('“Submit for me” with a limit of 10: 10 are sent, the other 10 wait for the person, and LinkedIn is refused', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(300_000);
  await ready(page, extensionId, context, ['Submit for me', '10']);
  await keepAnswer(page);
  openRouter.agentSteps.push(...JOBS.map(() => SUBMIT));

  await lineUp(page, JOBS);

  expect(await settledCounts(page)).toEqual({
    'ended sent': 10,
    'paused daily-cap': 10,
    'ended refused': 1,
  });
});

test('“Review every step”: each of 20 stops before the model’s step for the person, and LinkedIn is refused', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(300_000);
  await ready(page, extensionId, context, ['Review every step']);
  // The model's step in each: its answer to the open question, which the mode holds for the
  // person's OK. A submit, in every mode, stops as ready to submit instead.
  openRouter.agentSteps.push(
    ...JOBS.map(() => ({ action: 'fill', on: QUESTION, value: 'The harbour at first light.' })),
  );

  await lineUp(page, JOBS);

  expect(await settledCounts(page)).toEqual({ 'paused review': 20, 'ended refused': 1 });
});
