import { expect, test } from './fixtures';
import { putSetting } from './onboarding-steps';
import { putRecord, readStore } from './storage';

/*
 * The Documents page for a job in the built dashboard, with no AI connected: its address opens it,
 * it leads with code's order of what the posting asks, and a change switched off is kept with the
 * job and the profile, so the page opened again is as it was left. The job's detail leads to it,
 * and says so once it's tailored.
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
  parts: [
    {
      headings: ['What you bring'],
      lines: [
        'Confident route planning with AIS charts',
        'Tidal modelling for the night crossings',
      ],
      items: [0, 1],
    },
  ],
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
      highlights: [
        'Kept the bridge watch on the Ystad crossing',
        'Ran tidal modelling for night sailings',
      ],
    },
  ],
  education: [],
  skills: [
    { id: 'skill-1', name: 'Radar navigation', category: '' },
    { id: 'skill-2', name: 'Tidal modelling', category: '' },
  ],
  projects: [],
  certifications: [],
  languages: [],
};

test('a job’s page leads with what it asks, and keeps a change switched off', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(page, 'fillfree', 'postings', POSTING);
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents/job-1`);
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Harbour Pilot' })).toBeVisible();
  await expect(page.getByText('Practice Studio · Ystad, Sweden')).toBeVisible();
  await expect(page.getByText('2 of 2 in use')).toBeVisible();
  const resume = page.getByRole('group', { name: /^Page 1 of \d+$/u });
  await expect(resume).toContainText('Tidal modelling, Radar navigation');

  const skills = page.getByRole('listitem').filter({ hasText: 'skills this job asks for' });
  await skills.getByText('Use this', { exact: true }).click();
  await expect(page.getByText('1 of 2 in use')).toBeVisible();
  await expect(resume).toContainText('Radar navigation, Tidal modelling');

  // Shown before it's kept: read from the store first, as the reload could cut the write short.
  await expect
    .poll(async () => {
      const [key] = (await readStore(page, 'fillfree', 'tailorings')) as string[];
      return ((await readStore(page, 'fillfree', 'tailorings', key)) as { on: boolean[] }).on;
    })
    .toContain(false);
  await page.reload();
  await expect(page.getByText('1 of 2 in use')).toBeVisible();
  await expect(resume).toContainText('Radar navigation, Tidal modelling');
  await expect(skills.getByRole('switch', { name: 'Use this' })).not.toBeChecked();
});

test('a job’s detail leads to its resume, and the Documents page lists it after', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(page, 'fillfree', 'postings', POSTING);
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs/job-1`);
  await page.reload();

  // Under its ways, a link that says where its resume stands.
  await page.getByRole('link', { name: 'Tailor my resume', exact: true }).click();
  await expect(page).toHaveURL(/#\/documents\/job-1$/u);
  await expect(page.getByRole('heading', { name: 'Harbour Pilot' })).toBeVisible();
  await expect(page.getByText('2 of 2 in use')).toBeVisible();

  await page.getByRole('link', { name: 'Back to the job' }).click();
  await expect(page.getByRole('link', { name: 'Resume tailored' })).toHaveAttribute(
    'href',
    '#/documents/job-1',
  );

  // The Documents page lists it, as someone coming back to their resume finds it.
  await page.getByRole('link', { name: 'Documents' }).click();
  const forJobs = page.getByRole('region', { name: 'For a job' });
  await expect(forJobs).toContainText('2 of 2 changes in use');
  await forJobs.getByRole('link', { name: 'Harbour Pilot, Practice Studio' }).click();
  await expect(page).toHaveURL(/#\/documents\/job-1$/u);
});
