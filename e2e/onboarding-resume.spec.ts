import { statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import {
  giveResume,
  holdReads,
  keptFiles,
  releaseReads,
  settled,
  storedSetting,
} from './onboarding-steps';

/* Onboarding's resume step (SPEC 4.1, step 2): a file dropped or chosen, read on this device. */

const open = async (page: Page, extensionId: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
};

/** Where `locator` is drawn on the page. */
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('It isn’t on screen.');
  return box;
}

/**
 * Each of `parts` starts at the same left edge, to the right of the profile's fields in `zone`, and
 * below the one before it.
 */
async function expectBesideTheFields(zone: Locator, parts: Locator[]): Promise<void> {
  const fields = await boxOf(zone.locator('dl'));
  const boxes = await Promise.all(parts.map(boxOf));
  for (const [index, part] of boxes.entries()) {
    expect(part.x).toBeGreaterThan(fields.x + fields.width);
    expect(Math.abs(part.x - (boxes[0]?.x ?? 0))).toBeLessThanOrEqual(1);
    const below = boxes[index + 1];
    if (below !== undefined) expect(part.y + part.height).toBeLessThanOrEqual(below.y);
  }
}

/** How far the highlighter has run over each of the profile's bars, as a part of the bar. */
const inked = (zone: Locator) =>
  zone.locator('dd > span:has(> span:empty)').evaluateAll((bars) =>
    bars.map((bar) => {
      const ink = bar.firstElementChild?.getBoundingClientRect().width ?? 0;
      return Math.round((100 * ink) / bar.getBoundingClientRect().width) / 100;
    }),
  );

test('reads a chosen resume on this device, shows what it found, and goes on', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('drop your resume.');
  await expect(page.getByRole('button', { name: 'continue' })).toHaveCount(0);

  await giveResume(page);

  const stored = (await storedSetting(page, 'resumeImport')) as {
    fileName: string;
    counts: { skills: number };
  };
  expect(stored.fileName).toBe('alex-rivera.pdf');
  // Read, the step's words say so (DESIGN, "A step's words once it's done").
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('your resume is read.');
  await expect(
    page.getByText(
      'fillfree read it on this device and filled in your profile. It’s what fills your forms.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText(/A PDF or Word file works/u)).toHaveCount(0);
  // The number on screen is the stored one.
  await expect(page.getByRole('status')).toContainText(`${String(stored.counts.skills)} skills`);
  // With a resume in, the way to make one has gone.
  await expect(page.getByText(/^No resume\?/)).toHaveCount(0);
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
});

test('keeps the card where it is as the read finishes and the words change', async ({
  page,
  extensionId,
}) => {
  // 800 wide, where nothing beside the title sets the head's height: a lead a line shorter once
  // read pulled the card up 27px as its fields filled.
  await page.setViewportSize({ width: 800, height: 900 });
  await open(page, extensionId);
  const zone = page.getByRole('region', { name: 'Your resume file' });
  const before = await boxOf(zone);
  await giveResume(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('your resume is read.');
  expect((await boxOf(zone)).y).toBeCloseTo(before.y, 0);
});

test('says it’s read once the last box is written in, not as the read lands', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.clock.install();
  await open(page, extensionId);
  const heading = page.getByRole('heading', { level: 1 });
  const segment = page.getByRole('banner').locator('[data-state]').first();
  // Held, so the boxes' turns are counted on the page's clock, from the moment the read lands.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  const zone = page.getByRole('region', { name: 'Your resume file' });
  await expect(zone.locator('dd').first()).toHaveText('Alex Rivera');
  // Its three boxes are written in, 100ms and then 500ms each (DESIGN 5.4): until the last is,
  // the title, the card and the bar all still say it's being read.
  await page.clock.runFor(1500);
  await expect(heading).toHaveText('drop your resume.');
  await expect(page.getByRole('status')).toHaveText(
    'Got it. Keep going. It’ll be ready by the next step.',
  );
  await expect(zone).toContainText('Reading it on this device');
  await expect(segment).toHaveAttribute('data-state', 'current');
  await page.clock.runFor(100);
  await expect(heading).toHaveText('your resume is read.');
  await expect(page.getByRole('status')).toContainText('Read. Found');
  await expect(segment).toHaveAttribute('data-state', 'done');
});

test('a second file leaves the bar’s segment done while its boxes are written in', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.clock.install();
  await open(page, extensionId);
  const segment = page.getByRole('banner').locator('[data-state]').first();
  const zone = page.getByRole('region', { name: 'Your resume file' });
  const input = page.locator('input[type=file]').first();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await input.setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  await expect(zone.locator('dd').first()).toHaveText('Alex Rivera');
  await page.clock.runFor(1600);
  await expect(segment).toHaveAttribute('data-state', 'done');
  // The first read's words in the boxes: while a file is read they give way to bars, and the
  // second read's are drawn afresh, so a new one says it has landed.
  const words = zone.locator('dd > [class*="_value_"]').first();
  const first = await words.elementHandle();
  await input.setInputFiles({
    name: 'second.pdf',
    mimeType: 'application/pdf',
    buffer: await readFile('src/resume/fixtures/alex-rivera.pdf'),
  });
  await page.waitForFunction((old) => {
    const now = document.querySelector('dd > [class*="_value_"]');
    return now !== null && now !== old;
  }, first);
  // The step was already done, so its segment stays so while the second file is written in.
  await page.clock.runFor(500);
  await expect(zone).toContainText('Reading it on this device');
  await expect(segment).toHaveAttribute('data-state', 'done');
  await page.clock.runFor(1100);
  await expect(page.getByRole('status')).toContainText('Read. Found');
  await expect(segment).toHaveAttribute('data-state', 'done');
});

test('a file too big to read, dropped while a read is written in, leaves the segment as the step is', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.clock.install();
  await open(page, extensionId);
  const segment = page.getByRole('banner').locator('[data-state]').first();
  const zone = page.getByRole('region', { name: 'Your resume file' });
  const input = page.locator('input[type=file]').first();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await input.setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  await expect(zone.locator('dd').first()).toHaveText('Alex Rivera');
  await page.clock.runFor(500);
  await expect(segment).toHaveAttribute('data-state', 'current');
  await input.setInputFiles({
    name: 'large.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(21_000_000),
  });
  await expect(zone).toContainText('over 20 MB');
  // The first read finished the step, and nothing is being written in now, so it says so.
  await page.clock.runFor(1100);
  await expect(segment).toHaveAttribute('data-state', 'done');
});

test('says "got it. keep going." as a file lands, and reads it on this device while they go on', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  // With no resume, a way to make one from their own LinkedIn profile, and fillfree reads only that.
  await expect(
    page.getByText(
      'No resume? On your LinkedIn profile, open More (or Resources), then Save to PDF, and drop that file here.',
    ),
  ).toBeVisible();
  const away: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('chrome-extension://')) away.push(request.url());
  });
  // Slowed down, so the read is still going when the screen is looked at.
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 30 });
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  const said = page.getByRole('main').getByRole('status');
  await expect(said).toHaveText('Got it. Keep going. It’ll be ready by the next step.');
  // A resume is in, so the way to make one goes as it lands, before it's read.
  await expect(page.getByText(/^No resume\?/)).toHaveCount(0);
  // Nothing to watch: the way on is there at once, and there's no spinner.
  await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await expect(said).toContainText('Read.', { timeout: 30_000 });
  // Read on this device: nothing left the page.
  expect(away).toEqual([]);
});

test('keeps the file itself, as it was given, and a second file in its place', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');

  // Kept to attach to applications (SPEC 4.7): the same bytes, by its size on disk.
  const size = statSync('src/resume/fixtures/alex-rivera.pdf').size;
  expect(await keptFiles(page)).toEqual([{ kind: 'resume', name: 'alex-rivera.pdf', size }]);

  // Another resume, of another made-up person: it's the one kept now, alone.
  await giveResume(page, 'mei-tanaka.docx');
  await expect.poll(() => keptFiles(page)).toMatchObject([{ name: 'mei-tanaka.docx' }]);
});

test('takes a file dropped anywhere on the page', async ({ page, extensionId }) => {
  await open(page, extensionId);
  const bytes = [...(await readFile('src/resume/fixtures/mei-tanaka.docx'))];
  const dataTransfer = await page.evaluateHandle((data) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array(data)], 'mei-tanaka.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
    );
    return transfer;
  }, bytes);

  await page.dispatchEvent('footer', 'dragenter', { dataTransfer });
  await expect(page.getByText('Let go, and fillfree reads it on this device.')).toBeVisible();
  await page.dispatchEvent('footer', 'drop', { dataTransfer });

  await expect(page.getByText('Let go, and fillfree reads it on this device.')).toBeHidden();
  await expect(page.getByRole('status')).toContainText('Read.');
  await expect(page.getByText('mei-tanaka.docx')).toBeVisible();
});

test("says plainly when it can't read a file, and keeps the ways on", async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'resume.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Alex Rivera'),
    });

  await expect(page.getByRole('status')).toHaveText(
    'fillfree reads a PDF or a Word (.docx) file. Save your resume as one, then try again.',
  );
  await expect(page.getByRole('button', { name: 'Choose a different file' })).toBeVisible();
  // A file of a kind fillfree doesn't read is the person's to change, so it has no code.
  await expect(page.getByRole('link', { name: 'Report it' })).toHaveCount(0);
  // Without a resume it can read, the way to make one stays.
  await expect(page.getByText(/^No resume\?/)).toBeVisible();
  // The way on without one says what it skips, where "Skip setup" above skips the rest of setup.
  await expect(page.getByRole('banner').getByRole('button', { name: 'Skip setup' })).toBeVisible();
  await page.getByRole('button', { name: 'Go on without a resume' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
});

test('gives a PDF it couldn’t open its code, and a way to report it on the dashboard', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 and nothing else'),
    });

  await expect(page.getByRole('status')).toHaveText(
    'fillfree couldn’t open that PDF. It may be damaged or locked.',
  );
  const report = page.getByRole('link', { name: 'Report it' });
  await expect(report.locator('..')).toHaveText('Code E403 · Report it');
  await expect(report).toHaveAttribute(
    'href',
    `chrome-extension://${extensionId}/dashboard.html#/report?code=E403&step=resume`,
  );
});

test('shows the resume it read when the person comes back, and Enter goes on', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await giveResume(page);

  await page.reload();

  await expect(page.getByText('alex-rivera.pdf')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Read.');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/ai$/);
});

test('the highlighter runs over the profile’s bars as the file is read, and gives way to what it found', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  await settled(page);
  const zone = page.getByRole('region', { name: 'Your resume file' });
  expect(await inked(zone)).toEqual([0, 0, 0]);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');

  // Being read: the brand's highlighter over each bar, in a panel like any other.
  await expect(zone).toContainText('30 KB · Reading it on this device');
  await settled(page);
  expect(await inked(zone)).toEqual([1, 1, 1]);
  expect(await zone.evaluate((area) => getComputedStyle(area).borderTopStyle)).toBe('solid');

  // Read: what it found, each in a box under its label, where the bars were.
  // The file's line doesn't say "Read" too: the message under it starts with it.
  await releaseReads(page);
  await expect(page.getByRole('status')).toContainText('Read.');
  await expect(zone).toContainText('30 KB · on this device');
  await expect(zone.getByRole('term')).toHaveText(['Name', 'Role', 'Skills']);
  await expect(zone.getByRole('definition')).toHaveText([
    'Alex Rivera',
    'Senior Product Designer, Parcel',
    'Figma, prototyping and 2 more',
  ]);
  expect(await inked(zone)).toEqual([]);
});

test('a second file runs the highlighter again from the start, chosen while the first is read', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await holdReads(page);
  await open(page, extensionId);
  const zone = page.getByRole('region', { name: 'Your resume file' });
  const input = page.locator('input[type=file]').first();
  await input.setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  await expect(zone).toContainText('Reading it on this device');
  await settled(page);
  expect(await inked(zone)).toEqual([1, 1, 1]);

  await input.setInputFiles({
    name: 'second.pdf',
    mimeType: 'application/pdf',
    buffer: await readFile('src/resume/fixtures/alex-rivera.pdf'),
  });
  await expect(zone).toContainText('second.pdf');
  // The last bar's highlighter waits for the two before it, so it hasn't reached its end yet.
  expect((await inked(zone))[2]).toBeLessThan(1);
  await settled(page);
  expect(await inked(zone)).toEqual([1, 1, 1]);
});

test('before a file, the box is the profile’s first fields, with what to do beside them', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await settled(page);
  const zone = page.getByRole('region', { name: 'Your resume file' });
  // A picture of what the resume fills, not boxes to type in: a bar in each, and no stock glyph.
  await expect(zone.locator('dl[aria-hidden="true"] dt')).toHaveText(['Name', 'Role', 'Skills']);
  expect(await inked(zone)).toEqual([0, 0, 0]);
  expect(await zone.locator('svg').count()).toBe(0);
  await expectBesideTheFields(zone, [
    zone.getByText('Drop it anywhere on this page, or choose it from your files.'),
    zone.getByRole('button', { name: 'Choose a file' }),
  ]);
});

test('the box keeps its height as a file lands and is read', async ({ page, extensionId }) => {
  await holdReads(page);
  await open(page, extensionId);
  await settled(page);
  const zone = page.getByRole('region', { name: 'Your resume file' });
  const empty = (await boxOf(zone)).height;
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  await expect(zone).toContainText('Reading it on this device');
  expect((await boxOf(zone)).height).toBe(empty);
  await releaseReads(page);
  await expect(page.getByRole('status')).toContainText('Read.');
  expect((await boxOf(zone)).height).toBe(empty);
});

test('a file it can’t read sits where a read one does, over its reason and the way to another', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Notes') });
  const zone = page.getByRole('region', { name: 'Your resume file' });
  const reason = zone.getByText(/^fillfree reads a PDF or a Word/);
  await expect(reason).toBeVisible();
  await settled(page);
  // Nothing was read, so nothing is marked.
  expect(await inked(zone)).toEqual([0, 0, 0]);
  await expectBesideTheFields(zone, [
    // The file's tile and name, together.
    zone
      .locator('div')
      .filter({ has: page.locator('svg') })
      .filter({ has: page.getByText('notes.txt') })
      .last(),
    reason,
    zone.getByRole('button', { name: 'Choose a different file' }),
  ]);
});

test('its segment fills as the resume is read, and coming back shows where they are', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  const segment = page.getByRole('banner').locator('[data-state]').first();
  await expect(segment).toHaveAttribute('data-state', 'current');
  await giveResume(page);
  // SPEC 4.1's medium moment, as the AI and pin steps play it.
  await expect(segment).toHaveAttribute('data-state', 'done');
  await expect(segment).toHaveAttribute('data-filling', '');
  await page.keyboard.press('Enter');
  // On the AI step, as a person would be before going back.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('pick your ai.');
  await page.goBack();
  // Read on an earlier visit, it says so at once.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('your resume is read.');
  // Finished on an earlier visit, the step on screen is marked as where the person is.
  await expect(segment).toHaveAttribute('data-state', 'current');
  await expect(segment).not.toHaveAttribute('data-filling');
});

test('"type the basics" goes to the profile step', async ({ page, extensionId }) => {
  await open(page, extensionId);
  await page.getByRole('link', { name: 'type the basics' }).click();
  await expect(page).toHaveURL(/#\/profile$/);
});
