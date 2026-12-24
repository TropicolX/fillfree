import { WORDS } from './firefox/bidi';
import { EXTENSION_ORIGIN, expect, test } from './firefox/fixtures';

/*
 * Settings' anonymous totals in Firefox, where the switch is Firefox's own permission for
 * "technical and interaction data". This profile lets Firefox give an optional permission without
 * its question, so a press is a yes; the person saying no is the section's browser test.
 */

const SWITCH = 'Send anonymous totals once a day';
const TOTALS = "{ data_collection: ['technicalAndInteraction'] }";

/** Whether the switch shows on, in settings; null before it's there. */
const CHECKED = `(() => {
  const label = [...document.querySelectorAll('label')].find(
    (each) => ${WORDS}(each) === ${JSON.stringify(SWITCH)},
  );
  return label?.querySelector('input')?.checked ?? null;
})()`;

/** Makes `call` on one of fillfree's IndexedDB stores, from one of its pages, once it's kept. */
const inStore = (store: string, call: string) => `new Promise((resolve, reject) => {
  const opening = indexedDB.open('fillfree');
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => {
    const db = opening.result;
    const change = db.transaction(${JSON.stringify(store)}, 'readwrite');
    const request = change.objectStore(${JSON.stringify(store)}).${call};
    change.oncomplete = () => {
      db.close();
      resolve(request.result ?? null);
    };
    change.onerror = () => reject(change.error);
  };
})`;

const A_DAY = JSON.stringify({ day: '2026-12-13', counts: { offers: 1 } });

test('the switch is Firefox’s permission, given by a press and taken away in Firefox', async ({
  extension: { firefox },
}) => {
  const settings = await firefox.open(`${EXTENSION_ORIGIN}/dashboard.html#/settings/privacy`);
  const shown = () => firefox.evaluate<boolean | null>(settings, CHECKED);
  const allowed = () =>
    firefox.evaluate<boolean>(settings, `browser.permissions.contains(${TOTALS})`);
  const unsent = () => firefox.evaluate<number>(settings, inStore('totals', 'count()'));

  // A temporary add-on starts without it, as an install whose dialog had it unticked.
  await expect.poll(shown).toBe(false);
  expect(await allowed()).toBe(false);

  await firefox.press(settings, SWITCH);
  await expect.poll(shown).toBe(true);
  expect(await allowed()).toBe(true);

  // A day counted and a report sent while it's allowed; then it's taken away outside settings,
  // as Firefox's add-ons manager takes it.
  await firefox.evaluate(settings, inStore('totals', `put(${A_DAY})`));
  const sent = {
    sentAt: Date.now() - 60 * 60 * 1000,
    report: { version: '0.1.0', browser: 'firefox', os: 'linux', counts: { offers: 1 } },
  };
  await firefox.evaluate(settings, inStore('sentReports', `put(${JSON.stringify(sent)})`));
  const elsewhere = await firefox.open(`${EXTENSION_ORIGIN}/manifest.json`);
  await firefox.evaluate(elsewhere, `browser.permissions.remove(${TOTALS})`);

  await expect.poll(shown).toBe(false);
  await expect.poll(unsent).toBe(0);
  expect(await firefox.evaluate(settings, inStore('sentReports', 'count()'))).toBe(1);

  // On again, and off from settings: Firefox's permission goes, and what wasn't sent with it.
  await firefox.press(settings, SWITCH);
  await expect.poll(shown).toBe(true);
  await expect.poll(allowed).toBe(true);
  await firefox.evaluate(settings, inStore('totals', `put(${A_DAY})`));
  await firefox.press(settings, SWITCH);

  await expect.poll(shown).toBe(false);
  await expect.poll(allowed).toBe(false);
  await expect.poll(unsent).toBe(0);
  expect(await firefox.evaluate(settings, inStore('sentReports', 'count()'))).toBe(1);
});
