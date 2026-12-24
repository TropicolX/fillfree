import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { GREENHOUSE, panelBeside } from './sites';
import { readStore } from './storage';

/*
 * Saving the job on a page fillfree reads by itself, from the side panel: Greenhouse's stand-in,
 * served under its real hostname, so nothing reaches the real board.
 */

test('beside a board’s page, saves its job, shows it saved, and says it’s kept after', async ({
  context,
  page,
  extensionId,
  serviceWorker,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel } = await panelBeside(context, extensionId, GREENHOUSE);

  await panel.getByRole('button', { name: 'Save this job' }).click();

  await expect(panel.getByText('Saved to your applications.')).toBeFocused();
  // Taken back, nothing of it is left, and it's saved again from where it was.
  await panel.getByRole('button', { name: 'Undo' }).click();
  await expect(panel.getByRole('button', { name: 'Save this job' })).toBeFocused();
  expect(await readStore(page, 'fillfree', 'records')).toEqual([]);
  expect(await readStore(page, 'fillfree', 'jobs')).toEqual([]);
  await panel.getByRole('button', { name: 'Save this job' }).click();
  await expect(panel.getByText('Saved to your applications.')).toBeFocused();
  const saved = panel.getByRole('region', { name: 'Harbour Pilot' });
  const open = saved.getByRole('link', { name: 'Open it' });
  await expect(open).toHaveAttribute(
    'href',
    new RegExp(`^chrome-extension://${extensionId}/dashboard\\.html#/applications/.+`, 'u'),
  );
  const address = await open.getAttribute('href');

  await panel.getByRole('button', { name: 'Skip' }).click();
  const kept = panel.getByRole('status').filter({ hasText: 'In your applications' });
  await expect(kept).toBeFocused();
  await expect(panel.getByRole('heading', { level: 1 })).toBeVisible();
  // Opened again, the panel knows from the address alone.
  await panel.reload();
  await expect(kept).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Save this job' })).toHaveCount(0);
  await expect(kept).toContainText('In your applications, at Saved');

  // Moved on the board, in a window of its own, the panel beside the job says where it stands.
  const [inWindow] = await Promise.all([
    context.waitForEvent('page'),
    serviceWorker.evaluate(
      (url) => chrome.windows.create({ url }),
      `chrome-extension://${extensionId}/dashboard.html#/applications`,
    ),
  ]);
  const board = inWindow.getByRole('region', { name: /^Your applications/ });
  await board.getByRole('link', { name: 'Harbour Pilot', exact: true }).hover();
  await board.getByRole('button', { name: 'Move: Harbour Pilot' }).click();
  await inWindow.getByRole('menuitem', { name: 'Interviewing' }).click();
  await expect(kept).toContainText('In your applications, at Interviewing');

  const dashboard = await context.newPage();
  await dashboard.goto(address ?? '');
  await expect(dashboard.getByRole('heading', { name: 'Harbour Pilot' })).toBeVisible();
});
