import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { API, chooseMode, IN_OSLO, keepAnswer, setUp } from './agent-setup';
import { lineUp, queueTabs, rowsOf, settled, test } from './queue-steps';
import { answerBoards, siteSaw } from './sites';
import { readStore } from './storage';

/*
 * SPEC 4.9: "In "review before submit" mode, finished applications wait in a "ready to submit"
 * list where the user reviews and submits each one. Auto-submit keeps its daily cap and its
 * ATS-only rule." The queue's jobs are the Greenhouse stand-in's, placed in Oslo by their board,
 * so the answers saved cover the form, and the model's one turn in each presses its submit.
 */

/** The model's turn on each page: the submit, found by its words in that page's view. */
const SUBMIT = { action: 'click', on: 'Submit application' };

/** Today's counts of fills started and finished, as fillfree's database holds them. */
async function fillsToday(page: Page): Promise<Record<string, number>> {
  const [day] = ((await readStore(page, 'fillfree', 'totals')) as string[] | undefined) ?? [];
  if (day === undefined) return {};
  const { counts } = (await readStore(page, 'fillfree', 'totals', day)) as {
    counts: Record<string, number>;
  };
  return Object.fromEntries(
    Object.entries(counts).filter(([name]) => /^fills (started|finished):/u.test(name)),
  );
}

/** Each row's state and why, as the queue keeps them, in no particular order. */
const outcomes = async (page: Page) =>
  (await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`).sort();

test('a “review before submit” queue submits nothing itself, and lists every finished application ready to submit', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await setUp(page, extensionId);
  await keepAnswer(page);
  const jobs = [1, 2, 3];
  await answerBoards(
    context,
    Object.fromEntries(jobs.map((job) => [`${API}/${String(4100 + job)}`, IN_OSLO])),
  );
  openRouter.agentSteps.push(...jobs.map(() => SUBMIT));
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);

  await lineUp(page, jobs);
  await settled(page);

  // Each stopped before its submit, the press the model asked for left to the person.
  expect(await outcomes(page)).toEqual(jobs.map(() => 'paused ready-to-submit'));
  const tabs = queueTabs(page);
  expect(tabs).toHaveLength(3);
  for (const tab of tabs) expect((await siteSaw(tab)).submissions).toBe(0);
  // All three in the page's "Ready to submit" list, for the person to check and send.
  const ready = page.getByRole('region', { name: /^Ready to submit/ });
  await expect(ready.getByRole('listitem')).toHaveCount(3);
});

test('a “Submit for me” queue sends until the day’s limit, then leaves the rest for the person', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(150_000);
  await setUp(page, extensionId);
  await keepAnswer(page);
  await chooseMode(page, extensionId, 'Submit for me', '1');
  const jobs = [1, 2];
  await answerBoards(
    context,
    Object.fromEntries(jobs.map((job) => [`${API}/${String(4100 + job)}`, IN_OSLO])),
  );
  openRouter.agentSteps.push(...jobs.map(() => SUBMIT));
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);

  await lineUp(page, jobs);
  await settled(page);

  // Two at once, both reach their submit: one is sent, and today's limit of 1 holds the other.
  expect(await outcomes(page)).toEqual(['ended sent', 'paused daily-cap']);
  // The one sent is over, its tab closed, which comes just after its row says so; the one held is
  // in its tab, not submitted.
  await expect.poll(() => queueTabs(page).length).toBe(1);
  const [held] = queueTabs(page);
  expect(held === undefined ? undefined : (await siteSaw(held)).submissions).toBe(0);
  await expect(page.getByRole('region', { name: /^Ready to submit/ })).toContainText(
    'That’s today’s limit of applications fillfree sends for you.',
  );
  // In the day's totals (SPEC 2.9), each run a fill on Greenhouse, and each one finished: the one
  // sent, and the one that reached its submit at the limit.
  await expect
    .poll(() => fillsToday(page))
    .toEqual({ 'fills started: Greenhouse': 2, 'fills finished: Greenhouse': 2 });
});
