import { describe, expect, it } from 'vitest';
import { scriptedProvider } from '../ai/scripted-provider';
import { Profile } from '../profiles/profile';
import { checkedJobs, jobsLikeTask } from './jobs-like-the-role';

/** A made-up person: three jobs, one with a summary and highlights, and contact details. */
const PROFILE = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  contact: {
    fullName: 'Linnea Haverkamp',
    email: 'linnea.h@example.com',
    location: { city: 'Bergen', country: 'Norway' },
  },
  summary: 'Ten years at sea.',
  experience: [
    {
      id: 'x1',
      title: 'Deck Officer',
      company: 'Harbour Ferries',
      start: '2019-03',
      end: null,
      current: true,
      summary: 'Officer of the watch on the night crossings.',
      highlights: ['Plotted every crossing on the radar', 'Trained four new deckhands'],
    },
    { id: 'x2', title: 'Deckhand', company: 'Coastal Crossings', start: '2016', end: '2019' },
    { id: 'x3', title: 'Barista', company: 'Quayside Coffee', start: '2014', end: '2016' },
  ],
});

const FROM = { profile: PROFILE, job: 'Harbour Pilot' };

describe('their AI names the jobs like the role applied for', () => {
  it('sends the job and the resume’s jobs, numbered with their words, as data, and no dates', async () => {
    const task = jobsLikeTask(FROM);
    if (task === undefined) throw new Error('No request.');
    const provider = scriptedProvider([{ value: { jobs: [] } }]);
    await task.run(provider);

    const [system, user] = provider.requests[0]?.messages ?? [];
    const sent = user?.content ?? '';
    expect(sent).toMatch(/<page_content source="the application">\nThe job: Harbour Pilot\n/);
    expect(sent).toContain('<page_content source="the person\'s resume">');
    expect(sent).toContain(
      '1. Deck Officer at Harbour Ferries\n' +
        '   Officer of the watch on the night crossings.\n' +
        '   - Plotted every crossing on the radar\n' +
        '   - Trained four new deckhands\n' +
        '2. Deckhand at Coastal Crossings\n' +
        '3. Barista at Quayside Coffee',
    );
    // Code counts the years, so no date is sent; nor who they are, nor the resume's summary.
    for (const not of ['2019', '2016', 'now', 'Linnea', 'linnea.h@', 'Ten years']) {
      expect(sent).not.toContain(not);
    }
    // Page text never in the instructions.
    expect(system?.content).not.toContain('Harbour');
  });

  it('cuts a job’s long words short', async () => {
    const long = Profile.parse({
      ...PROFILE,
      experience: [
        {
          id: 'x1',
          title: 'Deck Officer',
          company: 'Harbour Ferries',
          start: '2019',
          end: '2020',
          summary: 'a'.repeat(900),
          highlights: Array.from({ length: 12 }, (_, at) => `${String(at)}${'b'.repeat(400)}`),
        },
      ],
    });
    const task = jobsLikeTask({ ...FROM, profile: long });
    if (task === undefined) throw new Error('No request.');
    const provider = scriptedProvider([{ value: { jobs: [] } }]);
    await task.run(provider);

    const sent = provider.requests[0]?.messages[1]?.content ?? '';
    expect(sent).toContain(`   ${'a'.repeat(600)}\n`);
    expect(sent).not.toContain('a'.repeat(601));
    expect(sent).toContain(`   - 7${'b'.repeat(299)}\n`);
    expect(sent).not.toContain('8bbb');
  });

  it('names the company hiring, where it’s known', async () => {
    const task = jobsLikeTask({ ...FROM, company: 'Practice Studio' });
    if (task === undefined) throw new Error('No request.');
    const provider = scriptedProvider([{ value: { jobs: [] } }]);
    await task.run(provider);

    expect(provider.requests[0]?.messages[1]?.content).toMatch(
      /<page_content source="the application">\nThe job: Harbour Pilot at Practice Studio\n/,
    );
  });

  it('asks nothing where the resume has no jobs', () => {
    const none = Profile.parse({ ...PROFILE, experience: [] });
    expect(jobsLikeTask({ ...FROM, profile: none })).toBeUndefined();
  });

  it('takes the jobs named by their numbers, as the resume’s ids', async () => {
    const task = jobsLikeTask(FROM);
    if (task === undefined) throw new Error('No request.');
    const provider = scriptedProvider([{ value: { jobs: [2, 1] } }]);

    expect((await task.run(provider)).value).toEqual(['x2', 'x1']);
  });

  it('drops a number the resume hasn’t, one that isn’t whole, and one said twice', () => {
    const { experience } = PROFILE;
    expect(checkedJobs(experience, { jobs: [0, 4, -1, 1.5] })).toEqual([]);
    expect(checkedJobs(experience, { jobs: [1, 1, 3] })).toEqual(['x1', 'x3']);
  });
});
