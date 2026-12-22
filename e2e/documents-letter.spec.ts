import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';
import { putSetting } from './onboarding-steps';
import { putRecord, readStore } from './storage';

/*
 * A job's cover letter page in the built dashboard, with no AI connected: its address opens it,
 * the letter is theirs to write, and what they type is kept, so the page opened again has it;
 * the letter as it prints, in their resume's template, saved as a PDF and a Word file; and the
 * way to it from the job's detail, and back.
 */

const JOB = {
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'lever',
  sourceId: 'practice-studio/1',
  title: 'Harbour Pilot',
  company: 'Practice Studio',
  place: 'Ystad, Sweden',
  listing: 'https://jobs.lever.co/practice-studio/1',
  application: { state: 'unknown' },
  alsoOn: [],
};

const POSTING = {
  jobId: 'job-1',
  from: 'lever|practice-studio/1',
  stamp: '0'.repeat(64),
  reader: 2,
  parts: [{ headings: ['What you bring'], lines: ['Tidal modelling for the night crossings'] }],
};

const PROFILE = {
  id: 'profile-for-pilotage',
  createdAt: 1,
  updatedAt: 1,
  name: 'Pilotage roles',
  contact: {
    fullName: 'Linnea Haverkamp',
    email: 'linnea@example.com',
    phone: '',
    location: { city: 'Ystad', region: '', country: 'Sweden', postalCode: '' },
  },
  headline: 'Harbour pilot',
  summary: '',
  links: [],
  experience: [
    {
      id: 'role-1',
      company: 'Harbour Ferries',
      title: 'Deck Officer',
      location: '',
      start: null,
      end: null,
      current: false,
      summary: '',
      highlights: ['Ran tidal modelling for night sailings'],
    },
  ],
  education: [],
  skills: [],
  projects: [],
  certifications: [],
  languages: [],
};

test('a job’s cover letter opens at its address, and keeps what they write', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(page, 'fillfree', 'postings', POSTING);
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents/job-1/letter`);
  await page.reload();

  await expect(page.getByText('Your cover letter for')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Harbour Pilot' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Connect an AI' })).toBeVisible();
  const greeting = page.getByRole('textbox', { name: 'Greeting', exact: true });
  await expect(greeting).toHaveValue('Dear hiring team at Practice Studio,');
  await expect(page.getByRole('textbox', { name: 'Your name' })).toHaveValue('Linnea Haverkamp');

  const words = 'I run the tidal modelling for our night sailings.';
  await page.getByRole('textbox', { name: 'Paragraph 1' }).fill(words);
  await greeting.fill('Dear Practice Studio team,');
  // Kept as the page is left, before the half second it waits for more keys. The write is
  // waited for before the reload, which would cut one still on its way.
  await page.getByRole('link', { name: 'Back to the job' }).click();
  await expect(page).toHaveURL(/#\/jobs\/job-1$/u);
  await expect
    .poll(async () => {
      const kept = (await readStore(page, 'fillfree', 'letters', `job-1\u0000${PROFILE.id}`)) as
        { frame: { greeting: string }; paragraphs: { words: string }[] } | undefined;
      return [kept?.paragraphs[0]?.words, kept?.frame.greeting];
    })
    .toEqual([words, 'Dear Practice Studio team,']);

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents/job-1/letter`);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Paragraph 1' })).toHaveValue(words);
  await expect(greeting).toHaveValue('Dear Practice Studio team,');
  // A letter of their own: they write it, so nothing says what changing it teaches.
  await expect(
    page.getByText('What you write here is kept with this job as you type.'),
  ).toBeVisible();
});

test('a job’s cover letter prints in their resume’s template, and saves as PDF and Word', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(page, 'fillfree', 'postings', POSTING);
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await putSetting(page, 'resumeTemplate', 'banner');
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents/job-1/letter`);
  await page.reload();

  await page
    .getByRole('textbox', { name: 'Paragraph 1' })
    .fill('I run the tidal modelling for our night sailings.');
  await expect(page.getByText('9 words', { exact: true })).toBeVisible();
  await expect(page.getByText(/^Banner\u00a0· (A4|Letter)\u00a0· 1 page$/u)).toBeVisible();
  const sheet = page.getByRole('group', { name: 'Page 1 of 1' });
  await expect(sheet).toContainText('Linnea Haverkamp');
  await expect(sheet).toContainText('I run the tidal modelling');

  const named = 'Linnea Haverkamp, cover letter, Practice Studio';
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  const pdf = await downloading;
  expect(pdf.suggestedFilename()).toBe(`${named}.pdf`);
  const pdfBytes = await readFile(await pdf.path());
  expect(pdfBytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  const downloadingWord = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Word' }).click();
  const word = await downloadingWord;
  expect(word.suggestedFilename()).toBe(`${named}.docx`);
  const wordBytes = await readFile(await word.path());
  expect(wordBytes.subarray(0, 2).toString('latin1')).toBe('PK');
});

test('a job’s detail leads to its cover letter, and says how long it is once written', async ({
  page,
  extensionId,
}) => {
  const asking = {
    ...POSTING,
    parts: [
      ...POSTING.parts,
      { headings: ['How to apply'], lines: ['Send a CV and a cover letter.'] },
    ],
  };
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(page, 'fillfree', 'postings', asking);
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs/job-1`);
  await page.reload();

  const wayIn = page.getByRole('region', { name: 'Your cover letter for this job' });
  await expect(wayIn).toContainText('Its posting asks for one.');
  await expect(wayIn).toContainText('Write it yourself, set as your resume is.');
  await wayIn.getByRole('link', { name: 'Write my cover letter' }).click();
  await expect(page).toHaveURL(/#\/documents\/job-1\/letter$/u);
  await page
    .getByRole('textbox', { name: 'Paragraph 1' })
    .fill('I run the tidal modelling for our night sailings.');

  // Back at once: what they typed is kept as they leave, and the detail waits for it.
  await page.getByRole('link', { name: 'Back to the job' }).click();
  await expect(wayIn).toContainText('Written for this job, 9 words.');
  await wayIn.getByRole('link', { name: 'Open your cover letter' }).click();
  await expect(page).toHaveURL(/#\/documents\/job-1\/letter$/u);
  await expect(page.getByRole('textbox', { name: 'Paragraph 1' })).toHaveValue(
    'I run the tidal modelling for our night sailings.',
  );
});

test('the Documents page lists a job with a cover letter, and leads back to it', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(page, 'fillfree', 'postings', POSTING);
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents/job-1/letter`);
  await page.reload();
  const words = 'I run the tidal modelling for our night sailings.';
  await page.getByRole('textbox', { name: 'Paragraph 1' }).fill(words);

  // Straight to the Documents page: what they typed is kept as they leave, and the list waits.
  await page.getByRole('link', { name: 'Documents' }).click();
  const forJobs = page.getByRole('region', { name: 'For a job' });
  const job = forJobs.getByRole('listitem');
  await expect(job).toContainText('Cover letter');
  await forJobs.getByRole('link', { name: 'Harbour Pilot, Practice Studio' }).click();
  await expect(page).toHaveURL(/#\/documents\/job-1\/letter$/u);
  await expect(page.getByRole('textbox', { name: 'Paragraph 1' })).toHaveValue(words);
});
