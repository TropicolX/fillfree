import { hostBoard, madeUp } from './board-files';
import { expect, test } from './fixtures';
import { hostLogos } from './logos';
import { putSetting } from './onboarding-steps';

/* The companies' logos beside their jobs, from a made-up host. */

test('has a job’s logo beside it, or its company’s initials where there’s none', async ({
  context,
  page,
  extensionId,
}) => {
  const asked = await hostLogos(context);
  await hostBoard(context, { SE: madeUp(20, 'Ystad, Sweden', { countries: ['SE'] }) });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await putSetting(page, 'boardPlaces', ['SE']);
  await putSetting(page, 'feedEmployers', []);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  const row = (company: string) => page.getByRole('listitem').filter({ hasText: company }).first();
  const logo = row('Northwind Freight').locator('img');
  await expect(logo).toBeVisible();
  // It's drawn, and as large as its tile.
  expect(
    await logo.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.clientWidth]),
  ).toEqual([88, 44]);
  await expect(row('Oakum Boats').getByText('OB', { exact: true })).toBeVisible();
  await expect(row('Oakum Boats').locator('img')).toHaveCount(0);
  // Each pack once, though each company has two jobs here, and by its number alone.
  expect(new Set(asked).size).toBe(asked.length);
  for (const path of asked) expect(path).toMatch(/^1\/\d{1,4}\.json\.gz$/);
  // The row is one target, its logo with it: pressed where it is, whatever's on top there.
  const box = await logo.boundingBox();
  if (box === null) throw new Error('The logo isn’t drawn');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/#\/jobs\/./);
});
