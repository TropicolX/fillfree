import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { standingEntry, type Standing } from '../src/bank/standing';
import { putRecord } from './storage';

/**
 * Once the page's fonts have loaded and what moves has come to rest, for measuring where things
 * sit: a step's parts rise in from below, so a box measured mid-rise sits lower than it ends up,
 * and the page scrolls smoothly to what a card asks about, so one measured mid-scroll is higher.
 * Wait for the page to draw first: until it has, nothing moves, and this returns at once.
 */
export async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    );
    // A scroll is over when the page is in the same place for a few frames running.
    await new Promise<void>((still) => {
      let [last, same] = [scrollY, 0];
      const look = () => {
        same = scrollY === last ? same + 1 : 0;
        last = scrollY;
        if (same >= 4) still();
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  });
}

/** Their own paper, which setup fills as it goes: a picture, hidden from screen readers. */
export const ownPaper = (page: Page) =>
  page.locator('[data-theme="light"][aria-hidden="true"]').first();

/** What's said aloud of a resume once it's read. */
export const resumeRead = (page: Page) =>
  page.getByRole('status').filter({ hasText: /^Your resume is read/ });

/** Chooses a fixture resume on onboarding's resume step. */
export const chooseResume = (page: Page, fixture = 'alex-rivera.pdf'): Promise<void> =>
  page.locator('input[type=file]').first().setInputFiles(`src/resume/fixtures/${fixture}`);

/** Gives onboarding's resume step a fixture resume, and waits until it has been read. */
export async function giveResume(page: Page, fixture?: string): Promise<void> {
  await chooseResume(page, fixture);
  await expect(resumeRead(page)).toBeAttached();
}

/** Drops a fixture resume on the page, as a person does from their files. */
export async function dropResume(page: Page, fixture = 'alex-rivera.pdf'): Promise<void> {
  const bytes = await readFile(`src/resume/fixtures/${fixture}`);
  await dropFile(page, { name: fixture, type: 'application/pdf', bytes });
}

/** Drops a file on the page, held over it first while `over` looks. */
export async function dropFile(
  page: Page,
  { name, type, bytes }: { name: string; type: string; bytes: Buffer },
  over: () => Promise<void> = () => Promise.resolve(),
): Promise<void> {
  const dataTransfer = await page.evaluateHandle(
    (file) => {
      const transfer = new DataTransfer();
      const held = Uint8Array.from(atob(file.bytes), (letter) => letter.charCodeAt(0));
      transfer.items.add(new File([held], file.name, { type: file.type }));
      return transfer;
    },
    { name, type, bytes: bytes.toString('base64') },
  );
  await page.dispatchEvent('body', 'dragenter', { dataTransfer });
  await over();
  await page.dispatchEvent('body', 'drop', { dataTransfer });
}

/**
 * Holds what the PDF reader says (pdf.js runs in a worker) until `releaseReads`, so a read is still
 * going, for certain, when the person moves on. Slowing the page's CPU only raced it: the reader's
 * worker parses at full speed while the page's press is slowed, and under a full run's load a
 * broken file could fail mid-press, taking "continue" away before the press landed.
 */
export const holdReads = (page: Page) =>
  page.addInitScript(() => {
    const held: (() => void)[] = [];
    let holding = true;
    class Held extends Worker {
      override addEventListener(
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions,
      ): void {
        if (type !== 'message') {
          super.addEventListener(type, listener, options);
          return;
        }
        const hear = (event: Event) => {
          if (typeof listener === 'function') listener.call(this, event);
          else listener.handleEvent(event);
        };
        super.addEventListener(
          type,
          (event) => {
            if (holding)
              held.push(() => {
                hear(event);
              });
            else hear(event);
          },
          options,
        );
      }
    }
    Object.assign(window, {
      Worker: Held,
      releaseReads: () => {
        holding = false;
        for (const deliver of held.splice(0)) deliver();
      },
    });
  });

/** Lets what the PDF reader said through, and all it says from then on. */
export const releaseReads = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { releaseReads: () => void }).releaseReads();
  });

/** A setting as fillfree stored it, read from its database on an extension page. */
export function storedSetting(page: Page, key: string): Promise<unknown> {
  return page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const opening = indexedDB.open('fillfree');
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const getting = db.transaction('settings').objectStore('settings').get(name);
          getting.onerror = () => {
            reject(new Error(String(getting.error)));
          };
          getting.onsuccess = () => {
            resolve((getting.result as { value?: unknown } | undefined)?.value);
            db.close();
          };
        };
      }),
    key,
  );
}

/**
 * Stores a setting as fillfree would, for a test that needs one made earlier. The database must
 * exist, so open a fillfree page first; reload it to read the setting.
 */
export function putSetting(page: Page, key: string, value: unknown): Promise<void> {
  return page.evaluate(
    ({ name, stored }) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('fillfree');
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const putting = db.transaction('settings', 'readwrite').objectStore('settings');
          const request = putting.put({ key: name, value: stored });
          request.onerror = () => {
            reject(new Error(String(request.error)));
          };
          request.onsuccess = () => {
            db.close();
            resolve();
          };
        };
      }),
    { name: key, stored: value },
  );
}

/**
 * Keeps the settings busy, as a long write in another tab does, so what other pages read or write
 * there waits. Gives back what ends it.
 */
export async function keepSettingsBusy(elsewhere: Page): Promise<() => Promise<void>> {
  await elsewhere.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('fillfree');
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const settings = db.transaction('settings', 'readwrite').objectStore('settings');
          let busy = true;
          Object.assign(window, {
            letSettingsGo: () => {
              busy = false;
            },
          });
          // Asked something for as long as it's busy, as a transaction asked nothing ends.
          const ask = () => {
            settings.count().onsuccess = () => {
              if (busy) ask();
              else db.close();
              resolve();
            };
          };
          ask();
        };
      }),
  );
  return () =>
    elsewhere.evaluate(() => {
      (window as unknown as { letSettingsGo: () => void }).letSettingsGo();
    });
}

/** The answer bank's entries on one shelf, as fillfree stored them, read from its database. */
export function bankShelf(page: Page, shelf: string): Promise<unknown[]> {
  return page.evaluate(
    (name) =>
      new Promise<unknown[]>((resolve, reject) => {
        const opening = indexedDB.open('fillfree');
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const getting = db.transaction('bank').objectStore('bank').getAll();
          getting.onerror = () => {
            reject(new Error(String(getting.error)));
          };
          getting.onsuccess = () => {
            const entries = getting.result as { shelf?: unknown }[];
            resolve(entries.filter((entry) => entry.shelf === name));
            db.close();
          };
        };
      }),
    shelf,
  );
}

/** The files fillfree keeps, as it stored them, read from its database: each one's name and size. */
export function keptFiles(page: Page): Promise<{ kind: string; name: string; size: number }[]> {
  return page.evaluate(
    () =>
      new Promise<{ kind: string; name: string; size: number }[]>((resolve, reject) => {
        const opening = indexedDB.open('fillfree');
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const getting = db.transaction('files').objectStore('files').getAll();
          getting.onerror = () => {
            reject(new Error(String(getting.error)));
          };
          getting.onsuccess = () => {
            const rows = getting.result as { kind: string; name: string; size: number }[];
            resolve(rows.map(({ kind, name, size }) => ({ kind, name, size })));
            db.close();
          };
        };
      }),
  );
}

/** Opens all of the profile on the details step, which shows only what's doubted till asked. */
export const changeAnything = (page: Page) =>
  page.getByRole('button', { name: /^Change something( else)?$/ }).click();

/** "Not found"'s one "Add" on "check your profile", whose menu offers what fillfree found none of. */
export const missingAdd = (page: Page) =>
  page
    .getByRole('region', { name: 'What fillfree read' })
    .getByRole('button', { name: 'Add what wasn’t found' });

/** Picks one of what "Not found"'s "Add" offers: "Add a headline". */
export async function addMissing(page: Page, what: string): Promise<void> {
  await missingAdd(page).click();
  await page.getByRole('menuitem', { name: what, exact: true }).click();
}

/** What "Not found"'s "Add" offers, in order: its menu opened, read, and closed again. */
export async function missingOffered(page: Page): Promise<string[]> {
  await missingAdd(page).click();
  await expect(page.getByRole('menu')).toBeVisible();
  const items = await page.getByRole('menuitem').allTextContents();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  return items;
}

/** “More about you”: the self-ID questions fewer forms ask, as one card first. */
export const MORE_ABOUT_YOU = 'Answer four more now?';

/**
 * Saves "answer once" answers straight into the bank, as onboarding's step saves them, and where
 * the person can already work: for a test that starts after onboarding. On an extension page.
 */
export async function saveAnswers(
  page: Page,
  workIn: readonly string[],
  standings: readonly Standing[],
): Promise<void> {
  await putSetting(page, 'workIn', workIn);
  for (const [index, standing] of standings.entries()) {
    // fillfree's database (`DB_NAME` in src/storage/db.ts) and its bank's store.
    await putRecord(page, 'fillfree', 'bank', {
      ...standingEntry(standing),
      id: `saved-${String(index)}`,
      createdAt: 1,
      updatedAt: 1,
      label: '',
      facts: [],
      when: null,
      where: null,
      questionKinds: [],
      people: [],
      exactFigures: false,
      private: false,
      source: 'typed',
      uses: [],
    });
  }
}
