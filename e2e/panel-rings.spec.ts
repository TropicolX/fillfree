import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { MARKS_FOLDER } from './gallery';
import { findTraces } from './page-traces';
import {
  ASHBY,
  GREENHOUSE,
  LEVER,
  LINKEDIN,
  panelBeside,
  ringed,
  runStatus,
  siteSaw,
  skipEvery,
} from './sites';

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

// Ashby's page has no form for its submit to be in, Lever's submit is a plain button in one, and
// Greenhouse's is the form's own. Other sites drawn as Ashby's say only "Apply" on theirs.
for (const [name, site, words = 'Submit application'] of [
  ['Ashby', ASHBY],
  ['a page like Ashby’s that says “Apply”', ASHBY, 'Apply'],
  ['Greenhouse', GREENHOUSE],
  ['Lever', LEVER],
] as const) {
  test(`with every question filled or skipped on ${name}, brings its submit into the window`, async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, site);
    await job.getByRole('button', { name: 'Submit application' }).evaluate((button, says) => {
      button.textContent = says;
    }, words);
    const submit = job.getByRole('button', { name: words, exact: true });
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText(/^Filled/);
    await job.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await expect(submit).not.toBeInViewport();

    await skipEvery(panel);

    await expect(submit).toBeInViewport({ ratio: 1 });
    expect(await ringed(job)).toBe(true);
    expect((await siteSaw(job)).submissions).toBe(0);
  });
}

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
