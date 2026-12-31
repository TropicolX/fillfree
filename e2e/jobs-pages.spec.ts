import type { BrowserContext, Page } from '@playwright/test';
import { violations } from './accessibility';
import { hostBoard, madeUp, titledApart } from './board-files';
import { CALENDARS, fillDashboard } from './dashboard-content';
import { expect, test } from './fixtures';
import { putSetting, settled } from './onboarding-steps';
import { putRecord, readStore } from './storage';

/* The Jobs list in pages (SPEC 4.3b; DESIGN 7, "The jobs in pages"), in the built dashboard: each
   page has an address of its own, that back, a reload and another tab keep. */

test.use({ grantedSites: [`${CALENDARS}/*`] });

/** A hundred of the board's jobs, and an older one in three places. */
function onBoard() {
  const jobs = titledApart(madeUp(100, 'Kiel, Germany', { countries: ['DE'] }));
  const cooks = madeUp(3, 'Kiel, Germany', { countries: ['DE'] }).flatMap((held) => held.jobs);
  const cook = (job: (typeof cooks)[number], at: number) => ({
    ...{ ...job, job: `cook-${String(at)}`, title: 'Night Cook' },
    places: [`${['Kiel', 'Fjordvik', 'Pellworth'][at] ?? ''}, Germany`],
    postedAt: Date.now() - (9_000 + at) * 3_600_000,
  });
  const [first, ...rest] = jobs;
  return first === undefined
    ? []
    : [{ ...first, jobs: [...first.jobs, ...cooks.map(cook)] }, ...rest];
}

/** The Jobs page at an address of its list, with those jobs and the feed's few, which are older. */
async function openJobs(page: Page, context: BrowserContext, extensionId: string, at = '') {
  await fillDashboard(page, context, extensionId);
  await hostBoard(context, { DE: onBoard() });
  await putSetting(page, 'boardPlaces', ['DE']);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs${at}`);
  await page.reload();
}

test('the Jobs list turns page by page, and a job, back and a reload keep the page', async ({
  context,
  page,
  extensionId,
}) => {
  await openJobs(page, context, extensionId);
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  const pages = page.getByRole('navigation', { name: 'Pages' });
  /** Whether the first row is this one of the whole list. */
  const startsAt = (place: number) =>
    expect(rows.first()).toHaveAttribute('aria-posinset', String(place));
  await expect(page.getByText('1 to 25 of 104 different jobs')).toBeVisible();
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

  await page.getByRole('button', { name: 'Clear search' }).click();
  await pages.getByRole('link', { name: '5', exact: true }).click();
  await startsAt(101);
});

test('a job in many places has one row, whose link lists each of them, and back is where it was', async ({
  context,
  page,
  extensionId,
}) => {
  await openJobs(page, context, extensionId, '?order=newest&page=5');
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  const row = rows.filter({ hasText: 'Night Cook' });
  await expect(row).toHaveCount(1);
  // As it's seen: its words for a list beside an open job are there too, hidden.
  await expect(row).toContainText(/Kiel, Germany\s+and\s2 more places/, { useInnerText: true });
  await row.getByRole('link', { name: /^2 more places/ }).click();
  await expect(rows).toHaveCount(3);
  for (const [at, place] of ['Kiel', 'Fjordvik', 'Pellworth'].entries())
    await expect(rows.nth(at)).toContainText(`${place}, Germany`);
  await expect(rows.first().getByRole('link', { name: 'Night Cook', exact: true })).toBeFocused();
  await expect(page.getByRole('group', { name: 'Filters' })).toBeInViewport();
  await page.reload();
  await expect(rows).toHaveCount(3);
  await page.goBack();
  await expect(row).toHaveCount(1);
  await expect(page).toHaveURL(/#\/jobs\?order=newest&page=5$/);

  // Its own page says so too.
  await row.getByRole('link', { name: 'Night Cook', exact: true }).click();
  const itsPage = page.getByRole('article', { name: 'Night Cook' });
  await expect(itsPage.getByText(/Kiel, Germany and 2 more places/)).toBeVisible();
  await itsPage.getByRole('link', { name: /^2 more places/ }).click();
  await expect(rows).toHaveCount(3);
});

test('“Jobs” pressed in the rail shows the latest jobs, from the top of the list', async ({
  context,
  page,
  extensionId,
}) => {
  await openJobs(page, context, extensionId, '?page=2');
  const line = page.getByRole('main').getByText(/^[\d,]+ jobs$/);
  await expect(line).toHaveText('106 jobs');
  const [first] = (await readStore(page, 'fillfree', 'jobs')) as string[];
  const one = (await readStore(page, 'fillfree', 'jobs', first)) as object;
  const comes = (id: string, title: string) =>
    putRecord(page, 'fillfree', 'jobs', {
      ...one,
      ...{ id, title, source: 'lever', sourceId: `northwind/${id}` },
      ...{ listed: [`lever|northwind/${id}`], createdAt: Date.now(), postedAt: Date.now() },
    });
  await comes('late', 'Lamp Trimmer');
  // The list stays as it is under them, with nothing beside it to press.
  await page.waitForTimeout(500);
  await expect(line).toHaveText('106 jobs');
  await expect(page.getByRole('button', { name: /new job/ })).toHaveCount(0);

  await page.mouse.wheel(0, 900);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  const rail = page.getByRole('navigation', { name: 'fillfree' });
  await rail.getByRole('link', { name: 'Jobs' }).click();
  await expect(line).toHaveText('107 jobs');
  await expect(page).toHaveURL(/#\/jobs$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await page.getByRole('textbox', { name: 'Role or company' }).fill('lamp trimmer');
  await expect(page.getByRole('link', { name: 'Lamp Trimmer', exact: true })).toBeVisible();

  // Nor does the rail say there are more, on another page.
  await rail.getByRole('link', { name: 'Applications' }).click();
  await expect(page).toHaveURL(/#\/applications$/);
  await comes('later', 'Purser');
  await page.waitForTimeout(500);
  await expect(rail.getByRole('link', { name: /^Jobs/ })).toHaveText('Jobs');
});

test('a page of the Jobs list has nothing a screen reader or the eye would miss', async ({
  context,
  page,
  extensionId,
}) => {
  // The last has only a few jobs, so it's quick to look over, and one of them is in many places.
  await openJobs(page, context, extensionId, '?order=newest&page=5');
  const first = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem').first();
  await expect(first).toHaveAttribute('aria-posinset', '101');
  await expect(page.getByRole('link', { name: /^2 more places/ })).toBeVisible();
  await page.mouse.move(2, 2);
  await settled(page);
  expect(await violations(page)).toEqual([]);
});
