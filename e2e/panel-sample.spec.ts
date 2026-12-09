import { expect, test } from './fixtures';
import { spills } from './gallery';

for (const theme of ['light', 'dark'] as const) {
  test(`the reference's side panel, built from components, fits with nothing clipped, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/gallery.html?view=panel&theme=${theme}`);
    await page.evaluate(() => document.fonts.ready);
    const panel = page.getByRole('region', { name: 'Side panel' });

    await expect(panel.getByRole('button', { name: 'Stop' })).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'Product Designer' })).toBeVisible();
    await expect(panel.getByText('82', { exact: true })).toBeVisible();
    await expect(panel.getByRole('region', { name: 'One for you' })).toBeVisible();
    await expect(
      panel.getByRole('list', { name: 'What fillfree did' }).getByRole('listitem'),
    ).toHaveCount(4);
    await expect(panel.getByRole('button', { name: 'Review before submit' })).toBeVisible();

    // Nothing spills out of the panel, and no element's content is wider than the element.
    expect(await spills(panel)).toEqual([]);
  });
}
