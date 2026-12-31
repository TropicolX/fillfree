import { hostBoard, madeUp, titledApart } from './board-files';
import { CALENDARS, fillDashboard } from './dashboard-content';
import { expect, test } from './fixtures';
import { putSetting } from './onboarding-steps';
import {
  BETWEEN_KEYS,
  FOUND,
  TURNED_WITHIN,
  framesScrolling,
  slowAndTimed,
  slowest,
  slowestTurn,
} from './press-times';

/*
 * The Jobs page with 50,000 of the job board's jobs (SPEC 4.3b), more than the board has, all of
 * them chosen and each with its fit worked out. Timed on a processor slowed four times, as
 * `feed-many-jobs` is with the feed's: each key and each filter shows its answer within 200 ms, and
 * a page turned shows within 300, scrolling with its frames on time.
 */

/** How long a press may take to show its answer before it feels slow. */
const ANSWERED_WITHIN = 200;

const KEYS = ['keydown', 'keyup', FOUND];
const PRESSES = ['pointerdown', 'pointerup', 'click', FOUND];

const JOBS = titledApart([
  ...madeUp(24_000, 'Austin, TX', { countries: ['US'] }),
  ...madeUp(8_000, 'London, UK', { countries: ['GB'] }),
  ...madeUp(6_000, 'Bengaluru', { countries: ['IN'] }),
  ...madeUp(5_000, 'Munich, Germany', { countries: ['DE'] }),
  ...madeUp(4_000, 'Malmö, Sweden', { countries: ['SE'] }),
  ...madeUp(2_000, 'Remote, Europe', { regions: ['europe'] }),
  ...madeUp(1_000, 'Remote', {}),
]);

test.use({ grantedSites: [`${CALENDARS}/*`] });

test('the Jobs page answers each key and filter within 200 ms and turns the pages of 50,000 jobs, on a slower processor @timed', async ({
  context,
  page,
  extensionId,
}) => {
  test.setTimeout(120_000);
  await fillDashboard(page, context, extensionId);
  await hostBoard(context, { everywhere: JOBS });
  await putSetting(page, 'boardPlaces', ['everywhere']);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await page.reload();
  const count = (words: RegExp) => page.getByRole('paragraph').getByText(words);
  // The feed has a few of its own.
  const all = count(/^50,0\d\d jobs$/);
  const some = count(/^[\d,]+ of 50,0\d\d jobs$/);
  await expect(all).toBeVisible({ timeout: 60_000 });

  // The board is here now, so it's the page that's timed, not the download.
  await slowAndTimed(page);
  await page.reload();
  await expect(all).toBeVisible({ timeout: 30_000 });
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  await expect(rows.first()).toBeVisible();
  // A moment to look, as anyone takes: each job's words are read in it, for the search.
  await page.waitForTimeout(1000);

  const answers = async (kinds: readonly string[]) => {
    expect(await slowest(page, kinds)).toBeLessThan(ANSWERED_WITHIN);
  };
  const role = page.getByRole('textbox', { name: 'Role or company' });
  await role.click();
  await slowest(page, []);
  await page.keyboard.type('backend', { delay: BETWEEN_KEYS });
  await expect(some).toBeVisible();
  await answers(KEYS);
  await role.fill('');
  await expect(all).toBeVisible();

  const where = page.getByRole('textbox', { name: 'Where', exact: true });
  await where.click();
  await slowest(page, []);
  await page.keyboard.type('Germany', { delay: BETWEEN_KEYS });
  await expect(some).toBeVisible();
  await answers(KEYS);
  await where.fill('');
  await expect(all).toBeVisible();

  const filters = page.getByRole('group', { name: 'Filters' });
  for (const [pill, option, chosen] of [
    [/^Way of working/, /^Remote$/, /^Remote/],
    [/^Visa/, /^Sponsors a visa/, /^Sponsors a visa/],
  ] as const) {
    await slowest(page, []);
    await filters.getByRole('button', { name: pill }).click();
    await page.getByRole('option', { name: option }).click();
    await expect(some).toBeVisible();
    await answers(PRESSES);
    await page.keyboard.press('Escape');
    await filters.getByRole('button', { name: chosen }).click();
    await page.getByRole('option', { name: /^Any/ }).click();
    await expect(all).toBeVisible();
    await page.keyboard.press('Escape');
  }

  // Every frame timed down a page of the list and up. At 60 frames a second a frame is 16.7 ms:
  // nearly all on time, and none long enough to see.
  const frames = await framesScrolling(page, 2_400);
  expect(frames[Math.floor(frames.length * 0.95)]).toBeLessThan(25);
  expect(frames.at(-1)).toBeLessThan(100);

  // Each page shows soon after its press, and the far end of the list is one press away.
  expect(await slowestTurn(page, ['Next', '3', 'Next'])).toBeLessThan(TURNED_WITHIN);
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: /^2,00\d$/ })
    .click();
  await expect(rows.last()).toHaveAttribute('aria-posinset', /^50\d\d\d$/);
});
