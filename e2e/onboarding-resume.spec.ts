import { statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  chooseResume,
  dropFile,
  giveResume,
  holdReads,
  keptFiles,
  ownPaper,
  releaseReads,
  resumeRead,
  settled,
  storedSetting,
} from './onboarding-steps';

/* Onboarding's resume step (SPEC 4.1, step 2): a file dropped or chosen, read on this device. */

const open = async (page: Page, extensionId: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
};

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

/** Where their own paper is drawn. */
async function paperBox(page: Page) {
  await settled(page);
  const box = await ownPaper(page).boundingBox();
  if (box === null) throw new Error('Their paper isn’t on screen.');
  return box;
}

/** A file's own bytes, for one that's dropped. */
const fixture = (name: string) => readFile(`src/resume/fixtures/${name}`);

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

test('reads a chosen resume on this device, shows what it found, and goes on', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await expect(heading(page)).toHaveText('drop your resume.');
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  // With none to hand, where to get one, and the way on without.
  await expect(page.getByText(/^No file\? On LinkedIn/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go on without one' })).toBeVisible();

  await giveResume(page);

  const stored = (await storedSetting(page, 'resumeImport')) as {
    fileName: string;
    counts: { roles: number; degrees: number; skills: number };
  };
  expect(stored.fileName).toBe('alex-rivera.pdf');
  // The numbers on screen are the stored ones, and the step says where they're checked.
  expect(stored.counts).toEqual({ roles: 2, degrees: 1, skills: 4 });
  await expect(heading(page)).toHaveText('2 roles, 1 degree, 4 skills.');
  await expect(
    page.getByText('That’s what your resume says. You’ll check it in step 3.'),
  ).toBeVisible();
  // With a resume in, the ways to do without one have gone.
  await expect(page.getByText(/^No file\?/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Type the basics' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
});

test('their paper is blank, then its lines are on their way, then it says what was read, all in one place', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  const paper = ownPaper(page);
  await expect(paper).toContainText('Drop it here');
  const blank = await paperBox(page);

  await chooseResume(page);
  await expect(heading(page)).toHaveText('got it.');
  // Nothing's known to say of it yet.
  await expect(paper).not.toContainText('Drop it here');
  expect((await paper.innerText()).trim()).toBe('');
  expect(await paperBox(page)).toEqual(blank);

  await releaseReads(page);
  await expect(resumeRead(page)).toBeAttached();
  await expect(paper).toContainText('Alex Rivera');
  await expect(paper).toContainText('Parcel');
  await expect(paper).toContainText('Senior Product Designer');
  expect(await paperBox(page)).toEqual(blank);
});

test('says it has the file as it lands, and reads it on this device while they go on', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  const away: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('chrome-extension://')) away.push(request.url());
  });
  await chooseResume(page);
  await expect(heading(page)).toHaveText('got it.');
  await expect(
    page.getByRole('main').getByText('Reading alex-rivera.pdf on this device'),
  ).toBeVisible();
  await expect(
    page.getByText('You don’t have to wait. It’ll be ready by the next step.'),
  ).toBeVisible();
  // The way on is there at once.
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
  await releaseReads(page);
  // Their paper comes along, and is filled there.
  await expect(ownPaper(page)).toContainText('Alex Rivera');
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
  await expect(page.getByRole('button', { name: 'Use another file' })).toBeVisible();
  await chooseResume(page, 'mei-tanaka.docx');
  await expect.poll(() => keptFiles(page)).toMatchObject([{ name: 'mei-tanaka.docx' }]);
  await expect(ownPaper(page)).toContainText('Mei Tanaka');
});

test('takes a file dropped anywhere on the page', async ({ page, extensionId }) => {
  await open(page, extensionId);
  await dropFile(
    page,
    { name: 'mei-tanaka.docx', type: WORD, bytes: await fixture('mei-tanaka.docx') },
    async () => {
      await expect(heading(page)).toHaveText('let go.');
      await expect(ownPaper(page)).toContainText('Let go');
    },
  );
  await expect(resumeRead(page)).toBeAttached();
  await expect(ownPaper(page)).toContainText('Mei Tanaka');
});

test('a second file dropped while the first is read is the one it ends with', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  await chooseResume(page);
  await expect(page.getByText('Reading alex-rivera.pdf on this device')).toBeVisible();

  await dropFile(page, {
    name: 'mei-tanaka.docx',
    type: WORD,
    bytes: await fixture('mei-tanaka.docx'),
  });
  await expect(page.getByText('Reading mei-tanaka.docx on this device')).toBeVisible();
  await releaseReads(page);
  await expect(resumeRead(page)).toBeAttached();
  await expect(ownPaper(page)).toContainText('Mei Tanaka');
  await expect.poll(() => keptFiles(page)).toMatchObject([{ name: 'mei-tanaka.docx' }]);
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

  await expect(heading(page)).toHaveText('not a PDF or Word file.');
  await expect(page.getByRole('alert')).toHaveText(
    'not a PDF or Word file. Save your resume as a PDF or a Word file (.docx), then drop that one.',
  );
  await expect(page.getByRole('button', { name: 'Choose another file' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Type the basics' })).toBeVisible();
  // A file of a kind fillfree doesn't read is the person's to change, so it has no code.
  await expect(page.getByRole('link', { name: 'Report it' })).toHaveCount(0);
  // The way on without it, where "Skip setup" above skips the rest of setup.
  await expect(page.getByRole('banner').getByRole('button', { name: 'Skip setup' })).toBeVisible();
  await page.getByRole('button', { name: 'Go on without it' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
});

test('a file too big to read leaves the one it has', async ({ page, extensionId }) => {
  await open(page, extensionId);
  await giveResume(page);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'large.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.alloc(21_000_000),
    });
  await expect(heading(page)).toHaveText('that one’s too big.');
  await expect(page.getByRole('alert')).toContainText('It’s over 20 MB');
  expect(await keptFiles(page)).toMatchObject([{ name: 'alex-rivera.pdf' }]);
  await page.reload();
  await expect(heading(page)).toHaveText('2 roles, 1 degree, 4 skills.');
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

  await expect(heading(page)).toHaveText('that one won’t open.');
  await expect(page.getByRole('alert')).toContainText('That PDF looks damaged.');
  const report = page.getByRole('link', { name: 'Report it' });
  await expect(report.locator('..')).toHaveText('E403 · Report it');
  await expect(report).toHaveAttribute(
    'href',
    `chrome-extension://${extensionId}/dashboard.html#/report?code=E403&step=resume`,
  );
});

/** A PDF that won't open, given while the reader is held, and they've gone on to their AI. */
async function goOnWithBroken(page: Page, extensionId: string) {
  await holdReads(page);
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 and nothing else'),
    });
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(heading(page)).toHaveText('pick your AI.');
}

/** What the steps after say of a resume that couldn't be read. */
const late = (page: Page) => page.getByText('fillfree couldn’t read your resume.');

test('a resume that couldn’t be read once they had gone on is said where they are, and on each step after, with the way to give another', async ({
  page,
  extensionId,
}) => {
  await goOnWithBroken(page, extensionId);
  await expect(late(page)).toHaveCount(0);
  const before = await heading(page).boundingBox();
  await releaseReads(page);
  await expect(page.getByRole('alert')).toHaveText('fillfree couldn’t read your resume.');
  // It comes into the room over the title, which stays where it was, and doesn't take the keyboard.
  expect(await heading(page).boundingBox()).toEqual(before);
  await expect(heading(page)).toBeFocused();

  // The next step says it too, but not aloud again.
  await page.getByRole('button', { name: 'Go on without AI' }).click();
  await expect(heading(page)).toHaveText('no details yet.');
  await expect(late(page)).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.getByRole('link', { name: 'Try another file' }).click();
  await expect(page).toHaveURL(/#\/resume$/);
  // The resume's own step says why, and asks for another in its own place.
  await expect(heading(page)).toHaveText('that one won’t open.');
  await expect(late(page)).toHaveCount(0);
  await giveResume(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(heading(page)).toHaveText('pick your AI.');
  await expect(late(page)).toHaveCount(0);
});

test('nothing more is said of a resume that couldn’t be read once they go on without it, or type the basics', async ({
  page,
  extensionId,
}) => {
  await goOnWithBroken(page, extensionId);
  await releaseReads(page);
  await page.getByRole('link', { name: 'Try another file' }).click();
  await page.getByRole('button', { name: 'Go on without it' }).click();
  await expect(heading(page)).toHaveText('pick your AI.');
  await expect(late(page)).toHaveCount(0);

  await page.goBack();
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 and nothing else'),
    });
  await expect(heading(page)).toHaveText('that one won’t open.');
  await page.getByRole('button', { name: 'Type the basics' }).click();
  await page.getByLabel('Your name').fill('Ada Pike');
  await page.getByRole('button', { name: 'That’s me' }).click();
  await expect(heading(page)).toHaveText('pick your AI.');
  await expect(ownPaper(page)).toContainText('Ada Pike');
  await expect(late(page)).toHaveCount(0);
});

test('shows the resume it read when the person comes back, and Enter goes on', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await giveResume(page);

  await page.reload();

  await expect(heading(page)).toHaveText('2 roles, 1 degree, 4 skills.');
  await expect(ownPaper(page)).toContainText('Alex Rivera');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/ai$/);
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
  await expect(heading(page)).toHaveText('pick your AI.');
  await page.getByRole('button', { name: 'Back' }).click();
  // Read on an earlier visit, it says so at once.
  await expect(heading(page)).toHaveText('2 roles, 1 degree, 4 skills.');
  // Finished on an earlier visit, the step on screen is marked as where the person is.
  await expect(segment).toHaveAttribute('data-state', 'current');
  await expect(segment).not.toHaveAttribute('data-filling');
});

test('the basics typed on their own sheet are kept, and read back on the next step', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await page.getByRole('button', { name: 'Type the basics' }).click();
  await expect(heading(page)).toHaveText('type the basics.');
  const sheet = page.getByRole('form', { name: 'The basics' });
  await expect(sheet.getByLabel('Your name')).toBeFocused();
  // A form always asks for a name, so this one does too.
  await sheet.getByRole('button', { name: 'That’s me' }).click();
  await expect(sheet.getByText('Forms always ask for your name.')).toBeVisible();
  await sheet.getByLabel('Your name').fill('Ada Pike');
  await sheet.getByLabel('What you do').fill('Fleet planner');
  await sheet.getByLabel('Job title').fill('Dock Scheduler');
  await sheet.getByLabel('Company').fill('Northwind Freight');
  await sheet.getByRole('button', { name: 'That’s me' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
  await expect(ownPaper(page)).toContainText('Ada Pike');
  await expect(ownPaper(page)).toContainText('Northwind Freight');

  // And on their details, which came from them and no resume.
  await page.evaluate(() => {
    location.hash = '#/profile';
  });
  await expect(heading(page)).toHaveText('nothing to check.');
  await expect(
    page.getByText('This is what fillfree fills your forms with. You can change any of it.'),
  ).toBeVisible();
});
