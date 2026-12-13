import { expect, test } from './fixtures';
import { readStore } from './storage';

/* Settings' "Calendars" (SPEC 4.12), in the built extension, over a stand-in calendar site. */

test.use({ grantedSites: ['https://calendar.harbourline.example/*'] });

const SITE = 'https://calendar.harbourline.example';
const ADDRESS = `${SITE}/ical/ama/private-k3y/basic.ics`;

const CALENDAR = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'X-WR-CALNAME:Ama Mensah',
  'BEGIN:VEVENT',
  'UID:deck-officer@harbourline.example',
  'SUMMARY:Deck officer interview, Harbourline',
  'DTSTART:20261218T140000Z',
  'DTEND:20261218T144500Z',
  'END:VEVENT',
  'END:VCALENDAR',
  '',
].join('\r\n');

test('a calendar is added by its private address, kept apart from settings, and removed with Undo', async ({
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
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const section = page.getByRole('region', { name: 'Calendars' });
  const field = section.getByRole('textbox', { name: 'Private address' });

  // A sign-in page isn't a calendar.
  await field.fill(`${SITE}/signin`);
  await section.getByRole('button', { name: 'Add calendar' }).click();
  await expect(section.getByRole('alert')).toHaveText(
    'That address isn’t a calendar. Paste the one that ends in .ics.',
  );
  await expect(section.getByText('Code E605 · Report it')).toBeVisible();

  // Pasted as a webcal address, read over https.
  await field.fill(ADDRESS.replace('https://', 'webcal://'));
  await section.getByRole('button', { name: 'Add calendar' }).click();
  const rows = section.getByRole('list', { name: 'Your calendars' }).getByRole('listitem');
  await expect(rows).toHaveText(['Ama Mensah · calendar.harbourline.exampleRead just nowRemove']);
  await expect(section.getByRole('status')).toHaveText('Added.');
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

  // Kept: there after the page loads again.
  await page.reload();
  await expect(rows).toHaveCount(1);

  await section
    .getByRole('button', { name: 'Remove Ama Mensah · calendar.harbourline.example' })
    .click();
  await expect(rows).toHaveCount(0);
  expect(await readStore(page, 'fillfree-secrets', 'secrets')).toEqual([]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rows).toHaveCount(1);
  expect(await readStore(page, 'fillfree-secrets', 'secrets')).toHaveLength(1);
});
