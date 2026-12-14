import { describe, expect, it } from 'vitest';
import { withEveryJob } from './every-job';
import { Profile } from './profile';

/* The jobs code counts from: every profile's, each once, for a made-up person with two resumes. */

const job = (id: string, title: string, company: string, start: string, end: string | null) => ({
  id,
  title,
  company,
  start,
  end,
  current: end === null,
});

const ferries = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Ferries',
  experience: [job('j1', 'Deck officer', 'Harbour Ferries', '2022-01', null)],
});
const software = Profile.parse({
  id: 'p2',
  createdAt: 1,
  updatedAt: 1,
  name: 'Software',
  experience: [
    job('j2', 'Python developer', 'Northwind Freight', '2018-01', '2021-01'),
    job('j3', 'deck  Officer', 'Harbour ferries', '2022-01', null),
  ],
});

describe('every job they hold', () => {
  it('is the profile in use’s, then each other profile’s it doesn’t hold, each once', () => {
    const every = withEveryJob(ferries, [ferries, software]);

    expect(every?.experience.map(({ id }) => id)).toEqual(['j1', 'j2']);
    expect(every).toMatchObject({ id: 'p1', name: 'Ferries' });
  });

  it('counts a job a copied profile keeps by its id as the profile in use has it, whatever either changed', () => {
    // Copied with its jobs' ids; then the start put right on the one in use, or the title changed
    // on the copy.
    const copy = Profile.parse({ ...ferries, id: 'p3', name: 'Ferries (copy)' });
    const corrected = Profile.parse({
      ...ferries,
      experience: [job('j1', 'Deck officer', 'Harbour Ferries', '2023-06', null)],
    });
    const renamed = Profile.parse({
      ...copy,
      experience: [job('j1', 'Second officer', 'Harbour Ferries', '2022-01', null)],
    });

    expect(withEveryJob(corrected, [corrected, copy])).toBe(corrected);
    expect(withEveryJob(ferries, [ferries, renamed])).toBe(ferries);
  });

  it('is the profile in use itself where it holds every job', () => {
    expect(withEveryJob(software, [ferries, software])).toBe(software);
    expect(withEveryJob(ferries)).toBe(ferries);
  });

  it('goes by the profile in use as given, not its kept copy', () => {
    const edited = { ...ferries, experience: [] };

    expect(withEveryJob(edited, [ferries])).toBe(edited);
  });

  it('is nothing without a profile in use', () => {
    expect(withEveryJob(undefined, [ferries, software])).toBeUndefined();
  });
});
