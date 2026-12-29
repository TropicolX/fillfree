import type { Locator, Page } from '@playwright/test';
import { CURRENT_SCHEMA_VERSION } from '../src/storage/backup';
import { violations } from './accessibility';
import { hostBoard, madeUp } from './board-files';
import { expect, test, withMotion } from './fixtures';
import { backUp } from './agent-setup';
import { giveResume, settled } from './onboarding-steps';
import { readStore } from './storage';

/*
 * Onboarding's welcome (SPEC 4.1, screen 1): DESIGN 8's signature moment 1, the way in, and
 * "restore a backup".
 */

const open = async (page: Page, extensionId: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/welcome`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
};

/** An AI connected with a key, as a backup has it: without the key. */
const GEMINI = {
  id: 'gemini',
  kind: 'gemini',
  model: 'gemini-made-up',
  capabilities: { strong: true, structured: true, streaming: true, contextTokens: 32_000 },
};
const RECONNECT = 'keys and sign-ins aren’t in a backup. connect your ai again in settings.';

/** What the FileTrigger hands the browser's file picker. */
const backupInput = (page: Page) => page.locator('input[type="file"]');

test('opens on the brand moment, with the way in and a way back to a backup', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('never fill a job form again.');
  await expect(page.getByRole('button', { name: 'start applying' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'restore a backup' })).toBeVisible();
  // How long setup takes.
  await expect(page.getByText('about 3 minutes. no account, no email.')).toBeVisible();
});

/** Where something is on the page, which it must be. */
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('Not on the page');
  return box;
}

test('is DESIGN 8’s moment 1, with "restore a backup" beside the button and one line under it', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await settled(page);
  // "again." on the highlighter, and the three promises.
  const again = page.getByText('again.', { exact: true });
  expect(await again.evaluate((word) => getComputedStyle(word, '::before').backgroundColor)).toBe(
    'rgb(255, 228, 92)',
  );
  for (const promise of ['applies for you.', 'sounds like you.', 'stays true to you.']) {
    await expect(page.getByText(promise, { exact: true })).toBeVisible();
  }
  // The drawing whole on the brand ground, its fields and the card under them, beside the words,
  // their middles level.
  const ground = await boxOf(page.locator('[data-surface="brand"]'));
  const fields = await boxOf(page.getByRole('main').locator('xpath=following-sibling::*[1]'));
  const words = await boxOf(page.getByRole('main'));
  expect(fields.y + fields.height).toBeLessThanOrEqual(ground.y + ground.height);
  expect(fields.x).toBeGreaterThanOrEqual(words.x + words.width);
  expect(Math.abs(fields.y + fields.height / 2 - (words.y + words.height / 2))).toBeLessThan(1);
  // "restore a backup" beside "start applying" and level with it, and one line under the two.
  const start = await boxOf(page.getByRole('button', { name: 'start applying' }));
  const restore = await boxOf(page.getByRole('button', { name: 'restore a backup' }));
  const line = await boxOf(page.getByText('about 3 minutes. no account, no email.'));
  expect(restore.x).toBeGreaterThanOrEqual(start.x + start.width);
  expect(restore.y + restore.height / 2).toBeCloseTo(start.y + start.height / 2, 0);
  expect(line.y).toBeGreaterThanOrEqual(
    Math.max(start.y + start.height, restore.y + restore.height),
  );
  expect(line.x).toBeCloseTo(start.x, 0);
});

test('fits whole in the window a laptop opens it in, the drawing no taller than the words', async ({
  page,
  extensionId,
}) => {
  for (const [width, height] of [
    [1024, 600],
    [1280, 600],
    [1366, 650],
    [1280, 720],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await open(page, extensionId);
    await settled(page);
    const note = await boxOf(page.getByText('about 3 minutes. no account, no email.'));
    const words = await boxOf(page.getByRole('main'));
    const drawing = await boxOf(page.getByRole('main').locator('xpath=following-sibling::*[1]'));
    const scrolls = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    const size = `${String(width)} by ${String(height)}`;
    // No taller than the words, so the drawing sets neither the stage's height nor where the
    // words sit in it.
    expect.soft(drawing.height, size).toBeLessThanOrEqual(words.height);
    // The way in and the line under it, the last thing on the stage, are in the window, and
    // nothing runs past its foot (DESIGN 8, moment 1).
    expect.soft(note.y + note.height, size).toBeLessThanOrEqual(height);
    expect.soft(scrolls, size).toBeLessThanOrEqual(0);
  }
});

test('start applying, or Enter, goes on to the resume step, and back comes back', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await page.getByRole('button', { name: 'start applying' }).click();
  await expect(page).toHaveURL(/#\/resume$/);
  // The resume step on screen, not only in the address: going back before it renders leaves the
  // welcome as it was, with focus still on the button just pressed, which no person can do.
  await expect(page.getByRole('heading', { level: 1, name: 'drop your resume.' })).toBeFocused();

  await page.goBack();
  await expect(page).toHaveURL(/#\/welcome$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/resume$/);
});

test("restores a backup and welcomes them back, or says why a file isn't one", async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);

  await backupInput(page).setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a backup'),
  });
  await expect(page.getByRole('alert')).toHaveText(
    'that file isn’t a fillfree backup. nothing changed.',
  );
  // Not a backup is the person's to change, so it has no code.
  await expect(page.getByRole('link', { name: 'report it' })).toHaveCount(0);

  // One fillfree couldn't read has its code, in the welcome's lower case.
  await backupInput(page).setInputFiles({
    name: 'fillfree-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        format: 'fillfree-export',
        version: 1,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        exportedAt: '2026-11-28T10:00:00.000Z',
        tables: { leftovers: [{ id: 1 }] },
      }),
    ),
  });
  await expect(page.getByRole('alert')).toHaveText(
    'that backup couldn’t be read, so nothing changed.',
  );
  const report = page.getByRole('link', { name: 'report it' });
  await expect(report.locator('..')).toHaveText('code E401 · report it');
  await expect(report).toHaveAttribute(
    'href',
    `chrome-extension://${extensionId}/dashboard.html#/report?code=E401&step=onboarding`,
  );
  // On the brand ground it takes the ground's colours, as the note and the link beside it do.
  const colour = (locator: Locator) => locator.evaluate((e) => getComputedStyle(e).color);
  expect(await colour(report.locator('..'))).toBe(
    await colour(page.getByText('about 3 minutes. no account, no email.')),
  );
  expect(await colour(report)).toBe(
    await colour(page.getByRole('button', { name: 'restore a backup' })),
  );

  await backupInput(page).setInputFiles({
    name: 'fillfree-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        format: 'fillfree-export',
        version: 1,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        exportedAt: '2026-11-28T10:00:00.000Z',
        tables: {
          settings: [
            { key: 'theme', value: 'dark' },
            { key: 'aiConnections', value: [GEMINI] },
          ],
        },
      }),
    ),
  });
  // It says it's back, with nothing counted that the backup hadn't, then goes on to the dashboard.
  await expect(page.getByRole('heading', { level: 1, name: 'welcome back.' })).toBeFocused();
  await expect(page.getByRole('region', { name: 'Your backup' })).toHaveCount(0);
  // The backup's AI had a key, which it hasn't.
  await expect(page.getByText(RECONNECT)).toBeVisible();
  await page.getByRole('button', { name: 'open the dashboard' }).click();
  await expect(page).toHaveURL(`chrome-extension://${extensionId}/dashboard.html`);
  // What the backup held is what the dashboard now shows.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('a backup with things in it is welcomed back by name, with how many of each came', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page, 'alex-rivera.pdf');
  const backup = await backUp(page, extensionId);
  const asked = await hostBoard(context, {
    US: madeUp(90, 'Peachquay, GA', { countries: ['US'] }),
  });
  await open(page, extensionId);
  await backupInput(page).setInputFiles({
    name: 'fillfree-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await expect(page.getByRole('heading', { level: 1, name: 'welcome back.' })).toBeFocused();
  await expect(
    page.getByText('your backup is restored, Alex. pick up where you left off.'),
  ).toBeVisible();
  // The job board's jobs come meanwhile, and the list of them, for the Jobs page to open on.
  await expect
    .poll(() => readStore(page, 'fillfree', 'shelves'))
    .toContain('US-0123456789ab.json.gz');
  await expect.poll(() => readStore(page, 'fillfree', 'board')).toContain('list as left');
  expect(asked).toContain('index.json');
  await expect(page.getByText(RECONNECT)).toHaveCount(0);
  // Only what came: no row for applications or jobs there are none of.
  const came = page.getByRole('region', { name: 'Your backup' });
  await expect(came.getByRole('term')).toHaveText(['Documents']);
  await expect(came.getByRole('definition')).toHaveText(['1']);
  expect(await violations(page)).toEqual([]);
  // Its count on its label's line, whole, in the narrowest window with the card beside the words
  // and on a phone, where it's under them.
  const count = came.getByRole('definition');
  for (const width of [840, 414]) {
    await page.setViewportSize({ width, height: 896 });
    const [row, label] = [await count.boundingBox(), await came.getByRole('term').boundingBox()];
    if (row === null || label === null) throw new Error('Not on screen.');
    expect(Math.abs(row.y + row.height / 2 - (label.y + label.height / 2))).toBeLessThan(2);
    expect(await count.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  }
  // Enter goes on, as the button does.
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`chrome-extension://${extensionId}/dashboard.html`);
});

test('the way on to the dashboard fades from one page to the other, but not with reduced motion', async ({
  page,
  extensionId,
}) => {
  // Whether the browser showed the page that opened by a transition from the one before it.
  await page.addInitScript(() => {
    addEventListener('pagereveal', ({ viewTransition }) => {
      document.documentElement.dataset['faded'] = String(viewTransition !== null);
    });
  });
  for (const faded of [true, false]) {
    if (faded) await withMotion(page);
    else await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/set`);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await page.getByRole('button', { name: 'open the dashboard' }).click();
    await expect(page).toHaveURL(`chrome-extension://${extensionId}/dashboard.html`);
    await expect(page.locator('html')).toHaveAttribute('data-faded', String(faded));
  }
});

test('its moment plays once and settles, and reduced motion shows the same screen at once', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  const running = () =>
    page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
  await open(page, extensionId);
  expect(await running()).toBeGreaterThan(0);
  // Nothing loops: every animation has finished well after the last one starts.
  await expect.poll(running, { timeout: 3000 }).toBe(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(await running()).toBe(0);
  await expect(page.getByText('again.')).toBeVisible();
});
