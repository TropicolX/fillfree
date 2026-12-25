import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { SCHEMES } from './accessibility';
import {
  aMonthOn,
  CALENDARS,
  fillDashboard,
  openPage,
  QUIET,
  SCREENS,
  STORY,
} from './dashboard-content';
import { expect, test } from './fixtures';
import { settled } from './onboarding-steps';

/*
 * The dashboard's gallery (SPEC 5, "Every screen and key state ... is screenshotted"): every page
 * empty and with content, and what opens over them, at 1280 and 1920 wide, in light and dark. It
 * runs only when asked, with somewhere to put the pictures:
 *
 *   GALLERY_DIR=<folder> pnpm exec playwright test --project=chromium e2e/dashboard-gallery.spec.ts
 *
 * or with every other gallery, built first: `GALLERY_DIR=<folder> pnpm gallery`.
 *
 * Each picture is the whole page, its name the state and the width, in a folder for the theme.
 */

const OUT = process.env['GALLERY_DIR'];
const WIDTHS = [1280, 1920] as const;

test.skip(OUT === undefined, 'Run with GALLERY_DIR set, to keep the pictures.');

/**
 * Pictures of what's showing now, at each width, the pointer out of the way: the whole page, or,
 * where something's pinned in the window over a longer one, only what the window shows.
 */
async function shoot(page: Page, folder: string, name: string, { whole = true } = {}) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width - 4, 896);
    await settled(page);
    await page.screenshot({
      path: join(folder, `${name}-${String(width)}.png`),
      fullPage: whole,
      animations: 'disabled',
    });
  }
}

/** The folder for a theme's pictures, with the page in that theme and still. */
async function inTheme(page: Page, scheme: (typeof SCHEMES)[number]): Promise<string> {
  const folder = join(OUT ?? '', 'dashboard', scheme);
  await mkdir(folder, { recursive: true });
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  return folder;
}

// Each page empty, in a browser that has allowed no site, as on a first visit: Settings lists
// none under "Sites you allowed".
for (const scheme of SCHEMES) {
  test(`the dashboard's gallery, empty, ${scheme}`, async ({ page, extensionId }) => {
    test.setTimeout(300_000);
    const folder = await inTheme(page, scheme);
    for (const { name, route, part } of SCREENS) {
      await openPage(page, extensionId, route, false, part);
      await shoot(page, folder, `${name}-empty`);
    }
  });
}

// Each page with something on it, the calendar added in Settings a site they allowed.
test.describe('with content', () => {
  test.use({ grantedSites: [`${CALENDARS}/*`] });

  for (const scheme of SCHEMES) {
    test(`the dashboard's gallery, ${scheme}`, async ({ page, context, extensionId }) => {
      test.setTimeout(300_000);
      const folder = await inTheme(page, scheme);
      await fillDashboard(page, context, extensionId);
      for (const { name, route, part } of SCREENS) {
        await openPage(page, extensionId, route, true, part);
        await shoot(page, folder, name);
      }

      // What opens over the pages.
      await openPage(page, extensionId, 'applications', true);
      await page.getByRole('button', { name: 'Add an application' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await shoot(page, folder, 'applications-add');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      await page.getByRole('link', { name: 'Fleet Planner', exact: true }).hover();
      await page.getByRole('button', { name: /^Move: Fleet Planner/u }).click();
      await expect(page.getByRole('menu')).toBeVisible();
      await shoot(page, folder, 'applications-move');
      await page.keyboard.press('Escape');

      await openPage(page, extensionId, 'interviews', true);
      await page.getByRole('button', { name: /^Add it to your applications/u }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await shoot(page, folder, 'interviews-add');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      await page.getByRole('button', { name: 'Add an interview' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await shoot(page, folder, 'interviews-by-hand');
      // Added three days on, its card has "Edit" and "Delete"; then taken off again, so what's
      // pictured after is as it was.
      await page.getByRole('button', { name: /Which application\?/u }).click();
      await page.getByRole('option', { name: 'Fleet Planner · Northwind Freight' }).click();
      const day = await page.evaluate(() => {
        const on = new Date();
        on.setDate(on.getDate() + 3);
        const two = (of: number) => String(of).padStart(2, '0');
        return `${String(on.getFullYear())}-${two(on.getMonth() + 1)}-${two(on.getDate())}`;
      });
      await page.getByLabel('Day', { exact: true }).fill(day);
      await page.getByLabel('Time', { exact: true }).fill('10:00');
      await page.getByRole('textbox', { name: 'Where (optional)' }).fill('12 Quay Street');
      await page.getByRole('button', { name: 'Add interview', exact: true }).click();
      const edit = page.getByRole('button', { name: /^Edit the interview/u });
      await expect(edit).toBeVisible();
      await shoot(page, folder, 'interviews-by-hand-added');
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(edit).toBeHidden();

      await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/record-1`);
      await page.reload();
      await expect(page.getByRole('article', { name: 'Fleet Planner' })).toBeVisible();
      await shoot(page, folder, 'application');

      await openPage(page, extensionId, 'jobs', true);
      await page.getByText('Dock Scheduler', { exact: true }).first().click();
      await expect(page.getByRole('article', { name: 'Dock Scheduler' })).toBeVisible();
      await shoot(page, folder, 'job');

      await openPage(page, extensionId, 'stories', true);
      await page
        .getByRole('region', { name: /^Your stories/ })
        .getByRole('link', { name: STORY.label })
        .click();
      await expect(page.getByRole('link', { name: 'Back to your stories' })).toBeVisible();
      await shoot(page, folder, 'story');

      // The board a month on, what's ended along its foot, then opened.
      await aMonthOn(page);
      await openPage(page, extensionId, 'applications', true);
      await shoot(page, folder, 'applications-month', { whole: false });
      // At the first width, as it's brought into view for the window it's opened in.
      await page.setViewportSize({ width: WIDTHS[0], height: 900 });
      await page.getByRole('button', { name: /^Show Rejected/u }).click();
      await shoot(page, folder, 'applications-month-ended', { whole: false });

      // One of them gone quiet, on its page: what to do about it.
      await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/${QUIET.id}`);
      await expect(page.getByRole('article', { name: QUIET.title })).toBeVisible();
      await shoot(page, folder, 'application-quiet');
    });
  }
});
