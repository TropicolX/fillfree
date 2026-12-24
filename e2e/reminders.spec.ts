import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { storedSetting } from './onboarding-steps';
import { putRecord } from './storage';

/*
 * The day's reminder of the next steps due (SPEC 4.11), in the built extension: its background's
 * alarm rings, it reads the steps, and a browser notification says the one due today. The browser
 * runs in a time zone where it's mid-afternoon now, so the day's 9:00 has passed whenever this runs.
 */

/** A fixed-offset zone where the hour is about 14:00 now. "Etc/GMT-3" is 3 hours ahead of UTC. */
function afternoonZone(now: Date): string {
  const ahead = ((14 - now.getUTCHours() + 36) % 24) - 12;
  if (ahead === 0) return 'Etc/GMT';
  return ahead > 0 ? `Etc/GMT-${String(ahead)}` : `Etc/GMT+${String(-ahead)}`;
}

test.use({ browserZone: afternoonZone(new Date()) });

const ALARM = 'next-step-reminders';

/** Today in the browser's own time, as a date field writes it. */
const todayIn = (page: Page) =>
  page.evaluate(() => {
    const day = new Date();
    const two = (part: number) => String(part).padStart(2, '0');
    return `${String(day.getFullYear())}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
  });

/** When the reminders' alarm rings next, or undefined while it's rung and not yet set again. */
const alarmAt = (page: Page) =>
  page.evaluate(async (name) => (await chrome.alarms.get(name))?.scheduledTime, ALARM);

/** 9:00 tomorrow, in the browser's own time. */
const tomorrowAtNine = (page: Page) =>
  page.evaluate(() => {
    const day = new Date();
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 9).getTime();
  });

/**
 * Waits for the day's check to end: its last act, after any notification, is to set the alarm
 * again for 9:00 tomorrow.
 */
const checked = async (page: Page) => {
  const next = await tomorrowAtNine(page);
  await expect.poll(() => alarmAt(page), { timeout: 10_000 }).toBe(next);
};

/** Rings the reminders' alarm now, as 9:00 would, and waits for the check it starts to end. */
const ring = async (page: Page) => {
  await page.evaluate(async (name) => {
    await chrome.alarms.create(name, { when: Date.now() + 100 });
  }, ALARM);
  await checked(page);
};

const shown = (page: Page) => page.evaluate(() => chrome.notifications.getAll());

test('a next step due today is reminded by a browser notification, once, and not when off', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  const today = await todayIn(page);
  expect(await page.evaluate(() => new Date().getHours())).toBeGreaterThanOrEqual(9);
  // As installed, the background's first check found nothing due and marked the day. The step is
  // written after it ends, so only a ring can remind it.
  await expect.poll(() => storedSetting(page, 'remindedOn')).toBe(today);
  await checked(page);
  expect(await shown(page)).toEqual({});
  await putRecord(page, 'fillfree', 'records', {
    id: 'r1',
    createdAt: 1,
    updatedAt: 1,
    address: 'https://jobs.lever.co/northwind/r1/apply',
    title: 'Harbour Pilot',
    company: 'Brightwater Ports',
    stage: 'applied',
    sentAt: 1,
    sentBy: 'person',
    moves: [],
    by: 'panel',
    documents: [],
    answers: [],
    notes: '',
    contacts: [],
    steps: [{ id: 's1', words: 'Call the recruiter back', at: 1, due: today }],
  });
  // The day cleared, as on a day whose check hasn't run yet, so the next ring is the day's first.
  await putRecord(page, 'fillfree', 'settings', { key: 'remindedOn', value: '' });

  // Rung, and set again for 9:00 tomorrow, in the browser's own time.
  await ring(page);
  expect(await shown(page)).toEqual({ 'fillfree-reminder-application-r1': true });
  expect(await storedSetting(page, 'remindedOn')).toBe(today);

  // Once a day: rung again the same day, nothing more is sent.
  await page.evaluate(() => chrome.notifications.clear('fillfree-reminder-application-r1'));
  await ring(page);
  expect(await shown(page)).toEqual({});

  // Turned off in Settings, the day's check sends nothing, and still marks the day.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await page.getByText('Remind me when a next step is due').click();
  await expect.poll(() => storedSetting(page, 'remindersOn')).toBe(false);
  await putRecord(page, 'fillfree', 'settings', { key: 'remindedOn', value: '' });
  await ring(page);
  expect(await storedSetting(page, 'remindedOn')).toBe(today);
  expect(await shown(page)).toEqual({});
});
