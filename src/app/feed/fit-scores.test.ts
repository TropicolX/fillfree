import { describe, expect, it } from 'vitest';
import type { BankEntry } from '../../bank/entry';
import { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { Profile } from '../../profiles/profile';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { SettingsRepository } from '../../storage/settings';
import { FitScores, fitInUse, type FitOf, type PostingsOf } from './fit-scores';

/* The list's fit scores, over stand-in postings and a stand-in fit. */

const job = (id: string): Job =>
  Job.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    source: 'lever',
    sourceId: `harbour-ferries/${id}`,
    title: 'Fleet Planner',
    company: 'Harbour Ferries',
    place: 'Ystad, Sweden',
    listing: `https://jobs.lever.co/harbour-ferries/${id}`,
    application: { state: 'unknown' },
    alsoOn: [],
  });

const posting = (jobId: string, ...lines: string[]): KeptPosting => ({
  jobId,
  from: `lever|harbour-ferries/${jobId}`,
  stamp: '0'.repeat(64),
  parts: [{ headings: ['Requirements'], lines }],
});

/** A fit that scores a posting by how many of its terms it asks for, ten points each. */
const fit: FitOf = (asks) => ({
  score: 10 * asks.terms.filter(({ asked }) => asked).length,
  fits: [],
  gaps: [],
  words: [],
});

describe('the list’s fit scores', () => {
  it('works out each job’s fit from its posting once, reading the postings it needs in one go', async () => {
    const asked: string[][] = [];
    const kept = new Map([
      ['a', posting('a', 'Tidal modelling', 'Sonar mapping')],
      ['b', posting('b', 'Route planning')],
    ]);
    const postingsOf: PostingsOf = (ids) => {
      asked.push([...ids]);
      return Promise.resolve(ids.map((id) => kept.get(id)));
    };
    const scores = new FitScores(fit, postingsOf);
    let told = 0;
    scores.subscribe(() => {
      told += 1;
    });

    await scores.ask([job('a'), job('b'), job('c')]);
    await scores.ask([job('b'), job('c'), job('d')]);
    await scores.ask([job('a')]);

    expect(asked).toEqual([['a', 'b', 'c'], ['d']]);
    expect([scores.of('a'), scores.of('b'), scores.of('c'), scores.of('d')]).toEqual([
      20,
      10,
      undefined,
      undefined,
    ]);
    expect([told, scores.version()]).toEqual([2, 2]);
  });

  it('gives no score to a posting kept with no parts', async () => {
    const none: KeptPosting = { ...posting('a', 'Tidal modelling'), parts: [] };
    const scores = new FitScores(fit, () => Promise.resolve([none]));
    await scores.ask([job('a')]);
    expect(scores.of('a')).toBeUndefined();
  });

  it('gives no scores where the postings can’t be read, and doesn’t ask for them again', async () => {
    let reads = 0;
    const scores = new FitScores(fit, () => {
      reads += 1;
      return Promise.reject(new Error('The database is closed.'));
    });

    await scores.ask([job('a')]);
    await scores.ask([job('a')]);

    expect(scores.of('a')).toBeUndefined();
    expect(reads).toBe(1);
  });
});

describe('the fit against the profile in use', () => {
  /** The stores with `inUse` as the profile in use, and what was asked of the bank. */
  const stores = (inUse: string | null, kept = 1) => {
    const asked: string[] = [];
    const profile = Profile.parse({
      id: 'p',
      createdAt: 0,
      updatedAt: 0,
      name: 'Pilotage roles',
      headline: 'Fleet planner',
      skills: [
        { id: 's1', name: 'Route planning' },
        { id: 's2', name: 'Tidal modelling' },
      ],
    });
    return {
      asked,
      settings: {
        get: () => Promise.resolve(inUse),
      } as unknown as Pick<SettingsRepository, 'get'>,
      profiles: {
        get: (id: string) => Promise.resolve(id === 'p' ? profile : undefined),
        count: () => Promise.resolve(kept),
      } as unknown as Pick<ProfilesRepository, 'get' | 'count'>,
      bank: {
        nextRoleFor: (id: string) => {
          asked.push(id);
          return Promise.resolve({ words: 'Planning ferry routes' } as BankEntry);
        },
      },
    };
  };

  it('is none where there’s no profile in use', async () => {
    const none = stores(null);
    expect(await fitInUse(none, new Date('2026-12-11'))).toBeUndefined();
    expect(none.asked).toEqual([]);
  });

  it('measures against the profile in use and what they want next', async () => {
    const inUse = stores('p');
    const fit = await fitInUse(inUse, new Date('2026-12-11'));
    const asks = { title: ['fleet', 'planner'], terms: [], languages: [] };
    expect(fit?.of(asks)?.score).toEqual(expect.any(Number));
    expect(inUse.asked).toEqual(['p']);
  });

  it('names the profile only where more than one is kept', async () => {
    expect((await fitInUse(stores('p'), new Date('2026-12-11')))?.named).toBeUndefined();
    expect((await fitInUse(stores('p', 2), new Date('2026-12-11')))?.named).toBe('Pilotage roles');
  });
});
