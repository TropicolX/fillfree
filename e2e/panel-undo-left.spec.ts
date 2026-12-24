import { setUp, test } from './agent-setup';
import { expect } from './fixtures';
import { GREENHOUSE, panelBeside, runStatus } from './sites';

/*
 * An undo of a form with a site's own lists (DESIGN 7, "An undo that left fields in"): on the
 * Greenhouse stand-in the lists that can be cleared are, and “Country”, which keeps its choice as
 * the real one does, is said on a card of its own, ringed on the page, and "Show me" brings it
 * into view. Nothing is submitted.
 */

test('an undo clears a site’s own lists, says the one left in on its own card, and “Show me” brings it into view', async ({
  context,
  page,
  extensionId,
}) => {
  await setUp(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await expect(runStatus(panel)).toHaveText(/^Ready to fill/);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(panel.getByRole('button', { name: 'Undo the fill' })).toBeVisible();

  // The site's own lists hold what the fill chose, each beside a field that stays empty.
  const chosen = job.locator('.single-value');
  expect(await chosen.count()).toBeGreaterThan(2);

  await panel.getByRole('button', { name: 'Undo the fill' }).click();

  const still = panel.getByRole('region', { name: 'Still filled in' });
  await expect(still.getByRole('status')).toHaveText(
    'fillfree couldn’t empty this field. Change it on the page.',
  );
  await expect(still.getByRole('listitem')).toHaveText(/^“Country”Show me$/);
  await expect(still.getByText(/^Code E307/)).toBeVisible();
  // Every other list is as it came, and shut.
  await expect(chosen).toHaveCount(1);
  await expect(job.getByRole('listbox')).toHaveCount(0);
  await expect(still.getByRole('button', { name: 'Show me' })).toHaveCount(1);

  // From the foot of the page, "Show me" brings the field back to the window's middle.
  await job.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
  });
  const field = job.locator('#country');
  const height = job.viewportSize()?.height ?? 0;
  const middle = async () => {
    const box = await field.boundingBox();
    return box === null ? -1 : Math.round(box.y + box.height / 2);
  };
  // Above the window to begin with, so it's "Show me" that brings it.
  expect(await middle()).toBeLessThan(0);
  await still.getByRole('button', { name: 'Show me' }).click();
  await expect.poll(middle).toBeGreaterThan(height / 4);
  expect(await middle()).toBeLessThan((height * 3) / 4);
});
