import type { BrowserContext, Page } from '@playwright/test';
import { hostBoard } from './board-files';
import { expect, test } from './fixtures';
import { part } from './settings-parts';
import { countsToday, putRecord, readStore } from './storage';

/*
 * Settings' "Calendars" (SPEC 4.12), and an interview it finds on its application's page and the
 * Interviews page, in the built extension, over a stand-in calendar site.
 */

test.use({ grantedSites: ['https://calendar.harbourline.example/*'] });

const SITE = 'https://calendar.harbourline.example';
const ADDRESS = `${SITE}/ical/ama/private-k3y/basic.ics`;

/** A time as an iCal file writes it in UTC: "20261218T140000Z". */
const utc = (at: number) => `${new Date(at).toISOString().slice(0, 19).replace(/[-:]/gu, '')}Z`;
const IN_A_WEEK = Date.now() + 7 * 86_400_000;

const CALENDAR = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'X-WR-CALNAME:Ama Mensah',
  'BEGIN:VEVENT',
  'UID:deck-officer@harbourline.example',
  'SUMMARY:Deck officer interview, Harbourline',
  `DTSTART:${utc(IN_A_WEEK)}`,
  `DTEND:${utc(IN_A_WEEK + 45 * 60_000)}`,
  'ORGANIZER;CN=Ato Kwarteng:mailto:ato.kwarteng@harbourline.example',
  'X-GOOGLE-CONFERENCE:https://meet.example/abc-defg-hij',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:dentist@calendar.example',
  'SUMMARY:Dentist',
  `DTSTART:${utc(IN_A_WEEK)}`,
  `DTEND:${utc(IN_A_WEEK + 30 * 60_000)}`,
  'END:VEVENT',
  'END:VCALENDAR',
  '',
].join('\r\n');

/**
 * The interviews in a part of the Interviews page, or in an application's "Interviews", the steps
 * to get ready in one being none.
 */
const cardsIn = (page: Page, name: 'Coming up' | 'Past' | 'Interviews') =>
  page.getByRole('region', { name }).locator('[data-interview]');

/** An application past Saved at the calendar's company. */
const APPLICATION = {
  id: 'record-1',
  createdAt: 1,
  updatedAt: 1,
  title: 'Deck Officer',
  company: 'Harbourline',
  stage: 'applied',
  moves: [],
  documents: [],
  answers: [],
  notes: '',
  steps: [],
  contacts: [],
};

test('a calendar is added by its private address, kept apart from settings, removed with Undo, and added again with its interview kept once', async ({
  page,
  context,
  extensionId,
}) => {
  // Signed in to the calendar's site: its address alone reads it, so nothing of that goes.
  await context.addCookies([
    { name: 'session', value: 'signed-in', url: SITE, secure: true, sameSite: 'None' },
  ]);
  const asked: { url: string; cookie: string | undefined }[] = [];
  await context.route(`${SITE}/**`, async (route) => {
    const request = route.request();
    asked.push({ url: request.url(), cookie: (await request.allHeaders())['cookie'] });
    await route.fulfill(
      request.url() === ADDRESS
        ? { contentType: 'text/calendar; charset=utf-8', body: CALENDAR }
        : {
            contentType: 'text/html; charset=utf-8',
            body: '<!doctype html><title>Sign in</title>',
          },
    );
  });
  // Settings has its countries to choose, so only the calendar's own errors are counted.
  await hostBoard(context, {});
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await putRecord(page, 'fillfree', 'records', APPLICATION);
  const section = page.getByRole('region', { name: 'Calendars' });
  const field = section.getByRole('textbox', { name: 'Private address' });

  // A sign-in page isn't a calendar.
  await field.fill(`${SITE}/signin`);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('alert')).toHaveText(
    'That address isn’t a calendar. Paste the one that ends in .ics.',
  );
  await expect(section.getByText('Code E605 · Report it')).toBeVisible();
  // Shown, it's in the day's totals by its code.
  await expect.poll(() => countsToday(page)).toEqual({ 'error E605': 1 });

  // Pasted as a webcal address, read over https.
  await field.fill(ADDRESS.replace('https://', 'webcal://'));
  await section.getByRole('button', { name: 'Add calendar' }).click();
  const rows = section.getByRole('list', { name: 'Your calendars' }).getByRole('listitem');
  await expect(rows).toHaveText(['Ama Mensah · calendar.harbourline.exampleRead just nowRemove']);
  await expect(section.getByRole('status')).toHaveText('Added. 1 interview found.');
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  expect(asked.map(({ url }) => url)).toEqual([`${SITE}/signin`, ADDRESS]);
  expect(asked.every(({ cookie }) => cookie === undefined)).toBe(true);

  // The address is a secret: in the secret store, and nowhere in settings.
  expect(await readStore(page, 'fillfree-secrets', 'secrets')).toEqual([
    expect.stringMatching(/^calendar:/u),
  ]);
  const settings = await page.evaluate(async () => {
    const opened = indexedDB.open('fillfree');
    await new Promise((resolve) => {
      opened.onsuccess = resolve;
    });
    const rows = opened.result.transaction('settings').objectStore('settings').getAll();
    await new Promise((resolve) => {
      rows.onsuccess = resolve;
    });
    opened.result.close();
    return JSON.stringify(rows.result);
  });
  expect(settings).toContain('calendar.harbourline.example');
  expect(settings).not.toContain('private-k3y');
  // The interview, kept with its application; the dentist isn't kept.
  expect(await readStore(page, 'fillfree', 'interviews')).toEqual([
    'deck-officer@harbourline.example',
  ]);

  // Kept: there after the page loads again.
  await page.reload();
  await expect(rows).toHaveCount(1);

  // "Remove" shows, and takes a press, once the pointer is on its row.
  await rows.first().hover();
  await section
    .getByRole('button', { name: 'Remove Ama Mensah · calendar.harbourline.example' })
    .click();
  await expect(rows).toHaveCount(0);
  expect(await readStore(page, 'fillfree-secrets', 'secrets')).toEqual([]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rows).toHaveCount(1);
  expect(await readStore(page, 'fillfree-secrets', 'secrets')).toHaveLength(1);

  // Removed and added again by its address: its interview is still kept once.
  await rows.first().hover();
  await section
    .getByRole('button', { name: 'Remove Ama Mensah · calendar.harbourline.example' })
    .click();
  await expect(rows).toHaveCount(0);
  await field.fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('status')).toHaveText('Added. 1 interview found.');
  expect(await readStore(page, 'fillfree', 'interviews')).toEqual([
    'deck-officer@harbourline.example',
  ]);
});

test('an interview found as a calendar is added shows on its application’s page', async ({
  page,
  context,
  extensionId,
}) => {
  await context.route(`${SITE}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: CALENDAR }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await putRecord(page, 'fillfree', 'records', {
    ...APPLICATION,
    contacts: [
      { id: 'contact-1', name: 'Ato Kwarteng', email: 'ato.kwarteng@harbourline.example' },
    ],
  });
  const section = page.getByRole('region', { name: 'Calendars' });
  await section.getByRole('textbox', { name: 'Private address' }).fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('status')).toHaveText('Added. 1 interview found.');

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications/record-1`);
  const card = cardsIn(page, 'Interviews');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('In 7 days ');
  // The page's head says who it's for and what it is already.
  await expect(card).not.toContainText('Deck officer interview');
  await expect(card).toContainText('With Ato Kwarteng');
  await expect(card.getByRole('link', { name: 'Join the call' })).toHaveAttribute(
    'href',
    'https://meet.example/abc-defg-hij',
  );
});

test('an interview found as a calendar is added names its day on its board card', async ({
  page,
  context,
  extensionId,
}) => {
  await context.route(`${SITE}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: CALENDAR }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  const card = page.getByRole('grid', { name: 'Applied 1' }).getByRole('row');
  await putRecord(page, 'fillfree', 'records', { ...APPLICATION, sentAt: Date.now() - 86_400_000 });
  await page.reload();
  await expect(card).toContainText('Since ');
  await page.getByRole('link', { name: 'Settings' }).click();
  await part(page, 'Jobs and reminders').click();
  const section = page.getByRole('region', { name: 'Calendars' });
  await section.getByRole('textbox', { name: 'Private address' }).fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('status')).toHaveText('Added. 1 interview found.');

  await page.getByRole('link', { name: 'Applications' }).click();
  // Its day as the board says one a week off: without the year, even where it's next year's.
  const day = await page.evaluate(
    (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    IN_A_WEEK,
  );
  // On its own line, then, as it's short of Interviewing, the way there, over the day it came to
  // its column.
  await expect(card).toContainText(`Interview on ${day}Move to InterviewingSince `);
  await card.getByRole('button', { name: /^Move to Interviewing/u }).click();
  const moved = page.getByRole('grid', { name: 'Interviewing 1' }).getByRole('row');
  await expect(moved).toContainText(`Interview on ${day}Since `);
  await expect(moved).toBeFocused();
});

test('the Interviews page asks for a calendar, opens Settings at it, and lists what it finds, each opening its application', async ({
  page,
  context,
  extensionId,
}) => {
  await context.route(`${SITE}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: CALENDAR }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/interviews`);
  await putRecord(page, 'fillfree', 'records', APPLICATION);
  // Written beside the page's own database code, which saw it as it opened: read again, as an
  // application saved anywhere in the extension is.
  await page.reload();
  await expect(page.getByText('no interviews yet.')).toBeVisible();

  await page.getByRole('link', { name: 'Add a calendar' }).click();
  const section = page.getByRole('region', { name: 'Calendars' });
  await expect(section.getByRole('heading', { name: 'Calendars' })).toBeFocused();
  await expect(section.getByRole('heading', { name: 'Calendars' })).toBeInViewport();
  await section.getByRole('textbox', { name: 'Private address' }).fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('status')).toHaveText('Added. 1 interview found.');

  await page.getByRole('link', { name: 'Interviews' }).click();
  const card = cardsIn(page, 'Coming up');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('In 7 days ');
  // Its own title says nothing its application's name doesn't.
  await expect(card).not.toContainText('Deck officer interview');
  await card.getByRole('link', { name: 'Deck Officer · Harbourline' }).click();
  await expect(page.getByRole('article', { name: 'Deck Officer' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/applications/record-1');
});

test('the Interviews page reads a calendar not read in ten minutes as it opens', async ({
  page,
  context,
  extensionId,
}) => {
  let body = CALENDAR;
  await context.route(`${SITE}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await putRecord(page, 'fillfree', 'records', APPLICATION);
  // Written past the dashboard's database: the open page's live reads see it once it's
  // loaded again.
  await page.reload();
  const section = page.getByRole('region', { name: 'Calendars' });
  await section.getByRole('textbox', { name: 'Private address' }).fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('status')).toHaveText('Added. 1 interview found.');
  // Moved a day later in their calendar since.
  const moved = IN_A_WEEK + 86_400_000;
  body = CALENDAR.replace(`DTSTART:${utc(IN_A_WEEK)}`, `DTSTART:${utc(moved)}`).replace(
    `DTEND:${utc(IN_A_WEEK + 45 * 60_000)}`,
    `DTEND:${utc(moved + 45 * 60_000)}`,
  );
  const interviews = page.getByRole('link', { name: 'Interviews' });
  const card = cardsIn(page, 'Coming up');

  // Read just now, as it was added: left as it is.
  await interviews.click();
  await expect(card).toContainText('In 7 days ');
  await page.getByRole('link', { name: 'Settings' }).click();
  // Last read eleven minutes ago.
  const kept = (await readStore(page, 'fillfree', 'settings', 'calendars')) as {
    key: string;
    value: { readAt: number }[];
  };
  await putRecord(page, 'fillfree', 'settings', {
    ...kept,
    value: kept.value.map((each) => ({ ...each, readAt: Date.now() - 11 * 60_000 })),
  });
  await interviews.click();

  await expect(card).toContainText('In 8 days ');
});

/** The calendar with an event that says it's an interview and names no company. */
const WITH_A_SCREEN = CALENDAR.replace(
  'END:VCALENDAR',
  [
    'BEGIN:VEVENT',
    'UID:phone-screen@calendar.example',
    'SUMMARY:Phone screen',
    `DTSTART:${utc(IN_A_WEEK + 86_400_000)}`,
    `DTEND:${utc(IN_A_WEEK + 86_400_000 + 30 * 60_000)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n'),
);

/** Adds the calendar in Settings, with the application on the board. */
async function addWithAScreen(page: Page, context: BrowserContext, extensionId: string) {
  await context.route(`${SITE}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: WITH_A_SCREEN }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await putRecord(page, 'fillfree', 'records', APPLICATION);
  await page.reload();
  const section = page.getByRole('region', { name: 'Calendars' });
  await section.getByRole('textbox', { name: 'Private address' }).fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('status')).toHaveText('Added. 2 interviews found.');
}

/** Opens the Interviews page from Settings with the calendar last read eleven minutes ago, so
 * it's read again as it opens, and waits for that read. */
async function readAgainAsItOpens(page: Page) {
  await page.getByRole('link', { name: 'Settings' }).click();
  const kept = (await readStore(page, 'fillfree', 'settings', 'calendars')) as {
    key: string;
    value: { readAt: number }[];
  };
  await putRecord(page, 'fillfree', 'settings', {
    ...kept,
    value: kept.value.map((each) => ({ ...each, readAt: Date.now() - 11 * 60_000 })),
  });
  await page.getByRole('link', { name: 'Interviews' }).click();
  await expect
    .poll(async () => {
      const now = (await readStore(page, 'fillfree', 'settings', 'calendars')) as {
        value: { readAt: number }[];
      };
      return now.value.every(({ readAt }) => readAt > Date.now() - 60_000);
    })
    .toBe(true);
}

test('an event whose title says it’s an interview, on no application, shows under “Not on your board”, and “Not an interview” keeps it off through later reads', async ({
  page,
  context,
  extensionId,
}) => {
  await addWithAScreen(page, context, extensionId);

  await page.getByRole('link', { name: 'Interviews' }).click();
  const off = page.getByRole('region', { name: 'Not on your board' });
  await expect(off.getByRole('listitem')).toHaveCount(1);
  await expect(off.getByRole('listitem')).toContainText('In 8 days ');
  await expect(off.getByRole('listitem')).toContainText('Phone screen');
  await expect(cardsIn(page, 'Coming up')).toHaveCount(1);

  const toasts = page.getByRole('region', { name: 'notifications' });
  await off.getByRole('button', { name: 'Not an interview' }).click();
  await expect(toasts).toContainText('Dismissed.');
  await expect(off).toHaveCount(0);
  await toasts.getByRole('button', { name: 'Undo' }).click();
  await expect(off.getByRole('button', { name: 'Not an interview' })).toBeFocused();
  await off.getByRole('button', { name: 'Not an interview' }).click();
  await expect(off).toHaveCount(0);

  // Read again, eleven minutes on, it stays off.
  await readAgainAsItOpens(page);
  await expect(page.getByRole('region', { name: 'Coming up' })).toBeVisible();
  await expect(off).toHaveCount(0);
});

test('an interview added by hand, with no calendar, is on its application, and stays there as a calendar’s added and read', async ({
  page,
  context,
  extensionId,
}) => {
  await context.route(`${SITE}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: CALENDAR }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/interviews`);
  await putRecord(page, 'fillfree', 'records', APPLICATION);
  await page.reload();
  await page.getByRole('button', { name: 'Add an interview' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add an interview' });
  const which = dialog.getByRole('button', { name: /Which application\?/u });
  await expect(which).toBeFocused();
  await which.click();
  await page.getByRole('option', { name: 'Deck Officer · Harbourline' }).click();
  // Nine days on, as the browser has the day.
  const day = await page.evaluate(
    (at) => {
      const on = new Date(at);
      const two = (of: number) => String(of).padStart(2, '0');
      return `${String(on.getFullYear())}-${two(on.getMonth() + 1)}-${two(on.getDate())}`;
    },
    IN_A_WEEK + 2 * 86_400_000,
  );
  await dialog.getByLabel('Day', { exact: true }).fill(day);
  await dialog.getByLabel('Time', { exact: true }).fill('10:00');
  await dialog.getByRole('textbox', { name: 'Where (optional)' }).fill('12 Quay Street');
  await dialog.getByRole('button', { name: 'Add interview' }).click();

  await expect(page.getByRole('region', { name: 'notifications' })).toContainText(
    'Interview added.',
  );
  const coming = cardsIn(page, 'Coming up');
  await expect(coming).toHaveCount(1);
  await expect(coming).toContainText('12 Quay Street');
  await expect(coming.getByRole('link', { name: 'Deck Officer · Harbourline' })).toBeFocused();
  // Counted as one found is.
  await expect.poll(async () => (await countsToday(page))['interviews']).toBe(1);

  // The calendar's own comes beside it, and neither its first read nor a later one takes it off.
  await page.getByRole('link', { name: 'Settings' }).click();
  await part(page, 'Jobs and reminders').click();
  const section = page.getByRole('region', { name: 'Calendars' });
  await section.getByRole('textbox', { name: 'Private address' }).fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('status')).toHaveText('Added. 1 interview found.');
  await page.getByRole('link', { name: 'Interviews' }).click();
  await expect(coming).toHaveCount(2);
  await readAgainAsItOpens(page);
  await expect(coming).toHaveCount(2);
  await expect(coming.nth(1)).toContainText('12 Quay Street');

  // On its application's page too.
  await coming.nth(1).getByRole('link', { name: 'Deck Officer · Harbourline' }).click();
  await expect(page.getByRole('article', { name: 'Deck Officer' })).toContainText('12 Quay Street');
});

test('an interview added by hand is edited with its steps kept, and deleted and put back whole', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/interviews`);
  await putRecord(page, 'fillfree', 'records', APPLICATION);
  await putRecord(page, 'fillfree', 'interviews', {
    uid: 'by-hand-1',
    calendarId: 'by-hand',
    recordId: APPLICATION.id,
    title: '',
    start: IN_A_WEEK,
    end: IN_A_WEEK + 45 * 60_000,
    place: '12 Quay Street',
    people: [],
    foundAt: 1,
  });
  await page.reload();
  const card = cardsIn(page, 'Coming up');
  await expect(card).toHaveCount(1);
  await card.getByText('Read the posting again').click();
  await expect(card).toContainText('Get ready, 1 of 5 done');

  await card.getByRole('button', { name: /^Edit the interview/u }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit the interview' });
  await dialog.getByRole('textbox', { name: 'Where (optional)' }).fill('Pier 4');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText('Pier 4');
  await expect(card).toContainText('Get ready, 1 of 5 done');
  await expect(card.getByRole('button', { name: /^Edit the interview/u })).toBeFocused();

  await card.getByRole('button', { name: /^Delete the interview/u }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText('no interviews yet.')).toBeVisible();
  const toasts = page.getByRole('region', { name: 'notifications' });
  await expect(toasts).toContainText('Interview deleted.');
  await toasts.getByRole('button', { name: 'Undo' }).click();
  await expect(card).toContainText('Pier 4');
  await expect(card).toContainText('Get ready, 1 of 5 done');
  await expect(card.getByRole('button', { name: /^Delete the interview/u })).toBeFocused();
  await page.reload();
  await expect(card).toContainText('Pier 4');
});

test('an event off the board added to the applications is on one at Interviewing, through later reads, and on the board', async ({
  page,
  context,
  extensionId,
}) => {
  await addWithAScreen(page, context, extensionId);
  await page.getByRole('link', { name: 'Interviews' }).click();
  const off = page.getByRole('region', { name: 'Not on your board' });
  const coming = cardsIn(page, 'Coming up');

  await off.getByRole('button', { name: /^Add it to your applications/u }).click();
  const dialog = page.getByRole('dialog', { name: 'Add an application' });
  await expect(dialog).toContainText('For the interview on ');
  await expect(dialog.getByRole('textbox', { name: 'Job title' })).toBeFocused();
  await page.keyboard.type('Dock Scheduler');
  await dialog.getByRole('textbox', { name: 'Company (optional)' }).fill('Brightwater Ports');
  await dialog.getByRole('button', { name: 'Add application' }).click();
  await expect(page.getByRole('region', { name: 'notifications' })).toContainText(
    'Added Dock Scheduler · Brightwater Ports to your applications.',
  );
  await expect(off).toHaveCount(0);
  await expect(coming).toHaveCount(2);
  const link = coming.nth(1).getByRole('link', { name: 'Dock Scheduler · Brightwater Ports' });
  await expect(link).toBeFocused();

  // Read again, eleven minutes on, it's still on the one they added.
  await readAgainAsItOpens(page);
  await expect(off).toHaveCount(0);
  await expect(link).toBeVisible();
  await page.getByRole('link', { name: 'Applications' }).click();
  await expect(
    page
      .getByRole('grid', { name: /^Interviewing/u })
      .getByRole('link', { name: 'Dock Scheduler' }),
  ).toBeVisible();
});

test('an event off the board put on an application in “Which application?” stays on it through later reads, and shows on its page', async ({
  page,
  context,
  extensionId,
}) => {
  await addWithAScreen(page, context, extensionId);
  await page.getByRole('link', { name: 'Interviews' }).click();
  const off = page.getByRole('region', { name: 'Not on your board' });
  const coming = cardsIn(page, 'Coming up');

  await off.getByRole('button', { name: /^Choose an application/u }).click();
  await page.getByRole('option', { name: 'Deck Officer · Harbourline' }).click();
  await expect(page.getByRole('region', { name: 'notifications' })).toContainText(
    'Added to Deck Officer · Harbourline.',
  );
  await expect(off).toHaveCount(0);
  await expect(coming).toHaveCount(2);
  await expect(coming.nth(1)).toContainText('Phone screen');
  await expect(
    coming.nth(1).getByRole('link', { name: 'Deck Officer · Harbourline' }),
  ).toBeFocused();

  // Read again, eleven minutes on, it's still where they put it, though nothing in it names
  // the company.
  await readAgainAsItOpens(page);
  await expect(coming).toHaveCount(2);
  await expect(off).toHaveCount(0);
  await coming.nth(1).getByRole('link', { name: 'Deck Officer · Harbourline' }).click();
  const theirs = cardsIn(page, 'Interviews');
  await expect(theirs).toHaveCount(2);
  await expect(theirs.nth(1)).toContainText('Phone screen');
});

/** Another application past Saved, at a company no event names. */
const STEWARD = {
  ...APPLICATION,
  id: 'record-2',
  updatedAt: 2,
  title: 'Ferry Steward',
  company: 'Island Lines',
  stage: 'interviewing',
};

test('an interview moved to another application in “Change application” stays there through later reads, and shows on its page', async ({
  page,
  context,
  extensionId,
}) => {
  await addWithAScreen(page, context, extensionId);
  await putRecord(page, 'fillfree', 'records', STEWARD);
  await page.reload();
  await page.getByRole('link', { name: 'Interviews' }).click();
  const coming = cardsIn(page, 'Coming up');
  const toasts = page.getByRole('region', { name: 'notifications' });
  const change = coming.getByRole('button', {
    name: 'Change application: Deck officer interview, Harbourline',
  });
  const steward = coming.getByRole('link', { name: 'Ferry Steward · Island Lines' });

  await change.click();
  await page.getByRole('option', { name: 'Ferry Steward · Island Lines' }).click();
  await expect(toasts).toContainText('Moved to Ferry Steward · Island Lines.');
  await expect(steward).toBeFocused();
  await toasts.getByRole('button', { name: 'Undo' }).click();
  await expect(coming.getByRole('link', { name: 'Deck Officer · Harbourline' })).toBeVisible();
  await expect(change).toBeFocused();
  await change.click();
  await page.getByRole('option', { name: 'Ferry Steward · Island Lines' }).click();
  await expect(steward).toBeFocused();

  // Read again, eleven minutes on, it's still where they moved it, though its title names
  // Harbourline.
  await readAgainAsItOpens(page);
  await expect(steward).toBeVisible();
  await steward.click();
  const theirs = cardsIn(page, 'Interviews');
  await expect(theirs).toHaveCount(1);
  await expect(theirs).toContainText('Deck officer interview, Harbourline');
});

test('a step of “Get ready” ticked on the Interviews page is kept through later reads, shows on its application’s page, and “What you told them” opens that page at the part', async ({
  page,
  context,
  extensionId,
}) => {
  await addWithAScreen(page, context, extensionId);
  await page.getByRole('link', { name: 'Interviews' }).click();
  const card = cardsIn(page, 'Coming up').filter({ hasText: 'Deck Officer' });
  const ready = card.getByRole('button', { name: /^Get ready/ });

  // The head counts the next one's steps from none, and each as it's ticked.
  const head = page.locator('main header').first();
  await expect(head.getByText('0 of 6 done to get ready')).toBeVisible();
  await expect(ready).toHaveText('Get ready, 0 of 6 done');
  await expect(card.getByRole('checkbox')).toHaveCount(6);
  await card.getByText('Read the posting again').click();
  await expect(ready).toHaveText('Get ready, 1 of 6 done');
  await expect(head.getByText('1 of 6 done to get ready')).toBeVisible();

  // Read again, eleven minutes on, the tick is still there.
  await readAgainAsItOpens(page);
  await expect(ready).toHaveText('Get ready, 1 of 6 done');
  await expect(card.getByRole('checkbox', { name: 'Read the posting again' })).toBeChecked();
  await card.getByRole('link', { name: 'What you told them' }).click();

  await expect(page).toHaveURL(/#\/applications\/record-1\?focus=told$/u);
  await expect(page.getByRole('heading', { level: 3, name: 'What you told them' })).toBeFocused();
  const theirs = cardsIn(page, 'Interviews');
  await expect(theirs.getByRole('button', { name: /^Get ready/ })).toHaveText(
    'Get ready, 1 of 6 done',
  );
});

test('a step of their own added to “Get ready” is kept through later reads, ticked as the others, and shows on its application’s page', async ({
  page,
  context,
  extensionId,
}) => {
  await addWithAScreen(page, context, extensionId);
  await page.getByRole('link', { name: 'Interviews' }).click();
  const card = cardsIn(page, 'Coming up').filter({ hasText: 'Deck Officer' });
  const ready = card.getByRole('button', { name: /^Get ready/ });

  const field = card.getByRole('textbox', { name: 'Add a step' });
  await field.fill('Print the portfolio');
  await field.press('Enter');
  await expect(card.getByRole('checkbox')).toHaveCount(7);
  await expect(field).toBeFocused();
  await card.getByText('Print the portfolio').click();
  await expect(ready).toHaveText('Get ready, 1 of 7 done');

  // Read again, eleven minutes on, it's still there, still ticked.
  await readAgainAsItOpens(page);
  await expect(card.getByRole('checkbox', { name: 'Print the portfolio' })).toBeChecked();
  await card.getByRole('link', { name: 'Deck Officer · Harbourline' }).click();
  // Its steps show with no press, as it's the next one there.
  const theirs = cardsIn(page, 'Interviews');
  await expect(theirs.getByRole('checkbox', { name: 'Print the portfolio' })).toBeChecked();
});

test('a step of their own in “Get ready” edited, and another deleted and put back with “Undo”, are kept through later reads', async ({
  page,
  context,
  extensionId,
}) => {
  await addWithAScreen(page, context, extensionId);
  await page.getByRole('link', { name: 'Interviews' }).click();
  const card = cardsIn(page, 'Coming up').filter({ hasText: 'Deck Officer' });
  const adding = card.getByRole('textbox', { name: 'Add a step' });
  for (const words of ['Print the portfolio', 'Iron a shirt', 'Book a taxi']) {
    await adding.fill(words);
    await adding.press('Enter');
    await expect(card.getByRole('checkbox', { name: words })).toBeVisible();
  }

  await card.getByRole('button', { name: 'More: Print the portfolio' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await card.getByRole('textbox', { name: 'Step', exact: true }).fill('Print two portfolios');
  await card.getByRole('textbox', { name: 'Step', exact: true }).press('Enter');
  await expect(card.getByRole('checkbox', { name: 'Print two portfolios' })).toBeFocused();

  await card.getByText('Iron a shirt').click();
  await card.getByRole('button', { name: 'More: Iron a shirt' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const toasts = page.getByRole('region', { name: 'notifications' });
  await expect(toasts).toContainText('Step deleted.');
  await expect(card.getByRole('checkbox', { name: 'Book a taxi' })).toBeFocused();
  await toasts.getByRole('button', { name: 'Undo' }).click();
  await expect(card.getByRole('checkbox', { name: 'Iron a shirt' })).toBeFocused();

  // Read again, eleven minutes on, they're as they were left, in their order, the tick kept.
  await readAgainAsItOpens(page);
  const theirs = card.getByRole('checkbox');
  await expect(theirs).toHaveCount(9);
  await expect(theirs.nth(6)).toHaveAccessibleName('Print two portfolios');
  await expect(theirs.nth(7)).toHaveAccessibleName('Iron a shirt');
  await expect(theirs.nth(7)).toBeChecked();
  await expect(theirs.nth(8)).toHaveAccessibleName('Book a taxi');
});

/** The calendar with its interview two days past. */
const TWO_DAYS_AGO = Date.now() - 2 * 86_400_000;
const PAST = CALENDAR.replace(
  `DTSTART:${utc(IN_A_WEEK)}\r\nDTEND:${utc(IN_A_WEEK + 45 * 60_000)}`,
  `DTSTART:${utc(TWO_DAYS_AGO)}\r\nDTEND:${utc(TWO_DAYS_AGO + 45 * 60_000)}`,
);

test('how an interview went, said on the Interviews page, is kept through later reads, said again with “Change” on its application’s page, and in its history', async ({
  page,
  context,
  extensionId,
}) => {
  await context.route(`${SITE}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: PAST }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await putRecord(page, 'fillfree', 'records', APPLICATION);
  await page.reload();
  const section = page.getByRole('region', { name: 'Calendars' });
  await section.getByRole('textbox', { name: 'Private address' }).fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('status')).toHaveText('Added. 1 interview found.');
  await page.getByRole('link', { name: 'Interviews' }).click();
  const card = cardsIn(page, 'Past').filter({ hasText: 'Deck Officer' });

  await card.getByText('Went well', { exact: true }).click();
  await expect(card.getByRole('radio', { name: 'Went well', exact: true })).toBeChecked();

  // Read again, eleven minutes on, the card says it, with "Change".
  await readAgainAsItOpens(page);
  await expect(card.getByRole('button', { name: 'Change how it went' })).toBeVisible();
  await expect(card).toContainText('Went wellChange');
  await card.getByRole('link', { name: 'Deck Officer · Harbourline' }).click();
  const theirs = cardsIn(page, 'Interviews');
  await theirs.getByRole('button', { name: 'Change how it went' }).click();
  await expect(theirs.getByRole('radio', { name: 'Went well', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(theirs.getByRole('radio', { name: 'Not sure', exact: true })).toBeChecked();
  await expect(
    page.getByRole('region', { name: 'History' }).getByRole('listitem').first(),
  ).toHaveText(/^Interview: not sure /u);
});

test('what to remember about an interview, typed on its application’s page, is kept through later reads and shows on the Interviews page', async ({
  page,
  context,
  extensionId,
}) => {
  await context.route(`${SITE}/**`, (route) =>
    route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: PAST }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await putRecord(page, 'fillfree', 'records', APPLICATION);
  await page.reload();
  const section = page.getByRole('region', { name: 'Calendars' });
  await section.getByRole('textbox', { name: 'Private address' }).fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('status')).toHaveText('Added. 1 interview found.');
  await page.getByRole('link', { name: 'Interviews' }).click();
  await page.getByRole('link', { name: 'Deck Officer · Harbourline' }).click();
  const box = page
    .getByRole('region', { name: 'Interviews' })
    .getByRole('textbox', { name: 'What to remember (optional)' });

  await box.fill('Ask about the night rota.');
  await box.press('Tab');
  await expect
    .poll(async () => {
      const kept = (await readStore(
        page,
        'fillfree',
        'interviews',
        'deck-officer@harbourline.example',
      )) as { remember?: string } | undefined;
      return kept?.remember;
    })
    .toBe('Ask about the night rota.');

  // Read again, eleven minutes on, it's still there on the Interviews page.
  await readAgainAsItOpens(page);
  await expect(
    page
      .getByRole('region', { name: 'Past' })
      .getByRole('textbox', { name: 'What to remember (optional)' }),
  ).toHaveValue('Ask about the night rota.');
});

test('each calendar is read again at the hour’s alarm, its row saying how that went', async ({
  page,
  context,
  extensionId,
}) => {
  let answer = { status: 200, body: CALENDAR };
  await context.route(`${SITE}/**`, (route) =>
    route.fulfill({ ...answer, contentType: 'text/calendar; charset=utf-8' }),
  );
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await putRecord(page, 'fillfree', 'records', APPLICATION);
  await page.reload();
  const section = page.getByRole('region', { name: 'Calendars' });
  await section.getByRole('textbox', { name: 'Private address' }).fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('status')).toHaveText('Added. 1 interview found.');
  const rows = section.getByRole('list', { name: 'Your calendars' }).getByRole('listitem');
  // The hour's alarm, rung now.
  const ring = () =>
    page.evaluate(() => chrome.alarms.create('calendars-read', { when: Date.now() }));
  const row = async () => {
    const kept = (await readStore(page, 'fillfree', 'settings', 'calendars')) as {
      value: { failed?: string; readAt: number }[];
    };
    return kept.value[0];
  };

  // Moved a day later in their calendar: the read moves it.
  const moved = IN_A_WEEK + 86_400_000;
  answer = {
    status: 200,
    body: CALENDAR.replace(`DTSTART:${utc(IN_A_WEEK)}`, `DTSTART:${utc(moved)}`).replace(
      `DTEND:${utc(IN_A_WEEK + 45 * 60_000)}`,
      `DTEND:${utc(moved + 45 * 60_000)}`,
    ),
  };
  await ring();
  await expect
    .poll(async () => {
      const kept = (await readStore(
        page,
        'fillfree',
        'interviews',
        'deck-officer@harbourline.example',
      )) as { start: number };
      return kept.start;
    })
    .toBe(Math.floor(moved / 1000) * 1000);

  // Its site answers with an error: its row says so, with its code, until a read works.
  answer = { status: 500, body: 'Server error' };
  await ring();
  await expect.poll(async () => (await row())?.failed).toBe('unreached');
  await page.reload();
  await expect(rows).toHaveText([
    'Ama Mensah · calendar.harbourline.examplefillfree couldn’t reach it, and tries again every hour.Code E607 · Report itRemove',
  ]);
  answer = { status: 200, body: CALENDAR };
  await ring();
  await expect.poll(async () => (await row())?.failed).toBeUndefined();
  await page.reload();
  await expect(rows).toHaveText(['Ama Mensah · calendar.harbourline.exampleRead just nowRemove']);
});

/** The browser's settings and its prompt, as they're stood in on a page (`standInFor`). */
interface StoodIn {
  /** The site's OK taken back in the browser's settings. */
  taken: boolean;
  /** What its prompt answers when asked for the site. */
  answer: boolean;
}

/**
 * Stands in for the browser's settings and its prompt on this page, for the calendar's site: the
 * build asks for that site as required (`grantedSites`), so its OK can't really be taken back, and
 * a test can't answer the browser's prompt. Kept in the page's session, so a reload keeps it.
 */
async function standInFor(page: Page): Promise<(state: StoodIn) => Promise<void>> {
  await page.addInitScript((pattern) => {
    const now = (): StoodIn =>
      JSON.parse(sessionStorage.getItem('stood-in') ?? '{"taken":false,"answer":true}') as StoodIn;
    const permissions = chrome.permissions as unknown as {
      contains: (asked: { origins?: string[] }) => Promise<boolean>;
      request: (asked: { origins?: string[] }) => Promise<boolean>;
    };
    const contains = permissions.contains.bind(permissions);
    const request = permissions.request.bind(permissions);
    const ours = (asked: { origins?: string[] }) => asked.origins?.includes(pattern) === true;
    permissions.contains = (asked) =>
      ours(asked) && now().taken ? Promise.resolve(false) : contains(asked);
    permissions.request = (asked) => {
      if (!ours(asked)) return request(asked);
      const state = now();
      if (state.answer)
        sessionStorage.setItem('stood-in', JSON.stringify({ ...state, taken: false }));
      return Promise.resolve(state.answer);
    };
  }, `${SITE}/*`);
  return (state) =>
    page.evaluate((json) => {
      sessionStorage.setItem('stood-in', json);
    }, JSON.stringify(state));
}

test('a calendar whose site’s OK was taken back in the browser’s settings asks for it again in its row, and “Allow” reads it', async ({
  page,
  context,
  extensionId,
}) => {
  let reads = 0;
  await context.route(`${SITE}/**`, (route) => {
    reads += 1;
    return route.fulfill({ contentType: 'text/calendar; charset=utf-8', body: CALENDAR });
  });
  const browserSays = await standInFor(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  const section = page.getByRole('region', { name: 'Calendars' });
  await section.getByRole('textbox', { name: 'Private address' }).fill(ADDRESS);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  const rows = section.getByRole('list', { name: 'Your calendars' }).getByRole('listitem');
  await expect(rows).toHaveText(['Ama Mensah · calendar.harbourline.exampleRead just nowRemove']);
  expect(reads).toBe(1);

  // Taken back, and the browser's prompt then answered no: the row asks, and says so after.
  await browserSays({ taken: true, answer: false });
  await page.reload();
  await expect(rows).toHaveText([
    'Ama Mensah · calendar.harbourline.exampleAllow fillfree on calendar.harbourline.example to read it again?AllowRemove',
  ]);
  const allow = rows.first().getByRole('button', { name: 'Allow' });
  await allow.click();
  await expect(rows).toHaveText([
    'Ama Mensah · calendar.harbourline.examplefillfree can’t read it without your OK for calendar.harbourline.example.Code E510 · Report itAllowRemove',
  ]);
  await expect(allow).toBeFocused();
  // Shown, it's in the day's totals by its code.
  await expect.poll(() => countsToday(page)).toMatchObject({ 'error E510': 1 });
  expect(reads).toBe(1);

  // Asked again and allowed: it's read at once, and the focus is on its "Remove" as "Allow" goes.
  await browserSays({ taken: true, answer: true });
  await allow.click();
  await expect(rows).toHaveText(['Ama Mensah · calendar.harbourline.exampleRead just nowRemove']);
  await expect(
    section.getByRole('button', { name: 'Remove Ama Mensah · calendar.harbourline.example' }),
  ).toBeFocused();
  expect(reads).toBe(2);
});
