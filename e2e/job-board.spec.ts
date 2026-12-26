import { violations } from './accessibility';
import { hostBoard, madeUp } from './board-files';
import { expect, test } from './fixtures';

test('software jobs come to the Jobs page once countries are chosen in Settings', async ({
  context,
  page,
  extensionId,
}) => {
  const files = {
    SE: madeUp(30, 'Ystad, Sweden', { countries: ['SE'] }),
    DE: madeUp(20, 'Kiel, Germany', { countries: ['DE'] }),
    EU: madeUp(5, 'Remote, EU', { regions: ['EU'] }),
  };
  const asked = await hostBoard(context, files);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await page.getByRole('button', { name: 'Choose countries' }).click();
  expect(asked).toEqual(['index.json']);
  await expect(page.getByRole('combobox', { name: 'Find a country' })).toBeFocused();
  expect(await violations(page)).toEqual([]);
  await page.getByRole('option', { name: /^Sweden/ }).click();
  await page.getByRole('option', { name: /^Germany/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Sweden and Germany', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Jobs', exact: true }).click();
  // Those open to all of the EU come with theirs.
  await expect(page.getByText('55 jobs', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Where', exact: true }).fill('Kiel');
  await expect(page.getByText('20 of 55 jobs')).toBeVisible();

  // Here already, so nothing's asked for again.
  const before = asked.length;
  await page.reload();
  await expect(page.getByText('20 of 55 jobs')).toBeVisible();
  expect(asked).toHaveLength(before);
});

test('everywhere’s jobs come in one file, in place of the countries’', async ({
  context,
  page,
  extensionId,
}) => {
  const swedish = madeUp(30, 'Ystad, Sweden', { countries: ['SE'] });
  const files = {
    SE: swedish,
    everywhere: [...swedish, ...madeUp(12, 'Nairobi, Kenya', { countries: ['KE'] })],
  };
  const asked = await hostBoard(context, files);
  // The list names the countries too, so what's under it is read once it's gone.
  const done = async () => {
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('listbox', { name: 'Countries' })).toHaveCount(0);
  };
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await page.getByRole('button', { name: 'Choose countries' }).click();
  await page.getByRole('option', { name: /^Sweden/ }).click();
  await done();
  await expect(page.getByText('Sweden', { exact: true })).toBeVisible();
  await expect.poll(() => asked.filter((name) => name.startsWith('SE-'))).toHaveLength(1);

  asked.length = 0;
  await page.getByRole('button', { name: 'Change countries' }).click();
  await page.getByRole('option', { name: /^Everywhere/ }).click();
  expect(await violations(page)).toEqual([]);
  await done();
  await expect(page.getByText('Everywhere', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Jobs', exact: true }).click();
  await expect(page.getByText('42 jobs', { exact: true })).toBeVisible();
  // The index may be asked about again as the page opens, and no other place's file is.
  expect(asked.filter((name) => name !== 'index.json')).toEqual([
    'everywhere-0123456789ab.json.gz',
  ]);
});
