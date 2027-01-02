import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { FIREFOX_ADDON_ID } from '../wxt.config';
import { FirefoxBidi } from './firefox/bidi';
import { ADDON_UUID, EXTENSION_ORIGIN, FIREFOX_EXTENSION_PATH } from './firefox/fixtures';
import { standInsForFirefox, type FirefoxStandIns } from './firefox/stand-ins';
import { GREENHOUSE, GREENHOUSE_EDUCATION } from './sites';

/*
 * The flows a person comes to fillfree for, in stock Firefox (SPEC 6's smoke test), one after
 * another in one Firefox of their own, as one person's first time: the resume read on this device,
 * then an application filled from the side panel, then a job saved from it and found on the board.
 * Job sites are stand-ins under their real hostnames (`standInsForFirefox`); nothing reaches a
 * real site, and nothing is ever submitted.
 */

const RESUME = resolve(import.meta.dirname, '../src/resume/fixtures/alex-rivera.pdf');

let firefox: FirefoxBidi;
let standIns: FirefoxStandIns;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  standIns = await standInsForFirefox([GREENHOUSE]);
  firefox = await FirefoxBidi.launch({
    prefs: {
      'extensions.webextensions.uuids': JSON.stringify({ [FIREFOX_ADDON_ID]: ADDON_UUID }),
      'devtools.jsonview.enabled': false,
      ...standIns.prefs,
    },
    // The stand-ins' certificate is a throwaway.
    capabilities: { acceptInsecureCerts: true },
  });
  await firefox.installTemporaryAddon(FIREFOX_EXTENSION_PATH);
});

test.afterAll(async () => {
  // Either is unset where starting it failed. Firefox goes first, as its connections hold the proxy
  // open, and the stand-ins close whatever Firefox did.
  const started: Partial<{ firefox: FirefoxBidi; standIns: FirefoxStandIns }> = {
    firefox,
    standIns,
  };
  try {
    await started.firefox?.close();
  } finally {
    await started.standIns?.close();
  }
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

  await expect.poll(() => said(tab), { timeout: 20_000 }).toContain('Your resume is read:');
  const stored = await storedSetting<{ fileName: string; counts: { skills: number } }>(
    tab,
    'resumeImport',
  );
  expect(stored.fileName).toBe('alex-rivera.pdf');
  expect(await said(tab)).toContain(`${String(stored.counts.skills)} skills`);
  await firefox.press(tab, 'Continue');
  await expect.poll(() => firefox.evaluate<string>(tab, 'location.hash')).toBe('#/ai');
});

/** What the side panel says of the page it's beside: its first status line. */
const runStatus = (panel: string) =>
  firefox.evaluate<string>(panel, "document.querySelector('[role=status]')?.textContent ?? ''");

test('fills an application from the side panel beside it, with no AI, and submits nothing', async () => {
  const panel = await firefox.open(`${EXTENSION_ORIGIN}/sidepanel.html`);
  // Opened after the panel, the job's page is the tab showing, so it's the one the panel is beside.
  const job = await firefox.open(GREENHOUSE.address);
  await expect
    .poll(() => runStatus(panel), { timeout: 15_000 })
    .toBe('Ready to fill 7 of 16 fields.');

  await firefox.click(panel, 'Fill it');

  await expect
    .poll(() => runStatus(panel), { timeout: 15_000 })
    .toBe('Filled 7 of 16 fields. 9 left for you.');
  // The site's own state has each fill, the resume's file is attached, and nothing was sent.
  const saw = await firefox.evaluate<{ submissions: number; state: Record<string, string> }>(
    job,
    'window.practiceStudio',
  );
  expect(saw.submissions).toBe(0);
  expect(saw.state).toMatchObject({
    first_name: 'Alex',
    last_name: 'Rivera',
    email: 'alex.rivera@example.com',
    country: 'United States',
  });
  expect(
    await firefox.evaluate<string[]>(
      job,
      "[...document.querySelector('#resume').files].map(({ name }) => name)",
    ),
  ).toEqual(['alex-rivera.pdf']);
  // The page came from the stand-in, under the board's own hostname.
  expect(standIns.asked).toContain(GREENHOUSE.address);
});

/** Each column of the board: its heading's words and what its cards say. */
const columns = (board: string) =>
  firefox.evaluate<{ name: string; cards: string }[]>(
    board,
    `[...document.querySelectorAll('[role=grid]')].map((grid) => ({
      name: document.getElementById(grid.getAttribute('aria-labelledby'))?.textContent ?? '',
      cards: grid.textContent,
    }))`,
  );

/** Whether a tab has a button with exactly these words. */
const hasButton = (tab: string, words: string) =>
  firefox.evaluate<boolean>(
    tab,
    `[...document.querySelectorAll('button')].some(
      (each) => each.textContent.trim() === ${JSON.stringify(words)},
    )`,
  );

test('saves a job from the side panel, opens its page, and finds it on the board', async () => {
  const panel = await firefox.open(`${EXTENSION_ORIGIN}/sidepanel.html`);
  await firefox.open(GREENHOUSE_EDUCATION.address);
  await expect.poll(() => hasButton(panel, 'Save this job'), { timeout: 15_000 }).toBe(true);

  await firefox.click(panel, 'Save this job');

  await expect
    .poll(() => said(panel), { timeout: 15_000 })
    .toContain('Saved to your applications.');
  const address = await firefox.evaluate<string>(
    panel,
    `[...document.querySelectorAll('a')].find(
      (each) => each.textContent.trim() === 'Open it',
    )?.href`,
  );
  expect(address.startsWith(`${EXTENSION_ORIGIN}/dashboard.html#/applications/`)).toBe(true);

  const page = await firefox.open(address);
  await expect
    .poll(() =>
      firefox.evaluate<string[]>(
        page,
        "[...document.querySelectorAll('h1, h2')].map((each) => each.textContent.trim())",
      ),
    )
    .toContain('Harbour Pilot');

  const board = await firefox.open(`${EXTENSION_ORIGIN}/dashboard.html#/applications`);
  await expect
    .poll(() => columns(board))
    .toContainEqual({ name: 'Saved 1', cards: expect.stringContaining('Harbour Pilot') });
});
