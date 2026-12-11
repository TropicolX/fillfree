import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { scriptedProvider } from '../ai/scripted-provider';
import { setLogSink, type LogLevel } from '../lib/logger';
import { Profile } from '../profiles/profile';
import type { ClosedAsked } from '../writing/picks';
import { runPicks } from './run-picks';

/* A queued run's picks, from a made-up deck officer's resume. */

const AT = 'https://job-boards.greenhouse.io/northwind/jobs/2';
const NOW = Date.UTC(2026, 11, 11);

const RESUME = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Deck work',
  contact: { fullName: 'Rowan Tidewell', email: 'rowan.t@example.com' },
  experience: [
    {
      id: 'x1',
      title: 'Deck Officer',
      company: 'Harbour Ferries',
      start: '2019-03',
      end: null,
      current: true,
    },
  ],
});

const OFFICE: ClosedAsked = {
  id: 'f1',
  question: 'Which office would you work from?',
  choices: ['Harbourside', 'Old Town'],
  many: false,
};
const GENDER: ClosedAsked = {
  id: 'f2',
  question: 'What is your gender?',
  choices: ['Woman', 'Man', 'Prefer not to say'],
  many: false,
};

let lines: { level: LogLevel; message: string; details: unknown[] }[] = [];
const restore = setLogSink((level, message, details) => lines.push({ level, message, details }));

afterEach(() => {
  lines = [];
});
afterAll(restore);

describe('a queued run’s picks', () => {
  it('asks their AI once for the page’s closed questions, from the resume in use and the job, and gives back its checked picks', async () => {
    const provider = scriptedProvider([
      { value: { picks: [{ question: 1, choices: ['Harbourside'] }] } },
    ]);
    const picks = runPicks({
      profile: () => Promise.resolve(RESUME),
      job: 'Harbour Pilot',
      run: async (task, signal) => (await task.run(provider, signal)).value,
      now: () => NOW,
    });

    expect(await picks([OFFICE], AT)).toEqual([{ id: 'f1', choices: ['Harbourside'] }]);
    const [request] = provider.requests;
    const sent = JSON.stringify(request?.messages);
    expect(sent).toContain('Deck Officer at Harbour Ferries, 2019-03 to now');
    expect(sent).toContain('The job: Harbour Pilot');
    expect(sent).toContain('It is 2026-12 now.');
  });

  it('asks nothing where every question is one only the person tells, and leaves them all to them', async () => {
    let asked = 0;
    const picks = runPicks({
      profile: () => Promise.resolve(RESUME),
      job: 'Harbour Pilot',
      run: () => {
        asked += 1;
        return Promise.resolve([]);
      },
    });

    expect(await picks([GENDER], AT)).toEqual([]);
    expect(asked).toBe(0);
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
      expect(await runPicks({ profile, job: 'Harbour Pilot', run })([OFFICE], AT)).toBeUndefined();
    }
    expect(asked).toBe(0);
  });

  it('gives nothing back where their AI fails, and logs why', async () => {
    const picks = runPicks({
      profile: () => Promise.resolve(RESUME),
      job: 'Harbour Pilot',
      run: () => Promise.reject(new Error('Provider returned error 503')),
    });

    expect(await picks([OFFICE], AT)).toBeUndefined();
    expect(lines).toMatchObject([
      {
        level: 'warn',
        message: 'Queue: their AI could not pick answers',
        details: [expect.objectContaining({ message: 'Provider returned error 503' })],
      },
    ]);
  });

  it('gives nothing back, and logs nothing, once the run is stopped', async () => {
    const stop = new AbortController();
    const picks = runPicks({
      profile: () => Promise.resolve(RESUME),
      job: 'Harbour Pilot',
      run: (_, signal) => {
        expect(signal).toBe(stop.signal);
        stop.abort();
        return Promise.reject(new Error('The request was let go.'));
      },
    });

    expect(await picks([OFFICE], AT, stop.signal)).toBeUndefined();
    expect(lines).toEqual([]);
  });
});
