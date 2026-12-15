import { putSetting } from './onboarding-steps';
import { expect, test } from './fixtures';
import { putRecord } from './storage';

/*
 * The Jobs list on the built dashboard puts each job's fit first, against the profile in use,
 * from its kept posting: none for a job with no posting, and no fits at all with no profile.
 */

/** A made-up job as the feed keeps one from an employer's board. */
const job = (at: number, title: string) => ({
  id: `job-${String(at)}`,
  createdAt: at,
  updatedAt: at,
  source: 'lever',
  sourceId: `practice-studio/${String(at)}`,
  title,
  company: 'Practice Studio',
  place: 'Ystad, Sweden',
  listing: `https://jobs.lever.co/practice-studio/${String(at)}`,
  application: { state: 'unknown' },
  alsoOn: [],
});

/** A job's posting as the refresh keeps it. */
const posting = (at: number, ...lines: string[]) => ({
  jobId: `job-${String(at)}`,
  from: `lever|practice-studio/${String(at)}`,
  stamp: '0'.repeat(64),
  parts: [{ headings: ['What you bring'], lines }],
});

/** A profile as the profiles table keeps one, every field written. */
const PROFILE = {
  id: 'profile-for-pilotage',
  createdAt: 1,
  updatedAt: 1,
  name: 'Pilotage roles',
  contact: {
    fullName: 'Linnea Haverkamp',
    email: '',
    phone: '',
    location: { city: 'Ystad', region: '', country: 'Sweden', postalCode: '' },
  },
  headline: 'Harbour pilot',
  summary: '',
  links: [],
  experience: [],
  education: [],
  skills: [
    { id: 'skill-1', name: 'Tidal modelling', category: '' },
    { id: 'skill-2', name: 'Route planning', category: '' },
  ],
  projects: [],
  certifications: [],
  languages: [],
};

test('the Jobs list puts each job’s fit first, against the profile in use, where its posting is kept', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', job(3, 'Harbour Pilot'));
  await putRecord(page, 'fillfree', 'jobs', job(2, 'Deck Officer'));
  await putRecord(page, 'fillfree', 'jobs', job(1, 'Harbour Pilot Trainee'));
  await putRecord(page, 'fillfree', 'postings', posting(3, 'Tidal modelling', 'Route planning'));
  await putRecord(
    page,
    'fillfree',
    'postings',
    posting(2, 'Celestial navigation', 'Cargo stowage'),
  );
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');

  // With no profile in use, nothing to measure against.
  await page.reload();
  await expect(rows.first()).toContainText('Harbour Pilot');
  await expect(rows.first()).not.toContainText(/Fit/);

  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await page.reload();
  await expect(rows.first()).toHaveText(/^Fit (\d+) of 100.*Harbour Pilot/);
  await expect(rows.nth(1)).toHaveText(/^Fit (\d+) of 100.*Deck Officer/);
  await expect(rows.nth(2)).toHaveText(/^PS(New)?Harbour Pilot Trainee/);
  const fitOf = async (row: number) =>
    Number(/^Fit (\d+)/.exec((await rows.nth(row).textContent()) ?? '')?.[1]);
  // The posting asking for what the profile has fits it better than the one asking for neither.
  expect(await fitOf(0)).toBeGreaterThan(await fitOf(1));
});

test('a job’s detail shows its fit against the profile in use beside Apply: what fits, what it asks for that the profile doesn’t show, and its words the profile doesn’t use', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', job(1, 'Harbour Pilot'));
  await putRecord(page, 'fillfree', 'postings', {
    jobId: 'job-1',
    from: 'lever|practice-studio/1',
    stamp: '0'.repeat(64),
    reader: 2,
    parts: [
      { headings: [], lines: ['Bring ships in and out of a busy harbour, day and night.'] },
      {
        headings: ['What you bring'],
        lines: [
          'Tidal modelling and route planning',
          'ECDIS and bridge resource management',
          'A master’s degree in nautical science',
          'Fluent Norwegian',
          'At least 5 years at sea',
        ],
        items: [0, 1, 2, 3, 4],
      },
    ],
  });
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs/job-1`);
  await page.reload();

  const detail = page.getByRole('article', { name: 'Harbour Pilot' });
  await expect(detail.getByRole('link', { name: 'Apply: Harbour Pilot' })).toBeVisible();
  await expect(detail).toContainText(/Fit \d+ of 100/);
  const fits = detail.getByRole('heading', { name: 'What fits' });
  await expect(fits).toBeVisible();
  await expect(detail).toContainText('Your headline has its title.');
  await expect(detail).toContainText('Tidal modelling and route planning, which it asks for.');
  await expect(
    detail.getByRole('heading', { name: 'What it asks for that your profile doesn’t show' }),
  ).toBeVisible();
  await expect(detail).toContainText('A master’s degree.');
  await expect(detail).toContainText('Norwegian.');
  await expect(
    detail.getByRole('heading', { name: 'Words it uses that your profile doesn’t' }),
  ).toBeVisible();
  await expect(detail.getByRole('listitem').filter({ hasText: /^ECDIS$/ })).toBeVisible();
  await expect(detail).toContainText(
    'Worked out on this device, from your profile and the posting.',
  );
  // The fit comes before the posting, under the ways on.
  await expect(detail).toContainText(/What fits.*Worked out on this device.*Bring ships in/s);
});
