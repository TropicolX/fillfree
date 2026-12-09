import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { hears, speechStandIn } from './speech-stand-in';
import { cardIn, GREENHOUSE, panelBeside, runStatus, skipCard } from './sites';

/*
 * Talking on a card in the side panel (SPEC 4.14: "a mic on every card, with a live transcript
 * they can fix. The audio is thrown away as soon as it's text"), beside the Greenhouse stand-in,
 * whose "What draws you to working on the water?" gets the why card. No test can speak into a
 * real microphone, so the panel's speech recognition is a stand-in the test makes hear, answering
 * as Chrome does on the device.
 */

const WHY = 'What draws you to working on the water?';

/**
 * What fillfree keeps in the browser that could hold sound, from one of its pages: every value
 * in its storage and in every IndexedDB database it has, walked through. `binary` counts the
 * values that hold bytes (a Blob, an ArrayBuffer, a typed array), as the kept resume's file is
 * one; `audio` counts any that says it's sound (a Blob or a record whose type is "audio/…", or
 * an audio data address).
 */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const count = { binary: 0, audio: 0 };
    const audioType = (value: unknown) => typeof value === 'string' && /^audio\//i.test(value);
    const walk = (value: unknown, seen: Set<unknown>): void => {
      if (value === null || typeof value !== 'object') {
        if (typeof value === 'string' && /^data:audio\//i.test(value)) count.audio += 1;
        return;
      }
      if (seen.has(value)) return;
      seen.add(value);
      if (value instanceof Blob) {
        count.binary += 1;
        if (audioType(value.type)) count.audio += 1;
        return;
      }
      if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
        count.binary += 1;
        return;
      }
      const record = value as Record<string, unknown>;
      if (audioType(record['type']) || audioType(record['mimeType'])) count.audio += 1;
      for (const each of Object.values(record)) walk(each, seen);
    };
    const seen = new Set<unknown>();
    walk(await chrome.storage.local.get(null), seen);
    for (const { name } of await indexedDB.databases()) {
      if (name === undefined) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const opening = indexedDB.open(name);
        opening.onsuccess = () => {
          resolve(opening.result);
        };
        opening.onerror = () => {
          reject(opening.error ?? new Error(name));
        };
      });
      for (const store of db.objectStoreNames) {
        const records = await new Promise<unknown[]>((resolve) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => {
            resolve(request.result);
          };
        });
        walk(records, seen);
      }
      db.close();
    }
    return count;
  });

test('talks a card’s line in the side panel, live and fixable, and keeps no sound', async ({
  context,
  page,
  extensionId,
}) => {
  await speechStandIn(context);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  const heading = cardIn(panel).getByRole('heading');
  while ((await heading.textContent()) !== WHY) await skipCard(panel);
  const before = await kept(panel);

  // Said: the words show in the line as they're heard, with what's kept said beside them.
  await cardIn(panel).getByRole('button', { name: 'The product' }).click();
  await cardIn(panel).getByRole('button', { name: 'Say it' }).click();
  await expect(
    cardIn(panel)
      .getByText('Listening on this device… fillfree keeps your words, never the sound.', {
        exact: true,
      })
      .first(),
  ).toBeVisible();
  const line = cardIn(panel).getByLabel('In your own words (optional)');
  await hears(panel, 'the night crossing is');
  await expect(line).toHaveValue('the night crossing is');
  await hears(panel, 'the night crossings are the best part');
  await expect(line).toHaveValue('the night crossings are the best part');
  await cardIn(panel).getByRole('button', { name: 'Stop' }).click();

  // Fixed by typing, then written and put into the form.
  await line.fill('The night crossings are the best part');
  await cardIn(panel).getByRole('button', { name: 'Write it' }).click();
  const draft = 'What draws me here is the product. The night crossings are the best part.';
  await expect(cardIn(panel).getByLabel('The answer')).toHaveValue(draft);
  await cardIn(panel).getByRole('button', { name: 'Use this' }).click();
  await expect(job.getByLabel(WHY)).toHaveValue(draft);

  // Nothing fillfree keeps holds the sound: no audio, and nothing more in bytes than before.
  const after = await kept(panel);
  expect(after.audio).toBe(0);
  expect(after.binary).toBe(before.binary);
});
