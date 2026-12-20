import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { Route } from '../src/app/router';
import { expect } from './fixtures';
import { giveResume, putSetting, settled } from './onboarding-steps';
import { putRecord } from './storage';

/*
 * Something on every dashboard page, for the tests that read every page with content (the axe
 * and keyboard checks) and for the dashboard's gallery: what's put in, what each page shows once
 * it's in, and a page opened afresh once that has loaded.
 */

const DAY = 86_400_000;

/** The calendar site `fillDashboard` adds in Settings: a test needs it granted. */
export const CALENDARS = 'https://calendar.harbourline.example';

/** A time as an iCal file writes it in UTC: "20261218T140000Z". */
const utc = (at: number) => `${new Date(at).toISOString().slice(0, 19).replace(/[-:]/gu, '')}Z`;
// At 2 PM, so a picture of the interviews shows a time a person would book.
const IN_A_WEEK = new Date(Date.now() + 7 * DAY).setHours(14, 0, 0, 0);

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

/** When the person last looked at the jobs, a day ago: a job kept since then is new. */
const LAST_LOOK = Date.now() - DAY;

const job = (id: string, title: string, company: string, createdAt = 1) => ({
  id,
  createdAt,
  updatedAt: createdAt,
  source: 'lever',
  sourceId: `northwind/${id}`,
  title,
  company,
  place: 'Ystad, Sweden',
  listing: `https://jobs.lever.co/northwind/${id}`,
  application: { state: 'unknown' },
  alsoOn: [],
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

export const STORY = {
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
export async function fillDashboard(page: Page, context: BrowserContext, extensionId: string) {
  await context.route(`${CALENDARS}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: CALENDAR }),
  );
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await putRecord(page, 'fillfree', 'jobs', job('job-1', 'Fleet Planner', 'Northwind Freight'));
  // Kept since the last look, so the rail counts it and the Jobs page says it's new.
  await putRecord(
    page,
    'fillfree',
    'jobs',
    job('job-2', 'Dock Scheduler', 'Island Lines', LAST_LOOK + DAY / 2),
  );
  await putSetting(page, 'feedSeenAt', LAST_LOOK);
  for (const record of [
    // Sent by fillfree, then moved on the board as the employer wrote back, as one at
    // Interviewing got there: each stage with its day, and each move in its history.
    application('record-1', {
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      jobId: 'job-1',
      stage: 'interviewing',
      sentAt: Date.now() - 9 * DAY,
      updatedAt: Date.now() - 3 * DAY,
      moves: [
        { to: 'screening', at: Date.now() - 6 * DAY },
        { to: 'interviewing', at: Date.now() - 3 * DAY },
      ],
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
export async function openPage(page: Page, extensionId: string, route: Route, filled: boolean) {
  // Loaded fresh, and once: opening Jobs marks its jobs seen, so a second load would find none new.
  await page.goto('about:blank');
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/${route}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (filled) await expect(SHOWN[route](page)).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await settled(page);
}
