import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { putSetting } from './onboarding-steps';
import { putRecord } from './storage';

/*
 * A job's closer read on the built dashboard, end to end: asked at the press of their AI, an
 * Anthropic key's stand-in, so nothing reaches a real one; shown as far as it held up against the
 * posting and the profile; and kept, so the next look asks nothing.
 */

test.use({ grantedSites: [API_SITES.anthropic] });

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
        'A Class 1 pilotage licence',
      ],
      items: [0, 1, 2],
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

/** Their AI's read, in the shape the request asks for: one fit made up, which isn't shown. */
const ANSWER = {
  read: 'Your route planning and tidal modelling fit the job. Your Rotterdam years count too.',
  fits: [
    { words: 'Your profile lists route planning.', passage: 'route planning with AIS charts' },
    { words: 'You crewed the Gothenburg ferries.', passage: 'Gothenburg ferry crossings' },
  ],
  needs: ['A Class 1 pilotage licence'],
};

test('a job’s closer read is asked at the press, shown as far as it held up, and kept', async ({
  page,
  extensionId,
}) => {
  await connectAnthropic(page, extensionId);
  const sent: string[] = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    sent.push(route.request().postData() ?? '');
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(ANSWER) }]) });
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(page, 'fillfree', 'postings', POSTING);
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs/job-1`);
  await page.reload();

  const detail = page.getByRole('article', { name: 'Harbour Pilot' });
  const closer = detail.getByRole('region', { name: 'A closer read' });
  await expect(closer).toContainText('Your Anthropic account pays for it.');
  // The stand-in's model has no price fillfree knows, so none is said.
  const ask = closer.getByRole('button', { name: 'Ask', exact: true });
  expect(sent).toHaveLength(0);
  await ask.click();

  const read = detail.getByRole('region', { name: 'Your AI’s read' });
  await expect(read).toContainText('Your route planning and tidal modelling fit the job.');
  await expect(read).not.toContainText('Rotterdam');
  await expect(read).toContainText('Your profile lists route planning.');
  await expect(read).toContainText('“route planning with AIS charts”');
  await expect(read).not.toContainText('Gothenburg');
  await expect(read).toContainText('A Class 1 pilotage licence');
  expect(sent).toHaveLength(1);
  // The posting and the profile, and none of the profile's contact details.
  expect(sent[0]).toContain('Confident route planning with AIS charts');
  expect(sent[0]).toContain('Tidal modelling');
  expect(sent[0]).not.toContain('Linnea Haverkamp');
  expect(sent[0]).not.toContain('linnea@example.com');

  // Kept: the next look shows it and asks nothing.
  await page.reload();
  await expect(detail.getByRole('region', { name: 'Your AI’s read' })).toContainText(
    'Your profile lists route planning.',
  );
  await expect(detail.getByRole('button', { name: 'Ask', exact: true })).toHaveCount(0);
  expect(sent).toHaveLength(1);
});
