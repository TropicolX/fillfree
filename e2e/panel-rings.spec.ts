import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { findTraces } from './page-traces';
import { GREENHOUSE, LINKEDIN, panelBeside, runStatus } from './sites';

/*
 * The side panel ringing on the page what a run left for the person, and what it filled unsure
 * of (SPEC 4.7), over the line it holds to the tab: rings after "Fill it", none
 * before, and none once the panel shuts.
 */

const SCREENSHOTS = process.env['MARKS_SCREENSHOTS'];

/** Whether fillfree's layer is on the page: a bare div at its end, its root closed. */
const ringed = (job: Page) =>
  job.evaluate(() => {
    const last = document.body.lastElementChild;
    return (
      last?.tagName === 'DIV' &&
      last.attributes.length === 0 &&
      last.childNodes.length === 0 &&
      last.shadowRoot === null
    );
  });

test('after a run, rings what’s left on the page, and the rings go when the panel shuts', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await expect(panel.getByRole('button', { name: 'Fill it' })).toBeVisible();
  // Before "Fill it", the panel says what goes in, and nothing is ringed.
  expect(await ringed(job)).toBe(false);

  await panel.getByRole('button', { name: 'Fill it' }).click();

  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await expect.poll(() => ringed(job)).toBe(true);
  expect(await job.evaluate(findTraces)).toEqual([]);
  if (SCREENSHOTS !== undefined) {
    await job.setViewportSize({ width: 1280, height: 2000 });
    await job.screenshot({ path: `${SCREENSHOTS}/rings-after-run.png`, fullPage: true });
  }

  await panel.close();

  await expect.poll(() => ringed(job)).toBe(false);
});

test('rings nothing on LinkedIn, run or not', async ({ context, page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, LINKEDIN);
  await job.getByRole('button', { name: 'Easy Apply' }).click();
  await panel.getByRole('button', { name: 'Read this form' }).click();

  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await job.waitForTimeout(300);

  expect(await ringed(job)).toBe(false);
});
