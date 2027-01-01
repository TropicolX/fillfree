import type { BrowserContext, Locator, Page } from '@playwright/test';
import { dayOf } from '../src/app/applications/next-steps';
import {
  hrefOf,
  ROUTES,
  SETTINGS_PARTS,
  settingsAt,
  type Route,
  type SettingsPart,
} from '../src/app/router';
import { hostBoard } from './board-files';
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

/** What a job's source says of it beyond its words: when it was posted and what it pays. */
interface Facts {
  postedAt: number;
  pay: { currency: string; min: number; max: number; per: 'month' };
}

const job = (id: string, title: string, company: string, facts: Facts, createdAt = 1) => ({
  id,
  createdAt,
  updatedAt: createdAt,
  source: 'lever',
  sourceId: `northwind/${id}`,
  title,
  company,
  place: 'Ystad, Sweden',
  listing: `https://jobs.lever.co/northwind/${id}`,
  ...facts,
  application: { state: 'unknown' },
  alsoOn: [],
  listed: [`lever|northwind/${id}`],
});

/** A job's posting as the feed's refresh keeps it: each part's lines under its headings, or a list. */
const posting = (id: string, parts: { headings: string[]; lines: string[]; list?: true }[]) => ({
  jobId: id,
  from: `lever|northwind/${id}`,
  stamp: '0'.repeat(64),
  parts: parts.map(({ list, ...part }) => ({
    ...part,
    ...(list && { items: part.lines.map((_, at) => at) }),
  })),
});

/**
 * The jobs' postings against Alex Rivera's resume, a product designer's: Product Designer's asks
 * for what it has, a strong fit; Fleet Planner's and Dock Scheduler's for some of it, so the job's
 * page shows what fits and the words it doesn't use.
 */
const POSTINGS = [
  posting('job-1', [
    {
      headings: ['About the job'],
      lines: [
        'Northwind Freight plans the routes for forty trucks out of Ystad. You’ll plan them with the drivers, and test each change on paper before it goes out.',
      ],
    },
    {
      headings: ['What you bring'],
      lines: ['Route planning', 'Prototyping', 'User research with drivers', 'Figma'],
      list: true,
    },
  ]),
  posting('job-3', [
    {
      headings: ['About the job'],
      lines: [
        'Brightwater Ports is building the app passengers book their crossings with. You’ll design it with the people who use it, from the first sketch to the release.',
      ],
    },
    {
      headings: ['What you bring'],
      lines: [
        '4 years or more designing products',
        'Figma',
        'Prototyping',
        'User research',
        'Design systems',
        'Accessibility reviews',
      ],
      list: true,
    },
  ]),
  posting('job-2', [
    {
      headings: ['About the job'],
      lines: [
        'Island Lines runs eight ferries a day from Ystad. You’ll plan when each one docks, loads and leaves, and keep the quay crews in the loop when the weather moves things.',
        'You’ll sit with the crews at the terminal, and spend a day a month on board, so the plan you make is one people can work to.',
      ],
    },
    {
      headings: ['What you’ll do'],
      lines: [
        'Plan each week’s dockings with the captains, the port and the crews',
        'Change the day’s plan as the weather turns, and tell everyone it touches',
        'Look at where the time goes on the quay, and try out better ways to load',
        'Write the plan up so that whoever has the night shift can run it',
      ],
      list: true,
    },
    {
      headings: ['What you bring'],
      lines: [
        '3 years or more planning schedules or operations',
        'Prototyping a new plan before it reaches the quay',
        'User research with crews',
        'Fluent Swedish',
      ],
      list: true,
    },
    {
      headings: ['Nice to have'],
      lines: ['Time at sea or in a port', 'Figma, for the boards on the quay'],
      list: true,
    },
    {
      headings: ['What we offer'],
      lines: [
        'Free crossings for you and three others, five weeks off, and a pension.',
        'We plan in the office at the terminal on Mondays and Thursdays. The rest of the week is up to you.',
      ],
    },
  ]),
];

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
 * Something on every page to read: a profile from the resume, three jobs with their postings, one
 * new, three applications (one with the calendar's interview), a story, a calendar added in
 * Settings, and a visit yesterday, so Jobs says what came since.
 */
export async function fillDashboard(page: Page, context: BrowserContext, extensionId: string) {
  await context.route(`${CALENDARS}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: CALENDAR }),
  );
  // The countries there are to choose, for Settings' "Job board".
  await hostBoard(context, {});
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await putRecord(
    page,
    'fillfree',
    'jobs',
    job('job-1', 'Fleet Planner', 'Northwind Freight', {
      postedAt: Date.now() - 12 * DAY,
      pay: { currency: 'SEK', min: 38_000, max: 44_000, per: 'month' },
    }),
  );
  await putRecord(
    page,
    'fillfree',
    'jobs',
    job(
      'job-3',
      'Product Designer',
      'Brightwater Ports',
      {
        postedAt: Date.now() - 3 * DAY,
        pay: { currency: 'SEK', min: 46_000, max: 52_000, per: 'month' },
      },
      LAST_LOOK - DAY,
    ),
  );
  // Kept since the last look, so the rail counts it and the Jobs page says it's new.
  await putRecord(
    page,
    'fillfree',
    'jobs',
    job(
      'job-2',
      'Dock Scheduler',
      'Island Lines',
      {
        postedAt: LAST_LOOK,
        pay: { currency: 'SEK', min: 34_000, max: 39_000, per: 'month' },
      },
      LAST_LOOK + DAY / 2,
    ),
  );
  for (const each of POSTINGS) await putRecord(page, 'fillfree', 'postings', each);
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
  await page.goto(`chrome-extension://${extensionId}/dashboard.html${settingsAt('jobs')}`);
  const calendars = page.getByRole('region', { name: 'Calendars' });
  await calendars
    .getByRole('textbox', { name: 'Private address' })
    .fill(`${CALENDARS}/ical/ama/private-k3y/basic.ics`);
  await calendars.getByRole('button', { name: 'Add calendar' }).click();
  await expect(calendars.getByRole('status')).toHaveText(/^Added\./u);
  // Back today after a look yesterday (DESIGN 7, "What changed since the last visit, on Jobs"):
  // the visit Settings just kept, counting from the last look.
  const now = Date.now();
  await putSetting(page, 'dashboardVisits', { on: dayOf(now), last: now, since: LAST_LOOK });
}

/** A search a month on: each application's job, its company, its stage and the days it's been there. */
const A_MONTH_ON = [
  ['Route Planner', 'Pike & Harrow', 'saved', 1],
  ['Quay Supervisor', 'Kestrel Cargo', 'applied', 2],
  ['Berth Planner', 'Elmbridge Rail', 'applied', 5],
  ['Harbour Pilot', 'Saltmarsh Pilots', 'applied', 16],
  ['Fleet Analyst', 'Copperfield Post', 'applied', 20],
  ['Dock Scheduler', 'Gullwing Tools', 'applied', 23],
  ['Port Agent', 'Oakum Boats', 'screening', 4],
  ['Crew Planner', 'Larkspur Health', 'screening', 15],
  ['Cargo Lead', 'Beacon Tiles', 'rejected', 3],
  ['Rota Planner', 'Inkwell Maps', 'rejected', 6],
  ['Terminal Lead', 'Hazel & Pike', 'rejected', 8],
  ['Ferry Scheduler', 'Fernhill Labs', 'rejected', 9],
  ['Yard Planner', 'Juniper Kilns', 'rejected', 12],
  ['Freight Planner', 'Millrace Energy', 'rejected', 14],
  ['Tide Analyst', 'Driftwood Audio', 'rejected', 17],
  ['Slipway Lead', 'Pebble Street', 'withdrawn', 10],
] as const;

/** The one of these gone quiet that has someone to write to. */
export const QUIET = { id: 'month-5', title: 'Dock Scheduler' };

/** The board a month into a search, over what `fillDashboard` put there: most of what's sent ended. */
export async function aMonthOn(page: Page) {
  for (const [at, [title, company, stage, days]] of A_MONTH_ON.entries()) {
    const came = Date.now() - days * DAY;
    const id = `month-${String(at)}`;
    await putRecord(
      page,
      'fillfree',
      'records',
      application(id, {
        title,
        company,
        stage,
        createdAt: came - (stage === 'saved' || stage === 'applied' ? 0 : 7 * DAY),
        updatedAt: came,
        ...(stage === 'saved' ? {} : { sentAt: came - (stage === 'applied' ? 0 : 7 * DAY) }),
        ...(stage === 'saved' || stage === 'applied' ? {} : { moves: [{ to: stage, at: came }] }),
        ...(id === QUIET.id && {
          contacts: [
            {
              id: 'contact-1',
              name: 'Kofi Boateng',
              role: 'Recruiter',
              email: 'kofi.boateng@gullwing.example',
            },
          ],
        }),
      }),
    );
  }
}

/** Every page, and each of Settings' parts after the one it opens on, by the name it's called by. */
export const SCREENS: readonly { name: string; route: Route; part?: SettingsPart }[] = [
  ...ROUTES.map((route) => ({ name: route, route })),
  ...SETTINGS_PARTS.slice(1).map((part) => ({
    name: `settings-${part}`,
    route: 'settings' as const,
    part,
  })),
];

/** What each page shows once its content is in, so what's read is the page, not it loading. */
const SHOWN: Readonly<Record<Route, (page: Page) => Locator>> = {
  jobs: (page) => page.getByText('Fleet Planner', { exact: true }).first(),
  applications: (page) => page.getByText('Cabin Crew', { exact: true }).first(),
  interviews: (page) => page.getByRole('region', { name: 'Coming up' }),
  profiles: (page) => page.getByText('Alex Rivera').first(),
  stories: (page) => page.getByText(STORY.label).first(),
  documents: (page) => page.getByRole('group', { name: /^Page 1 of \d+$/u }),
  settings: (page) => page.getByRole('link', { name: 'Jobs and reminders All countries' }),
  report: (page) => page.getByRole('heading', { level: 2, name: 'Report a problem' }),
};

/**
 * Opens a page afresh, as its address does, once what it shows has loaded and settled: Settings at
 * a part of it, where one's given.
 */
export async function openPage(
  page: Page,
  extensionId: string,
  route: Route,
  filled: boolean,
  part?: SettingsPart,
) {
  // Loaded fresh, and once: opening Jobs marks its jobs seen, so a second load would find none new.
  await page.goto('about:blank');
  const address = part === undefined ? hrefOf(route) : settingsAt(part);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html${address}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (filled) await expect(SHOWN[route](page)).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: /^Loading / })).toHaveCount(0);
  await settled(page);
}
