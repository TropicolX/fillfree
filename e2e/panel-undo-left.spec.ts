import { setUp, test } from './agent-setup';
import { expect } from './fixtures';
import { GREENHOUSE, panelBeside, runStatus } from './sites';

/*
 * An undo that couldn't take everything out (DESIGN 7, "An undo that left fields in"): on the
 * Greenhouse stand-in, whose own lists keep a choice once made, the fields left are said on a card
 * of their own, ringed on the page, and "Show me" brings each into view. Nothing is submitted.
 */

test('says what an undo left in on its own card, and “Show me” brings a field into view', async ({
  context,
  page,
  extensionId,
}) => {
  await setUp(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await expect(runStatus(panel)).toHaveText(/^Ready to fill/);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(panel.getByRole('button', { name: 'Undo the fill' })).toBeVisible();

  await panel.getByRole('button', { name: 'Undo the fill' }).click();

  const still = panel.getByRole('region', { name: 'Still filled in' });
  await expect(still.getByRole('status')).toHaveText(
    /^fillfree couldn’t take out what it filled in for .+\. Change it on the page\.$/,
  );
  await expect(still.getByText(/^Code E307/)).toBeVisible();
  // The line over the card counts them, beside what a fill would do now.
  await expect(runStatus(panel)).toHaveText(
    /^Ready to fill \d+ of \d+ fields\. \d+ are filled already\.$/,
  );
  const last = still.getByRole('listitem').last();
  const asked = ((await last.locator('span').first().textContent()) ?? '').replace(/[“”]/g, '');
  expect(asked).not.toBe('');

  // From the top of the page, "Show me" brings the field to the window's middle.
  await job.evaluate(() => {
    window.scrollTo(0, 0);
  });
  const field = job.getByLabel(asked, { exact: true }).first();
  const height = job.viewportSize()?.height ?? 0;
  // Below the window to begin with, so it's "Show me" that brings it.
  expect((await field.boundingBox())?.y ?? 0).toBeGreaterThan(height);
  await last.getByRole('button', { name: 'Show me' }).click();
  await expect
    .poll(async () => {
      const box = await field.boundingBox();
      return box === null ? -1 : Math.round(box.y + box.height / 2);
    })
    .toBeGreaterThan(height / 4);
  const box = await field.boundingBox();
  expect(box === null ? Infinity : box.y + box.height).toBeLessThanOrEqual(height);
});
