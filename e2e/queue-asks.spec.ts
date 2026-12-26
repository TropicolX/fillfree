import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { API, IN_OSLO, setUp } from './agent-setup';
import { lineUpOnly, rowsOf, startApplying, test } from './queue-steps';
import { answerBoards } from './sites';

/*
 * SPEC 4.14: "In the batch queue (4.9), these are asked before the batch starts wherever the
 * questions are visible. Questions on pages that only appear later pause just that application."
 * Both jobs are the Greenhouse stand-in's, whose page asks the same open question, a why. The
 * first's board gives its whole form, so its why is asked before the start; the second's gives the
 * job without its form, as the other boards do, so its run finds the question on the page and
 * stops for it, while the first runs on.
 */

const WHY = 'What draws you to working on the water?';

/** The second job as its board gives it: the job, and no form. */
const NO_FORM = { id: 4102, title: 'Harbour Pilot 2', ...IN_OSLO };

/** How each row stands, as "state why". */
const standing = async (page: Page) =>
  (await rowsOf(page)).map(({ state, why }) => `${state} ${String(why)}`);

/** Waits till the queue has nothing waiting or running: each application paused or over. */
async function settled(page: Page) {
  await expect
    .poll(
      async () =>
        (await rowsOf(page)).filter(({ state }) => state === 'waiting' || state === 'running')
          .length,
      { timeout: 90_000, intervals: [500] },
    )
    .toBe(0);
}

test('a queue asks what its boards show before it starts, and pauses only the application whose question shows up later', async ({
  page,
  context,
  extensionId,
  openRouter,
}) => {
  test.setTimeout(180_000);
  await setUp(page, extensionId);
  await answerBoards(context, {
    [`${API}/4101`]: IN_OSLO,
    'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4102?questions=true': NO_FORM,
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  await lineUpOnly(page, [1, 2]);

  // Before the start: the question the first job's board shows, for that job alone.
  const before = page.getByRole('region', { name: /^Before fillfree starts/ });
  await expect(before.getByRole('heading', { level: 4 })).toHaveText(WHY, { timeout: 15_000 });
  await expect(before).toContainText('Asked by Harbour Pilot 1.');
  await before.getByRole('button', { name: 'Skip this question' }).click();
  await expect(before).toBeHidden();

  // The model's turns in each, once it's asked: its answer to the why, then that it's done.
  const answer = { action: 'fill', on: WHY, value: 'The harbour at first light.' };
  const stop = { action: 'stop', reason: 'Every answer is in.' };
  openRouter.agentSteps.push(answer, stop, answer, stop);
  await startApplying(page);
  await settled(page);

  // The first ran to its form's end without stopping; the second stopped for the question its
  // page asked, before its model was asked anything, and for its work rights with it, as its
  // board says no place for the job.
  expect(await standing(page)).toEqual(['paused ready-to-submit', 'paused asked']);
  expect(openRouter.seen.agentRequests).toHaveLength(2);
  await expect(page.getByRole('region', { name: /^Needs you/ })).toContainText(
    'It needs you for 3 questions on the page.',
  );

  // Carried on, it doesn't stop for the same questions again: its model answers the why, and the
  // rest are theirs, at the submit.
  await page.getByRole('button', { name: 'Carry on: Harbour Pilot 2' }).click();
  await expect
    .poll(() => standing(page), { timeout: 90_000, intervals: [500] })
    .toEqual(['paused ready-to-submit', 'paused ready-to-submit']);
  expect(openRouter.seen.agentRequests).toHaveLength(4);
});
