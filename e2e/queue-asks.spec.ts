import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { setUp } from './agent-setup';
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
const NO_FORM = { id: 4102, title: 'Harbour Pilot 2' };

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

  await startApplying(page);
  await settled(page);

  // The first ran to the model's last turn without stopping; the second stopped for the question
  // its page asked, before its model was asked anything.
  expect(await standing(page)).toEqual(['paused stopped', 'paused asked']);
  expect(openRouter.seen.agentRequests).toHaveLength(1);
  await expect(page.getByRole('region', { name: /^Needs you/ })).toContainText(
    `It needs you for this: “${WHY}”`,
  );

  // Carried on, it doesn't stop for the same question again: its model answers it.
  await page.getByRole('button', { name: 'Carry on: Harbour Pilot 2' }).click();
  await expect
    .poll(() => standing(page), { timeout: 90_000, intervals: [500] })
    .toEqual(['paused stopped', 'paused stopped']);
  expect(openRouter.seen.agentRequests).toHaveLength(2);
});
