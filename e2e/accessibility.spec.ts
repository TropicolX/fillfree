import type { BrowserContext, Locator, Page } from '@playwright/test';
import { RAIL, ROUTES, type Route } from '../src/app/router';
import { expectKeyboardWalk, SCHEMES, violations } from './accessibility';
import { expect, test } from './fixtures';
import { giveResume, settled } from './onboarding-steps';
import { putRecord } from './storage';

/*
 * The dashboard against WCAG 2.2 A and AA (SPEC 4.13): axe on every page, empty and with
 * content, and on what opens over them, in light and dark; and the keyboard's walk through every
 * page, where each stop draws a ring in the focus colour that stands out from what's behind it
 * and isn't hidden, and the walk leaves the page at its end, caught nowhere.
 */

const DAY = 86_400_000;
const CALENDARS = 'https://calendar.harbourline.example';

test.use({ grantedSites: [`${CALENDARS}/*`] });

/** A time as an iCal file writes it in UTC: "20261218T140000Z". */
const utc = (at: number) => `${new Date(at).toISOString().slice(0, 19).replace(/[-:]/gu, '')}Z`;
const IN_A_WEEK = Date.now() + 7 * DAY;

/** An interview on the board (Harbourline's) and one that names no application. */
const CALENDAR = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'X-WR-CALNAME:Ama Mensah',
  'BEGIN:VEVENT',
  'UID:deck-officer@harbourline.example',
  'SUMMARY:Deck officer interview, Harbourline',
  `DTSTART:${utc(IN_A_WEEK)}`,
  `DTEND:${utc(IN_A_WEEK + 45 * 60_000)}`,
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:first-call@brightwater.example',
  'SUMMARY:Interview, Brightwater Ports',
  `DTSTART:${utc(IN_A_WEEK + DAY)}`,
  `DTEND:${utc(IN_A_WEEK + DAY + 30 * 60_000)}`,
  'END:VEVENT',
  'END:VCALENDAR',
  '',
].join('\r\n');

const job = (id: string, title: string, company: string) => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  source: 'lever',
  sourceId: `northwind/${id}`,
  title,
  company,
  place: 'Ystad, Sweden',
  listing: `https://jobs.lever.co/northwind/${id}`,
  application: { state: 'unknown' },
  alsoOn: [],
  // New since they last looked, so the rail counts them.
  firstSeenAt: Date.now() - DAY,
});

const application = (id: string, fields: Record<string, unknown>) => ({
  id,
  createdAt: Date.now() - 12 * DAY,
  updatedAt: Date.now() - 9 * DAY,
  address: `https://jobs.lever.co/northwind/${id}/apply`,
  stage: 'applied',
  moves: [],
  by: 'panel',
  documents: [],
  answers: [],
  notes: '',
  steps: [],
  contacts: [],
  ...fields,
});

const STORY = {
  id: 'story-1',
  createdAt: 4,
  updatedAt: 4,
  profileId: null,
  shelf: 'stories',
  label: 'Brought the ferry in on one engine',
  words: 'Two engines went down off the point on the last crossing of the day.',
  where: { kind: 'job', name: 'Harbour Ferries' },
  taps: [],
  facts: [{ id: 'fact-1', text: 'brought 40 people in on one engine', confirmed: true }],
  questionKinds: ['a-time-when', 'lead'],
  people: [],
  exactFigures: false,
  private: false,
  source: 'typed',
  uses: [],
};

/**
 * Something on every page to read: a profile from the resume, two new jobs, three applications
 * (one with the calendar's interview), a story, and a calendar added in Settings.
 */
async function fill(page: Page, context: BrowserContext, extensionId: string) {
  await context.route(`${CALENDARS}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: CALENDAR }),
  );
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await putRecord(page, 'fillfree', 'jobs', job('job-1', 'Fleet Planner', 'Northwind Freight'));
  await putRecord(page, 'fillfree', 'jobs', job('job-2', 'Dock Scheduler', 'Island Lines'));
  for (const record of [
    application('record-1', {
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      jobId: 'job-1',
      stage: 'interviewing',
      sentAt: Date.now() - 9 * DAY,
    }),
    application('record-2', { title: 'Cabin Crew', company: 'Harbour Ferries', stage: 'saved' }),
    application('record-3', { title: 'Deck Officer', company: 'Harbourline' }),
  ]) {
    await putRecord(page, 'fillfree', 'records', record);
  }
  await putRecord(page, 'fillfree', 'bank', STORY);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const calendars = page.getByRole('region', { name: 'Calendars' });
  await calendars
    .getByRole('textbox', { name: 'Private address' })
    .fill(`${CALENDARS}/ical/ama/private-k3y/basic.ics`);
  await calendars.getByRole('button', { name: 'Add calendar' }).click();
  await expect(calendars.getByRole('status')).toHaveText(/^Added\./u);
}

/** What each page shows once its content is in, so what's read is the page, not it loading. */
const SHOWN: Readonly<Record<Route, (page: Page) => Locator>> = {
  jobs: (page) => page.getByText('Fleet Planner', { exact: true }).first(),
  applications: (page) => page.getByText('Cabin Crew', { exact: true }).first(),
  interviews: (page) => page.getByRole('region', { name: 'Coming up' }),
  profiles: (page) => page.getByText('Alex Rivera').first(),
  stories: (page) => page.getByText(STORY.label).first(),
  documents: (page) => page.getByRole('group', { name: /^Page 1 of \d+$/u }),
  settings: (page) => page.getByText('Ama Mensah').first(),
  report: (page) => page.getByRole('heading', { level: 1 }),
};

/** Opens a page afresh, as its address does, once what it shows has loaded and settled. */
async function open(page: Page, extensionId: string, route: Route, filled: boolean) {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/${route}`);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (filled) await expect(SHOWN[route](page)).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await settled(page);
}

for (const filled of [false, true]) {
  test(`every page ${filled ? 'with content' : 'empty'} passes axe’s WCAG 2.2 A and AA rules, in light and dark`, async ({
    page,
    context,
    extensionId,
  }) => {
    test.setTimeout(180_000);
    if (filled) await fill(page, context, extensionId);
    for (const colorScheme of SCHEMES) {
      await page.emulateMedia({ colorScheme });
      for (const route of ROUTES) {
        await open(page, extensionId, route, filled);
        expect.soft(await violations(page), `${route}, ${colorScheme}`).toEqual([]);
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
  await fill(page, context, extensionId);
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme });
    await open(page, extensionId, 'applications', true);
    await page.getByRole('button', { name: 'Add application' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect.soft(await violations(page), `“Add application”, ${colorScheme}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    await page.getByRole('button', { name: /^Move: Fleet Planner/u }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    expect.soft(await violations(page), `“Move”, ${colorScheme}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();

    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/record-1`);
    await page.reload();
    await expect(page.getByRole('article', { name: 'Fleet Planner' })).toBeVisible();
    expect.soft(await violations(page), `an application’s page, ${colorScheme}`).toEqual([]);

    await open(page, extensionId, 'jobs', true);
    await page.getByText('Dock Scheduler', { exact: true }).first().click();
    await expect(page.getByRole('article', { name: 'Dock Scheduler' })).toBeVisible();
    expect.soft(await violations(page), `a job’s detail, ${colorScheme}`).toEqual([]);
  }
});

test('the keyboard reaches every page’s end, each stop ringed where it can be seen, in light and dark', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(240_000);
  await fill(page, context, extensionId);
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme });
    for (const route of ROUTES) {
      await open(page, extensionId, route, true);
      // The skip link and the rail's pages, then at least one of the page's own.
      await expectKeyboardWalk(page, `${route}, ${colorScheme}`, 1 + RAIL.length);
    }
  }
});
