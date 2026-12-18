import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { MARKS_FOLDER } from './gallery';
import { findTraces } from './page-traces';
import { GREENHOUSE, LINKEDIN, panelBeside, ringed, runStatus } from './sites';

/*
 * The side panel ringing on the page what a run left for the person, and what it filled unsure
 * of (SPEC 4.7), over the line it holds to the tab: rings after "Fill it", none
 * before, and none once the panel shuts.
 */

const SCREENSHOTS = MARKS_FOLDER;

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

  await panel.close();

  await expect.poll(() => ringed(job)).toBe(false);
});

test('rings nothing on LinkedIn, run or not', async ({ context, page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, LINKEDIN);
  await job.getByRole('button', { name: 'Easy Apply' }).click();
  await panel.getByRole('button', { name: 'Read Easy Apply' }).click();

  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await job.waitForTimeout(300);

  expect(await ringed(job)).toBe(false);
});

// For looking at, when asked for: the rings a run leaves on the page, as the person sees them.
// Kept apart from the tests above, which check the page holds nothing of fillfree's own.
test('a picture of the rings after a run', async ({ context, page, extensionId }) => {
  test.skip(
    SCREENSHOTS === undefined,
    'Only when GALLERY_DIR or MARKS_SCREENSHOTS names a folder.',
  );
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await expect.poll(() => ringed(job)).toBe(true);
  await job.setViewportSize({ width: 1280, height: 2000 });
  await job.screenshot({ path: `${String(SCREENSHOTS)}/rings-after-run.png`, fullPage: true });
});
