import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { scriptedProvider } from '../ai/scripted-provider';
import { setLogSink, type LogLevel } from '../lib/logger';
import { Profile } from '../profiles/profile';
import { runJobsLike } from './run-jobs-like';

/* A run's jobs like the role, from a made-up deck officer's resume. */

const RESUME = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Deck work',
  experience: [
    {
      id: 'x1',
      title: 'Deck Officer',
      company: 'Harbour Ferries',
      start: '2019-03',
      end: null,
      current: true,
    },
    { id: 'x2', title: 'Barista', company: 'Quayside Coffee', start: '2016', end: '2019' },
  ],
});

const AT = 'https://job-boards.greenhouse.io/northwind/jobs/2';

/** The company hiring, by the page asking. */
const NORTHWIND = (address: string) =>
  Promise.resolve(address === AT ? 'Northwind Freight' : undefined);

let lines: { level: LogLevel; message: string; details: unknown[] }[] = [];
const restore = setLogSink((level, message, details) => lines.push({ level, message, details }));

afterEach(() => {
  lines = [];
});
afterAll(restore);

describe('a run’s jobs like the role', () => {
  it('asks their AI from the resume in use, the job and the company, and gives back the jobs’ ids', async () => {
    const provider = scriptedProvider([{ value: { jobs: [1] } }]);
    const jobsLike = runJobsLike({
      profile: () => Promise.resolve(RESUME),
      job: 'Harbour Pilot',
      company: NORTHWIND,
      run: async (task, signal) => (await task.run(provider, signal)).value,
    });

    expect(await jobsLike(AT)).toEqual(['x1']);
    const sent = JSON.stringify(provider.requests[0]?.messages);
    expect(sent).toContain('1. Deck Officer at Harbour Ferries');
    expect(sent).toContain('The job: Harbour Pilot at Northwind Freight');
  });

  it('names no company where it isn’t known, or can’t be read', async () => {
    for (const company of [
      () => Promise.resolve(undefined),
      () => Promise.reject(new Error('The database is closed.')),
    ]) {
      const provider = scriptedProvider([{ value: { jobs: [] } }]);
      const jobsLike = runJobsLike({
        profile: () => Promise.resolve(RESUME),
        job: 'Harbour Pilot',
        company,
        run: async (task, signal) => (await task.run(provider, signal)).value,
      });

      expect(await jobsLike(AT)).toEqual([]);
      expect(JSON.stringify(provider.requests[0]?.messages)).toContain('The job: Harbour Pilot\\n');
    }
  });

  it('gives nothing back with no resume in use, or a profile that can’t be read, asking nothing', async () => {
    let asked = 0;
    const run = () => {
      asked += 1;
      return Promise.resolve([]);
    };

    for (const profile of [
      () => Promise.resolve(undefined),
      () => Promise.reject(new Error('The database is closed.')),
    ]) {
      expect(
        await runJobsLike({ profile, job: 'Harbour Pilot', company: NORTHWIND, run })(AT),
      ).toBeUndefined();
    }
    expect(asked).toBe(0);
  });

  it('names no job, asking nothing, where the resume has none', async () => {
    let asked = 0;
    const jobsLike = runJobsLike({
      profile: () => Promise.resolve(Profile.parse({ ...RESUME, experience: [] })),
      job: 'Harbour Pilot',
      company: NORTHWIND,
      run: () => {
        asked += 1;
        return Promise.resolve([]);
      },
    });

    expect(await jobsLike(AT)).toEqual([]);
    expect(asked).toBe(0);
  });

  it('gives nothing back where their AI fails, and logs why', async () => {
    const jobsLike = runJobsLike({
      profile: () => Promise.resolve(RESUME),
      job: 'Harbour Pilot',
      company: NORTHWIND,
      run: () => Promise.reject(new Error('Provider returned error 503')),
    });

    expect(await jobsLike(AT)).toBeUndefined();
    expect(lines).toMatchObject([
      {
        level: 'warn',
        message: 'Agent: their AI could not name the jobs like the role',
        details: [expect.objectContaining({ message: 'Provider returned error 503' })],
      },
    ]);
  });

  it('gives nothing back, and logs nothing, once the run is stopped', async () => {
    const stop = new AbortController();
    const jobsLike = runJobsLike({
      profile: () => Promise.resolve(RESUME),
      job: 'Harbour Pilot',
      company: NORTHWIND,
      run: (_, signal) => {
        expect(signal).toBe(stop.signal);
        stop.abort();
        return Promise.reject(new Error('The request was let go.'));
      },
    });

    expect(await jobsLike(AT, stop.signal)).toBeUndefined();
    expect(lines).toEqual([]);
  });
});
