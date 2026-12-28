import { describe, expect, it, vi } from 'vitest';
import type { BankEntry } from '../../bank/entry';
import { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { Profile } from '../../profiles/profile';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { SettingsRepository } from '../../storage/settings';
import {
  fitInUse,
  fitKeeper,
  FitScores,
  type BoardAsks,
  type FitOf,
  type PostingsOf,
  type Scored,
} from './fit-scores';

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

/** The board, with the fits worked out before, by whichever fit. */
const boardOf = (asks: BoardAsks, before = new Map<string, Scored>()) => ({
  asks,
  worked: () => before,
});
const onBoard = (id: string) => ({ ...job(id), onBoard: true }) as unknown as Job;

describe('the list’s fit scores', () => {
  it('says the first language each asks for that isn’t theirs', async () => {
    const lacks =
      (...languages: string[]): FitOf =>
      () => ({
        score: 40,
        fits: [],
        gaps: [
          ...languages.map((language) => ({ kind: 'language' as const, language })),
          { kind: 'degree', asked: 'bachelor' },
        ],
        words: [],
      });
    const asksFor = async (of: FitOf) => {
      const scores = new FitScores(of, (ids) =>
        Promise.resolve(ids.map((id) => posting(id, 'Route planning'))),
      );
      await scores.ask([job('a')]);
      return scores.readOf('a')?.asksFor;
    };

    expect(await asksFor(lacks('German', 'Danish'))).toBe('German');
    const scores = new FitScores(lacks(), (ids) =>
      Promise.resolve([posting(ids[0] ?? '', 'Fluent German'), posting(ids[1] ?? '', 'Go')]),
    );
    await scores.ask([job('a'), job('b')]);
    expect(['a', 'b', 'c'].map((id) => scores.readOf(id)?.languages)).toEqual([
      ['German'],
      undefined,
      undefined,
    ]);
    expect(await asksFor(lacks())).toBeUndefined();
  });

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
    expect([
      scores.readOf('a')?.score,
      scores.readOf('b')?.score,
      scores.readOf('c')?.score,
      scores.readOf('d')?.score,
    ]).toEqual([20, 10, undefined, undefined]);
    // The third has none, and the last wasn't asked for with them.
    expect(scores.readOf('c')).toEqual({});
    expect(scores.readOf('e')).toBeUndefined();
    expect(told).toBe(2);
  });

  it('keeps what fits of a job that fits well, and of no other', async () => {
    const fits = [{ kind: 'terms', terms: ['Tidal modelling'] }] as const;
    const lines = new Map([
      ['a', 70],
      ['b', 69],
    ]);
    let next = 0;
    const scores = new FitScores(
      () => {
        next += 1;
        return { score: lines.get(next === 1 ? 'a' : 'b') ?? 0, fits, gaps: [], words: [] };
      },
      (ids) => Promise.resolve(ids.map((id) => posting(id, 'Tidal modelling'))),
    );
    await scores.ask([job('a'), job('b')]);
    expect(scores.readOf('a')?.why).toEqual(fits);
    expect(scores.readOf('b')).toStrictEqual({ score: 69 });
  });

  it('takes what a job on the board asks from its file, and asks for no posting of it', async () => {
    const asked: string[][] = [];
    const term = { key: 'sonar', shown: 'Sonar', weight: 1, asked: true };
    const scores = new FitScores(
      fit,
      (ids) => {
        asked.push([...ids]);
        return Promise.resolve(ids.map((id) => posting(id, 'Tidal modelling', 'Sonar mapping')));
      },
      boardOf(({ id }) => (id === 'b1' ? { title: [], terms: [term], languages: [] } : undefined)),
    );
    await scores.ask([onBoard('b1'), job('a'), onBoard('b2')]);

    expect(asked).toEqual([['a']]);
    // The second's file doesn't say what it asks.
    expect(['b1', 'a', 'b2'].map((id) => scores.readOf(id)?.score)).toEqual([10, 20, undefined]);
    expect(scores.tally([onBoard('b1'), job('a'), onBoard('b2')])?.scored).toBe(2);
  });

  it('works out a job on the board once for every list, and one with a posting for each', async () => {
    const term = { key: 'sonar', shown: 'Sonar', weight: 1, asked: true };
    const why = [{ kind: 'terms', terms: ['Sonar'] }] as const;
    const measured = vi.fn<FitOf>(() => ({ score: 80, fits: why, gaps: [], words: [] }));
    const board = boardOf(({ id }) =>
      id === 'none' ? undefined : { title: [], terms: [term], languages: [] },
    );
    const jobs = [onBoard('b1'), onBoard('none'), job('a')];
    const listed = async () => {
      const scores = new FitScores(
        measured,
        (ids) => Promise.resolve(ids.map((id) => posting(id, 'Tidal modelling'))),
        board,
      );
      await scores.ask(jobs);
      return [scores.tally(jobs), scores.readOf('b1')?.why, scores.readOf('none')?.score];
    };
    const first = await listed();
    expect(first).toEqual([{ scored: 2, strong: 2 }, why, undefined]);
    expect(measured).toHaveBeenCalledTimes(2);
    expect(await listed()).toEqual(first);
    expect(measured).toHaveBeenCalledTimes(3);
  });

  it('works out a job again once it’s kept as more listings, by what the later one asks', async () => {
    const term = { key: 'sonar', shown: 'Sonar', weight: 1, asked: true };
    const before = new Map<string, Scored>();
    const board = boardOf(
      ({ listed }) =>
        listed.length > 1 ? { title: [], terms: [term, term], languages: [] } : undefined,
      before,
    );
    const answers: (() => void)[] = [];
    const scores = new FitScores(
      fit,
      (ids) =>
        new Promise((resolve) => {
          answers.push(() => {
            resolve(ids.map(() => undefined));
          });
        }),
      board,
    );
    const alone = job('a');
    const joined: Job = { ...alone, listed: [...alone.listed, 'ashby|harbour-ferries/7'] };
    const first = scores.ask([alone]);
    answers[0]?.();
    await first;
    expect(scores.readOf('a')?.score).toBeUndefined();

    // Asked for as it was and as it is, whichever is read last.
    const other = job('b');
    const both = [scores.ask([other]), scores.ask([joined, { ...other, listed: joined.listed }])];
    answers[2]?.();
    await both[1];
    answers[1]?.();
    await both[0];
    expect(['a', 'b'].map((id) => scores.readOf(id)?.score)).toEqual([20, 20]);
    expect(scores.tally([joined, other])).toEqual({ scored: 2, strong: 0 });
    await scores.ask([joined]);
    expect(answers).toHaveLength(3);
  });

  it('gives no score to a posting kept with no parts', async () => {
    const none: KeptPosting = { ...posting('a', 'Tidal modelling'), parts: [] };
    const scores = new FitScores(fit, () => Promise.resolve([none]));
    await scores.ask([job('a')]);
    expect(scores.readOf('a')?.score).toBeUndefined();
  });

  it('gives no scores where the postings can’t be read, and doesn’t ask for them again', async () => {
    let reads = 0;
    const scores = new FitScores(fit, () => {
      reads += 1;
      return Promise.reject(new Error('The database is closed.'));
    });

    await scores.ask([job('a')]);
    await scores.ask([job('a')]);

    expect(scores.readOf('a')?.score).toBeUndefined();
    expect(reads).toBe(1);
  });
});

describe('every job’s fit, for the page’s count', () => {
  /** A fit of 82 for a posting that asks for tidal modelling, and 54 for any other. */
  const tidal: FitOf = (asks) => ({
    score: JSON.stringify(asks).includes('tidal') ? 82 : 54,
    fits: [],
    gaps: [],
    words: [],
  });
  const many = (count: number) => Array.from({ length: count }, (_, at) => job(`j${String(at)}`));

  it('works out every job a hundred at a time, in their order, past those asked for already', async () => {
    const asked: string[][] = [];
    const scores = new FitScores(tidal, (ids) => {
      asked.push([...ids]);
      return Promise.resolve(ids.map((id) => posting(id, 'Tidal modelling')));
    });
    const jobs = many(250);
    // The rows on screen ask first.
    await scores.ask(jobs.slice(0, 5));
    await scores.askAll(jobs);

    expect(asked.map((ids) => ids.length)).toEqual([5, 95, 100, 50]);
    expect(asked[1]?.[0]).toBe('j5');
    expect(scores.tally(jobs)).toEqual({ scored: 250, strong: 250 });
  });

  it('tallies only once every job is in: how many have a score, and how many fit well', async () => {
    let open: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      open = done;
    });
    const kept = new Map([
      ['j0', posting('j0', 'Tidal modelling')],
      ['j1', posting('j1', 'Sonar mapping')],
    ]);
    const scores = new FitScores(tidal, async (ids) => {
      await gate;
      return ids.map((id) => kept.get(id));
    });
    const jobs = many(3);
    expect(scores.tally(jobs)).toBeUndefined();
    const all = scores.askAll(jobs);
    expect(scores.tally(jobs)).toBeUndefined();

    open();
    await all;
    expect(scores.tally(jobs)).toEqual({ scored: 2, strong: 1 });
  });

  it('counts a list once, however often it’s asked, until more fits are in', async () => {
    const scores = new FitScores(tidal, (ids) =>
      Promise.resolve(ids.map((id) => posting(id, 'Tidal modelling'))),
    );
    const jobs = many(3);
    await scores.askAll(jobs);
    const looked = vi.spyOn(scores, 'readOf');
    const first = scores.tally(jobs);
    expect(first).toEqual({ scored: 3, strong: 3 });
    expect(scores.tally(jobs)).toBe(first);
    expect(looked).toHaveBeenCalledTimes(3);

    // Another list is counted for itself, and one waiting on a job once that's in.
    const more = many(4);
    expect(scores.tally(jobs.slice(1))).toEqual({ scored: 2, strong: 2 });
    expect(scores.tally(more)).toBeUndefined();
    await scores.ask(more);
    expect(scores.tally(more)).toEqual({ scored: 4, strong: 4 });
  });

  it('lets the page draw as it goes, and says how far it is five times a second at most', async () => {
    const listed = many(2000).map(({ id }) => onBoard(id));
    let reads = 0;
    const scores = new FitScores(
      tidal,
      () => {
        reads += 1;
        return Promise.resolve([]);
      },
      boardOf(() => ({ title: [], terms: [], languages: [] })),
    );
    // Every look at the clock finds 13 ms gone: a hundred jobs take longer than a frame.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 13));
    let told = 0;
    scores.subscribe(() => {
      told += 1;
    });
    let drawn = 0;
    const drawing = setInterval(() => {
      drawn += 1;
    });
    await scores.askAll(listed);
    clearInterval(drawing);

    expect(scores.tally(listed)).toEqual({ scored: 2000, strong: 0 });
    expect(reads).toBe(0);
    expect(drawn).toBeGreaterThan(5);
    // Twenty hundreds in 520 ms: twice on the way, and once they're all in.
    expect(told).toBe(3);
  });

  it('stops once its signal is', async () => {
    const asked: number[] = [];
    const stop = new AbortController();
    const scores = new FitScores(tidal, (ids) => {
      asked.push(ids.length);
      stop.abort();
      return Promise.resolve(ids.map(() => undefined));
    });
    await scores.askAll(many(250), stop.signal);
    expect(asked).toEqual([100]);
  });

  it('leaves a job whose fit can’t be worked out without a score, and counts the rest', async () => {
    const scores = new FitScores(
      (asks) => {
        if (JSON.stringify(asks).includes('sonar')) throw new Error('No terms to weigh.');
        return tidal(asks);
      },
      (ids) => Promise.resolve(ids.map((id) => posting(id, id === 'j1' ? 'Sonar' : 'Tidal'))),
    );
    const jobs = many(3);
    await scores.askAll(jobs);
    expect(scores.tally(jobs)).toEqual({ scored: 2, strong: 2 });
  });
});

describe('the fit against the profile in use', () => {
  /** The stores with `inUse` as the profile in use, and what was asked of the bank. */
  const stores = (inUse: string | null, kept = 1) => {
    const asked: string[] = [];
    const now = { headline: 'Fleet planner', wants: 'Planning ferry routes', kept };
    const profile = () =>
      Profile.parse({
        id: 'p',
        createdAt: 0,
        updatedAt: 0,
        name: 'Pilotage roles',
        headline: now.headline,
        skills: [
          { id: 's1', name: 'Route planning' },
          { id: 's2', name: 'Tidal modelling' },
        ],
        languages: [{ id: 'l1', name: 'Norsk' }],
      });
    return {
      asked,
      now,
      settings: {
        get: () => Promise.resolve(inUse),
      } as unknown as Pick<SettingsRepository, 'get'>,
      profiles: {
        get: (id: string) => Promise.resolve(id === 'p' ? profile() : undefined),
        count: () => Promise.resolve(now.kept),
      } as unknown as Pick<ProfilesRepository, 'get' | 'count'>,
      bank: {
        nextRoleFor: (id: string) => {
          asked.push(id);
          return Promise.resolve({ words: now.wants } as BankEntry);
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
    expect(fit?.speaks).toEqual(['Norwegian']);
    const asks = { title: ['fleet', 'planner'], terms: [], languages: [] };
    expect(fit?.of(asks)?.score).toEqual(expect.any(Number));
    expect(inUse.asked).toEqual(['p']);
  });

  it('names the profile only where more than one is kept', async () => {
    expect((await fitInUse(stores('p'), new Date('2026-12-11')))?.named).toBeUndefined();
    expect((await fitInUse(stores('p', 2), new Date('2026-12-11')))?.named).toBe('Pilotage roles');
  });

  it('gives the same fit again until the profile, what they want next or the day is another', async () => {
    const inUse = stores('p');
    const fitNow = fitKeeper(inUse);
    const at = (day: string) => fitNow(new Date(`${day}T09:00:00`)).then((fit) => fit?.of);
    const first = await at('2026-12-11');
    expect(first).toBeDefined();
    inUse.now.kept = 2;
    expect(await at('2026-12-11')).toBe(first);

    const others = [first];
    const next = async (day: string) => {
      const of = await at(day);
      expect(others).not.toContain(of);
      others.push(of);
    };
    await next('2026-12-12');
    inUse.now.headline = 'Tide modeller';
    await next('2026-12-12');
    inUse.now.wants = '';
    await next('2026-12-12');
  });
});
