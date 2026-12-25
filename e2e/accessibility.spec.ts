import { RAIL } from '../src/app/router';
import { expectKeyboardWalk, SCHEMES, violations } from './accessibility';
import { CALENDARS, fillDashboard, openPage, SCREENS, STORY } from './dashboard-content';
import { expect, test } from './fixtures';

/*
 * The dashboard against WCAG 2.2 A and AA (SPEC 4.13): axe on every page, empty and with
 * content, and on what opens over them, in light and dark; and the keyboard's walk through every
 * page, where each stop draws a ring in the focus colour that stands out from what's behind it
 * and isn't hidden, and the walk leaves the page at its end, caught nowhere.
 */

test.use({ grantedSites: [`${CALENDARS}/*`] });

for (const filled of [false, true]) {
  test(`every page ${filled ? 'with content' : 'empty'} passes axe’s WCAG 2.2 A and AA rules, in light and dark`, async ({
    page,
    context,
    extensionId,
  }) => {
    test.setTimeout(180_000);
    if (filled) await fillDashboard(page, context, extensionId);
    for (const colorScheme of SCHEMES) {
      await page.emulateMedia({ colorScheme });
      for (const { name, route, part } of SCREENS) {
        await openPage(page, extensionId, route, filled, part);
        expect.soft(await violations(page), `${name}, ${colorScheme}`).toEqual([]);
      }
    }
  });
}

test('what opens over the pages passes axe’s WCAG 2.2 A and AA rules, in light and dark', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await fillDashboard(page, context, extensionId);
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme });
    await openPage(page, extensionId, 'applications', true);
    await page.getByRole('button', { name: 'Add an application' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect.soft(await violations(page), `“Add application”, ${colorScheme}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    await page.getByRole('link', { name: 'Fleet Planner', exact: true }).hover();
    await page.getByRole('button', { name: /^Move: Fleet Planner/u }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    expect.soft(await violations(page), `“Move”, ${colorScheme}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();

    // With every field it can have, and what's wrong under each that's needed.
    await openPage(page, extensionId, 'interviews', true);
    await page.getByRole('button', { name: 'Add an interview' }).click();
    await page.getByRole('button', { name: /Which application\?/u }).click();
    await page.getByRole('option', { name: 'A job that’s not on your board' }).click();
    await page.getByRole('button', { name: 'Add interview', exact: true }).click();
    await expect(page.getByText('Enter the time it starts.')).toBeVisible();
    expect.soft(await violations(page), `“Add an interview”, ${colorScheme}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/record-1`);
    await page.reload();
    await expect(page.getByRole('article', { name: 'Fleet Planner' })).toBeVisible();
    expect.soft(await violations(page), `an application’s page, ${colorScheme}`).toEqual([]);

    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/stories/${STORY.id}`);
    await page.reload();
    await expect(page.getByRole('article', { name: STORY.label })).toBeVisible();
    expect.soft(await violations(page), `a story’s page, ${colorScheme}`).toEqual([]);

    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents/job-1/letter`);
    await page.reload();
    await expect(page.getByRole('article', { name: 'Fleet Planner' })).toBeVisible();
    // Empty, with a line of theirs to start it with.
    await expect(page.getByRole('group', { name: /^Or start with a line/u })).toBeVisible();
    expect.soft(await violations(page), `a job’s cover letter, ${colorScheme}`).toEqual([]);

    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents/job-1`);
    await page.reload();
    await expect(page.getByRole('article', { name: 'Fleet Planner' })).toBeVisible();
    await expect(page.getByRole('group', { name: /^Page 1 of \d+$/u })).toBeVisible();
    expect.soft(await violations(page), `a job’s resume, ${colorScheme}`).toEqual([]);

    await openPage(page, extensionId, 'jobs', true);
    await page.getByRole('button', { name: 'Show the rest' }).click();
    await expect(page.getByRole('button', { name: 'Hide the rest' })).toBeVisible();
    expect.soft(await violations(page), `the setup left, ${colorScheme}`).toEqual([]);
    await page.getByText('Dock Scheduler', { exact: true }).first().click();
    await expect(page.getByRole('article', { name: 'Dock Scheduler' })).toBeVisible();
    expect.soft(await violations(page), `a job’s detail, ${colorScheme}`).toEqual([]);
  }
});

test('the keyboard reaches every page’s end, each stop ringed, or a link highlighted, where it can be seen, in light and dark', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(240_000);
  await fillDashboard(page, context, extensionId);
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme });
    for (const { name, route, part } of SCREENS) {
      await openPage(page, extensionId, route, true, part);
      // The skip link and the rail's pages, then at least one of the page's own.
      await expectKeyboardWalk(page, `${name}, ${colorScheme}`, 1 + RAIL.length);
    }
    // A thing's own page, its head's ways on the brand ground; an application's has a date field
    // in its next step, whose parts each take Tab.
    for (const [address, name] of [
      ['applications/record-1', 'Fleet Planner'],
      [`stories/${STORY.id}`, STORY.label],
      ['documents/job-1/letter', 'Fleet Planner'],
      ['documents/job-1', 'Fleet Planner'],
    ] as const) {
      await page.goto(`chrome-extension://${extensionId}/dashboard.html#/${address}`);
      await page.reload();
      await expect(page.getByRole('article', { name })).toBeVisible();
      await expectKeyboardWalk(page, `${address}, ${colorScheme}`, 1 + RAIL.length);
    }
  }
});
