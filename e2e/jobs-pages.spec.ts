import { violations } from './accessibility';
import { hostBoard, madeUp } from './board-files';
import { CALENDARS, fillDashboard } from './dashboard-content';
import { expect, test } from './fixtures';
import { putSetting, settled } from './onboarding-steps';

/* The Jobs list in pages (SPEC 4.3b; DESIGN 7, "The jobs in pages"), in the built dashboard: each
   page has an address of its own, that back, a reload and another tab keep. */

test.use({ grantedSites: [`${CALENDARS}/*`] });

test('the Jobs list turns page by page, and a job, back and a reload keep the page', async ({
  context,
  page,
  extensionId,
}) => {
  await fillDashboard(page, context, extensionId);
  await hostBoard(context, { DE: madeUp(100, 'Kiel, Germany', { countries: ['DE'] }) });
  await putSetting(page, 'boardPlaces', ['DE']);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await page.reload();
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  const pages = page.getByRole('navigation', { name: 'Pages' });
  /** Whether the first row is this one of the whole list. */
  const startsAt = (place: number) =>
    expect(rows.first()).toHaveAttribute('aria-posinset', String(place));
  await expect(page.getByText(/^1 to 25 of 10\d jobs$/)).toBeVisible();
  await expect(rows).toHaveCount(25);

  await pages.getByRole('link', { name: 'Next' }).click();
  await startsAt(26);
  await expect(page).toHaveURL(/#\/jobs\?page=2$/);
  await expect(rows.first().getByRole('link').first()).toBeFocused();
  await expect(page.getByRole('group', { name: 'Filters' })).toBeInViewport();

  // In another tab, this one where it was.
  const [other] = await Promise.all([
    context.waitForEvent('page'),
    pages.getByRole('link', { name: '5', exact: true }).click({ button: 'middle' }),
  ]);
  await expect(
    other.getByRole('list', { name: 'Jobs' }).getByRole('listitem').first(),
  ).toHaveAttribute('aria-posinset', '101');
  await other.close();
  await startsAt(26);

  // A job opened from the page, and the page again.
  const title = rows.nth(3).getByRole('link').first();
  await title.click();
  await expect(page).toHaveURL(/#\/jobs\/[^?]+\?page=2$/);
  await page.getByRole('link', { name: 'Back to jobs' }).click();
  await startsAt(26);
  await expect(title).toBeFocused();
  await page.reload();
  await startsAt(26);

  await pages.getByRole('link', { name: '3', exact: true }).click();
  await startsAt(51);
  await page.goBack();
  await startsAt(26);
  await page.getByRole('textbox', { name: 'Role or company' }).fill('engineer');
  await startsAt(1);
  await expect(page).toHaveURL(/#\/jobs\?role=engineer$/);

  // The last page has only a few jobs, so it's quick to look over.
  await page.getByRole('button', { name: 'Clear search' }).click();
  await pages.getByRole('link', { name: '5', exact: true }).click();
  await startsAt(101);
  await page.mouse.move(2, 2);
  await settled(page);
  expect(await violations(page)).toEqual([]);
});
