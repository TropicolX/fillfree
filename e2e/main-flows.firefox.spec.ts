import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { FIREFOX_ADDON_ID } from '../wxt.config';
import { FirefoxBidi } from './firefox/bidi';
import { ADDON_UUID, EXTENSION_ORIGIN, FIREFOX_EXTENSION_PATH } from './firefox/fixtures';

/*
 * The flows a person comes to fillfree for, in stock Firefox (SPEC 6's smoke test), one after
 * another in one Firefox of their own, as one person's first time: the resume read on this device.
 */

const RESUME = resolve(import.meta.dirname, '../src/resume/fixtures/alex-rivera.pdf');

let firefox: FirefoxBidi;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  firefox = await FirefoxBidi.launch({
    prefs: {
      'extensions.webextensions.uuids': JSON.stringify({ [FIREFOX_ADDON_ID]: ADDON_UUID }),
      'devtools.jsonview.enabled': false,
    },
  });
  await firefox.installTemporaryAddon(FIREFOX_EXTENSION_PATH);
});

test.afterAll(async () => {
  await firefox.close();
});

/** What a stored setting holds, read from fillfree's database in one of its pages. */
const storedSetting = <T>(tab: string, key: string) =>
  firefox.evaluate<T>(
    tab,
    `new Promise((resolve, reject) => {
      const opening = indexedDB.open('fillfree');
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const getting = opening.result.transaction('settings').objectStore('settings').get(
          ${JSON.stringify(key)},
        );
        getting.onerror = () => reject(getting.error);
        getting.onsuccess = () => {
          resolve(getting.result?.value ?? null);
          opening.result.close();
        };
      };
    })`,
  );

/** What the page says to a screen reader now. */
const said = (tab: string) =>
  firefox.evaluate<string>(
    tab,
    "[...document.querySelectorAll('[role=status]')].map((each) => each.textContent).join(' ')",
  );

test('reads a resume on this device, says what it found, and goes on', async () => {
  const tab = await firefox.open(`${EXTENSION_ORIGIN}/onboarding.html#/resume`);
  await expect
    .poll(() =>
      firefox.evaluate<number>(tab, "document.querySelectorAll('input[type=file]').length"),
    )
    .toBeGreaterThan(0);

  await firefox.setFiles(tab, 'input[type=file]', [RESUME]);

  await expect.poll(() => said(tab), { timeout: 20_000 }).toContain('Read.');
  const stored = await storedSetting<{ fileName: string; counts: { skills: number } }>(
    tab,
    'resumeImport',
  );
  expect(stored.fileName).toBe('alex-rivera.pdf');
  expect(await said(tab)).toContain(`${String(stored.counts.skills)} skills`);
  await firefox.press(tab, 'Continue');
  await expect.poll(() => firefox.evaluate<string>(tab, 'location.hash')).toBe('#/ai');
});
