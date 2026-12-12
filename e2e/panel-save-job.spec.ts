import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { GREENHOUSE, panelBeside } from './sites';

/*
 * Saving the job on a page fillfree reads by itself, from the side panel: Greenhouse's stand-in,
 * served under its real hostname, so nothing reaches the real board.
 */

test('beside a board’s page, saves its job, shows it saved, and says it’s kept after', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel } = await panelBeside(context, extensionId, GREENHOUSE);

  await panel.getByRole('button', { name: 'Save this job' }).click();

  await expect(panel.getByText('Saved to your applications.')).toBeFocused();
  const saved = panel.getByRole('region', { name: 'Harbour Pilot' });
  const open = saved.getByRole('link', { name: 'Open it' });
  await expect(open).toHaveAttribute(
    'href',
    new RegExp(`^chrome-extension://${extensionId}/dashboard\\.html#/applications/.+`, 'u'),
  );
  const address = await open.getAttribute('href');

  await panel.getByRole('button', { name: 'Done' }).click();
  const kept = panel.getByRole('status').filter({ hasText: 'In your applications' });
  await expect(kept).toBeFocused();
  await expect(panel.getByRole('heading', { level: 1 })).toBeVisible();
  // Opened again, the panel knows from the address alone.
  await panel.reload();
  await expect(kept).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Save this job' })).toHaveCount(0);

  const dashboard = await context.newPage();
  await dashboard.goto(address ?? '');
  await expect(dashboard.getByRole('heading', { name: 'Harbour Pilot' })).toBeVisible();
});
