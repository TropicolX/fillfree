import { expect, test, withMotion } from './fixtures';
import { openGallery } from './gallery';

for (const theme of ['light', 'dark'] as const) {
  test(`loading shows still shapes in the final layout's place, and says so once, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await withMotion(page);
    await openGallery(page, extensionId, theme);
    const section = page.getByRole('region', { name: 'Loading' });

    // Screen readers hear one status, outside any busy region that could hold it back, and the
    // shapes are hidden from them.
    const status = section.getByRole('status');
    await expect(status).toHaveText('Loading the job');
    expect(await status.evaluate((element) => element.closest('[aria-busy="true"]'))).toBeNull();
    await expect(section.locator('[aria-hidden="true"] [data-type]')).toHaveCount(4);

    // The badge's skeleton has the real fit badge's box.
    const real = await page
      .getByRole('region', { name: 'Progress' })
      .getByText('82', { exact: true })
      .boundingBox();
    const shape = await section.locator('[data-type="badge"]').boundingBox();
    expect(Math.abs((shape?.width ?? 0) - (real?.width ?? 0))).toBeLessThan(1);
    expect(Math.abs((shape?.height ?? 0) - (real?.height ?? 0))).toBeLessThan(1);

    // Still: nothing animates, so nothing depends on motion (DESIGN.md section 5).
    const animations = await section
      .locator('[data-type]')
      .evaluateAll((shapes) => shapes.map((shape) => getComputedStyle(shape).animationName));
    expect(new Set(animations)).toEqual(new Set(['none']));
  });
}
