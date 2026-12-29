import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import type { AllOf } from '../../job-board/job-list';
import { LIST_AS_LEFT, type Opening } from '../../job-board/list-as-left';
import { Job } from '../../jobs/job';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { listAsLeft } from './as-left';
import type { AskedJobs } from './asked-jobs';
import type { FitInUse } from './fit-scores';

/* The Jobs page's list, kept as it's left and there as the page opens again. */

let db: AppDb;
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

const fitFor = (headline: string, wants?: string, now = new Date()): FitInUse => ({
  of: () => undefined,
  against: {
    profile: Profile.parse({
      ...{ id: 'one', createdAt: 0, updatedAt: 0, name: 'Pilotage', headline },
    }),
    ...(wants !== undefined && { wants }),
    now,
  },
});
const FIT = fitFor('Harbour Pilot');

const job = Job.parse({
  ...{ id: 'pilot', createdAt: 1, updatedAt: 0, source: 'lever', sourceId: 'harbour/1' },
  ...{ title: 'Harbour Pilot', company: 'Harbour Ferries', place: 'Ystad' },
  listing: 'https://example.com/pilot',
});
const ALL: AllOf = {
  ...{ count: 3, everywhere: 9, tally: { scored: 3, strong: 1 }, hasKept: true, boards: 1 },
  ...{ sources: [], currencies: [], languages: [] },
};
const LOOK = { feed: 1, files: 2, startupJobs: 0 };
const WHY = [{ kind: 'terms', terms: ['Tidal charts'] }] as const;
const OPENING: Opening = {
  known: {
    ...{ places: ['SE', 'NO'], theirs: ['SE'], here: 32, newest: 5, look: LOOK },
    at: { files: 7, startupJobs: 0 },
  },
  all: ALL,
  page: {
    ...{ at: { page: 1, pages: 1, from: 0, to: 1 }, rows: [{ job, score: 82, isNew: true }] },
    ...{ found: 3, fresh: 1, elsewhere: 6, best: 'pilot', why: WHY },
  },
  order: 'fit',
};
const ASKED = { search: {}, order: 'fit', page: 1, size: 25, sent: new Set<string>() } as const;
const NEVER = new Promise<AskedJobs>(() => undefined);

const leftIn = (
  places: readonly string[] = ['NO', 'SE'],
  version = '1.2.0',
  theirs: readonly string[] | undefined = ['SE'],
) =>
  listAsLeft({
    ...{ db, places: () => Promise.resolve(places), theirs: () => Promise.resolve(theirs) },
    version,
  });

describe('the list as it was left', () => {
  it('is there the next time, with nothing in it new', async () => {
    await leftIn().keep(FIT, OPENING);
    const jobs = await leftIn().read(FIT, NEVER);
    expect(await jobs?.all()).toEqual(ALL);
    expect(await jobs?.page(ASKED)).toEqual({
      ...{ at: OPENING.page.at, rows: [{ job, score: 82, isNew: false }] },
      ...{ found: 3, fresh: 0, elsewhere: 6, best: 'pilot', why: WHY },
    });
    expect(jobs?.read).toMatchObject({ ...OPENING.known, isAsLeft: true, coming: [], lacks: [] });
    // "Posted" counts back from now, whenever it was left.
    expect(Date.now() - (jobs?.read.readAt ?? 0)).toBeLessThan(5_000);
  });

  it('has only what the page draws, whatever comes with it', async () => {
    const more = { jobs: { ask: () => undefined }, asOf: 2 };
    const known = { ...OPENING.known, coming: ['NO'], ask: () => undefined };
    await leftIn().keep(FIT, { ...OPENING, known, page: { ...OPENING.page, ...more } });
    const kept = await db.board.get(LIST_AS_LEFT);
    expect(Object.keys(kept ?? {}).sort()).toEqual(['all', 'known', 'name', 'of', 'order', 'page']);
    expect(kept).toMatchObject({ known: OPENING.known });
    expect(kept).not.toHaveProperty('known.coming');
    expect(kept).not.toHaveProperty('page.asOf');
  });

  it('is still for the same person on another day, and not for anything else', async () => {
    expect(await leftIn().read(FIT, NEVER)).toBeUndefined();
    await leftIn().keep(FIT, OPENING);
    const later = fitFor('Harbour Pilot', undefined, new Date(Date.now() + 2 * 24 * 3600 * 1000));
    expect(await leftIn().read(later, NEVER)).toBeDefined();
    const others = [
      leftIn().read(fitFor('Boatman'), NEVER),
      leftIn().read(fitFor('Harbour Pilot', 'Night shifts'), NEVER),
      leftIn().read(undefined, NEVER),
      leftIn(['SE']).read(FIT, NEVER),
      leftIn(undefined, '1.3.0').read(FIT, NEVER),
      // Its rows would say they need a visa where they don't.
      leftIn(undefined, undefined, ['SE', 'NO']).read(FIT, NEVER),
    ];
    expect(await Promise.all(others)).toEqual(others.map(() => undefined));
  });

  it('is for the countries they can work in, in any order, or none where that can’t be read', async () => {
    const known = { ...OPENING.known, theirs: ['SE', 'NO'] };
    await leftIn().keep(FIT, { ...OPENING, known });
    expect(await leftIn(undefined, undefined, ['NO', 'SE']).read(FIT, NEVER)).toBeDefined();
    const unread = listAsLeft({
      ...{ db, version: '1.2.0' },
      places: () => Promise.resolve(['NO', 'SE']),
      theirs: () => Promise.resolve(undefined),
    });
    expect(await unread.read(FIT, NEVER)).toBeUndefined();
    await leftIn().keep(FIT, { ...OPENING, known: { ...known, theirs: [] } });
    expect(await unread.read(FIT, NEVER)).toBeDefined();
  });

  it('is there with no profile, the newest first', async () => {
    const { best: _, why: __, ...page } = OPENING.page;
    await leftIn().keep(undefined, { ...OPENING, page, order: 'newest' });
    const jobs = await leftIn().read(undefined, NEVER);
    const answer = await jobs?.page({ ...ASKED, order: 'newest' });
    expect(answer?.found).toBe(3);
    expect(answer).not.toHaveProperty('best');
  });

  it('has the best of them only until they’ve applied to it', async () => {
    await leftIn().keep(FIT, OPENING);
    const jobs = await leftIn().read(FIT, NEVER);
    const answer = await jobs?.page({ ...ASKED, sent: new Set(['pilot']) });
    expect(answer?.rows).toHaveLength(1);
    expect(answer).not.toHaveProperty('best');
    expect(answer).not.toHaveProperty('why');
  });

  it('has the jobs there are now answer everything else', async () => {
    await leftIn().keep(FIT, OPENING);
    const asked: unknown[][] = [];
    const answers =
      (what: string) =>
      (...args: unknown[]) => {
        asked.push([what, ...args]);
        return Promise.resolve(what);
      };
    const now = {
      ...{ page: answers('page'), jobAt: answers('jobAt'), become: answers('become') },
      ...{ freshFor: answers('freshFor'), atCompanyOf: answers('atCompanyOf') },
      newBeside: answers('newBeside'),
    } as unknown as AskedJobs;
    const jobs = await leftIn().read(FIT, Promise.resolve(now));
    const others = [
      { ...ASKED, search: { role: 'pilot' } },
      { ...ASKED, page: 2 },
      { ...ASKED, order: 'newest' },
    ] as const;
    // Another page isn't, as it would be taken for the list as it was left.
    const pages = others.map((other) => jobs?.page(other));
    const rest = new Promise((done) => setTimeout(done, 20, 'none yet'));
    expect(await Promise.race([...pages, rest])).toBe('none yet');
    expect(await jobs?.jobAt('pilot')).toEqual({ job, score: 82, isNew: false });
    expect(await jobs?.jobAt('diver')).toBe('jobAt');
    await jobs?.become('diver', job);
    expect(await jobs?.freshFor([{ role: 'pilot' }])).toBe('freshFor');
    expect(await jobs?.atCompanyOf(job, 3)).toBe('atCompanyOf');
    expect(await jobs?.newBeside()).toBe('newBeside');
    expect(asked).toEqual([
      ...[
        ['jobAt', 'diver'],
        ['become', 'diver', job],
        ['freshFor', [{ role: 'pilot' }]],
      ],
      ...[['atCompanyOf', job, 3], ['newBeside']],
    ]);
  });

  it('is done without where it can’t be read or kept, and that’s logged', async () => {
    const logged: [LogLevel, string][] = [];
    onTestFinished(setLogSink((level, message) => logged.push([level, message])));
    const unread = listAsLeft({
      ...{ db, version: '1.2.0', theirs: () => Promise.resolve([]) },
      places: () => Promise.reject(new Error('No settings')),
    });
    expect(await unread.read(FIT, NEVER)).toBeUndefined();
    // One closed while it's still opening can open after that.
    await db.open();
    db.close({ disableAutoOpen: true });
    await leftIn().keep(FIT, OPENING);
    expect(logged).toEqual([
      ['warn', 'Jobs: the list as it was left couldn’t be read'],
      ['warn', 'Jobs: the list couldn’t be kept as it was left'],
    ]);
  });
});
