import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { jobReads } from '../job-reads';
import { askedForIn, suggestFrom } from './asked-for';

/* What a question their AI sorts is read with, for a made-up employer's posting and person. */

const HERE = {
  address: 'https://job-boards.greenhouse.io/harbourferries/jobs/4100',
  title: 'Job Application for Harbour Pilot at Harbour Ferries',
};
const PERSON = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Default',
  basics: { firstName: 'Robin', lastName: 'Example', email: 'robin@example.com' },
  headline: 'Deck Officer',
  skills: [
    { id: 'k1', name: 'Radar plotting' },
    { id: 'k2', name: 'Icelandic' },
  ],
});

/** The reads, where the posting's board and the profile answer as a test says. */
const given = ({
  parts = () =>
    Promise.resolve([{ headings: ['The job'], lines: ['You bring ferries in by radar.'] }]),
  inUse = () => Promise.resolve<Profile | undefined>(PERSON),
}: Partial<{
  parts: () => Promise<{ headings: string[]; lines: string[] }[] | undefined>;
  inUse: () => Promise<Profile | undefined>;
}> = {}) =>
  askedForIn({
    ...jobReads({
      recordAt: () => Promise.resolve(undefined),
      jobAt: () => Promise.resolve(undefined),
      read: parts,
    }),
    inUse,
    now: () => new Date('2026-12-01T09:00:00Z'),
  });

describe('what a question is read with', () => {
  it('gives the job and its company, the posting’s words, and the resume, skills first', async () => {
    const asked = await given()(HERE);

    expect(asked).toMatchObject({
      job: 'Harbour Pilot',
      company: 'Harbour Ferries',
      posting: 'The job\nYou bring ferries in by radar.',
    });
    expect(asked.resume?.split('\n').slice(0, 2)).toEqual([
      'Skills: Radar plotting, Icelandic',
      'Deck Officer',
    ]);
  });

  it('never gives their name or how to reach them', async () => {
    const said = JSON.stringify(await given()(HERE));
    expect(said).not.toMatch(/robin|example\.com/i);
  });

  it('leaves out what can’t be read, and gives the rest', async () => {
    const failing = () => Promise.reject(new Error('Not now.'));

    expect(await given({ parts: failing, inUse: failing })(HERE)).toEqual({
      job: 'Harbour Pilot',
      company: 'Harbour Ferries',
      posting: undefined,
      resume: undefined,
    });
  });

  it('gives their resume alone where the application’s page isn’t known', async () => {
    const asked = await given()(undefined);
    expect([asked.job, asked.company, asked.posting]).toEqual([undefined, undefined, undefined]);
    expect(asked.resume).toContain('Radar plotting');
  });
});

it('suggests what to tap from all of it, and from nothing with no resume', async () => {
  const QUESTION = 'Tell us about a time you disagreed with a teammate.';
  const asked = await given()(HERE);
  expect(suggestFrom(QUESTION, 'Deck Officer at Kelp Ferries', asked)).toEqual({
    question: QUESTION,
    where: 'Deck Officer at Kelp Ferries',
    resume: asked.resume,
    job: { title: 'Harbour Pilot', company: 'Harbour Ferries', posting: asked.posting },
  });
  // What isn't known of the job is left out of the request.
  expect(suggestFrom(QUESTION, undefined, { resume: 'Deck Officer' })?.job).toEqual({
    title: '',
    company: '',
    posting: '',
  });
  const nobody = await given({ inUse: () => Promise.resolve(undefined) })(HERE);
  expect(suggestFrom(QUESTION, undefined, nobody)).toBeUndefined();
});
