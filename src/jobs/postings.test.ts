import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import type { Markup } from '../boards/description';
import { AppDb } from '../storage/db';
import { POSTING_READER } from '../boards/description';
import { LONGEST_POSTING, postingKeeper } from './postings';

const dbs: AppDb[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

/** A keeper on a fresh database, with a stand-in read of each piece as one line, counted. */
function keeper() {
  const db = new AppDb(crypto.randomUUID());
  dbs.push(db);
  const reads: Markup[][] = [];
  const keep = postingKeeper(db, (pieces) => {
    reads.push([...pieces]);
    return Promise.resolve(
      pieces
        .filter(({ markup }) => markup !== '')
        .map(({ markup, under = [] }) => ({ headings: under, lines: [markup] })),
    );
  });
  return { db, reads, keep };
}

const LEVER = { source: 'lever', sourceId: 'harbour-ferries/7c1' };
const REMOTE = { source: 'remote-ok', sourceId: '90412' };
const HN = { source: 'hacker-news', sourceId: '4410' };
/** A job kept from Lever's listing, as the jobs table keeps it. */
const JOB = { id: 'job-1', ...LEVER };
const markup = (...lines: string[]): Markup[] => lines.map((line) => ({ markup: line }));

describe("a job's posting", () => {
  it('keeps its parts, and reads the same markup only once', async () => {
    const { db, reads, keep } = keeper();
    await keep(JOB, LEVER, [{ markup: 'Tidal modelling', under: ['Requirements'] }]);
    await keep(JOB, LEVER, [{ markup: 'Tidal modelling', under: ['Requirements'] }]);
    expect(reads).toHaveLength(1);
    expect(await db.postings.get('job-1')).toMatchObject({
      jobId: 'job-1',
      from: 'lever|harbour-ferries/7c1',
      parts: [{ headings: ['Requirements'], lines: ['Tidal modelling'] }],
    });
  });

  it('fetches a posting its source gives only when asked once a revision, and again where none came', async () => {
    const { db, reads, keep } = keeper();
    const GREENHOUSE = { source: 'greenhouse', sourceId: 'harbour-ferries/4417702' };
    const job = { id: 'job-2', ...GREENHOUSE };
    const fetches: string[] = [];
    const toFetch = (revision: string, answer?: string) => ({
      revision,
      fetch: () => {
        fetches.push(revision);
        return Promise.resolve(answer === undefined ? undefined : markup(answer));
      },
    });

    // The board didn't answer: nothing kept, and it's asked again.
    await keep(job, GREENHOUSE, toFetch('monday'));
    await keep(job, GREENHOUSE, toFetch('monday', 'Tidal modelling'));
    await keep(job, GREENHOUSE, toFetch('monday', 'Tidal modelling'));
    expect(await db.postings.get('job-2')).toMatchObject({
      revision: 'monday',
      parts: [{ headings: [], lines: ['Tidal modelling'] }],
    });
    await keep(job, GREENHOUSE, toFetch('tuesday', 'Sonar mapping'));
    expect(fetches).toEqual(['monday', 'monday', 'tuesday']);
    expect(reads).toHaveLength(2);
    expect((await db.postings.get('job-2'))?.parts).toEqual([
      { headings: [], lines: ['Sonar mapping'] },
    ]);
  });

  it('fetches a posting with no revision at every refresh, and reads it only when it changes', async () => {
    const { reads, keep } = keeper();
    const GREENHOUSE = { source: 'greenhouse', sourceId: 'harbour-ferries/4417702' };
    const job = { id: 'job-2', ...GREENHOUSE };
    let fetches = 0;
    const toFetch = (answer: string) => ({
      fetch: () => {
        fetches += 1;
        return Promise.resolve(markup(answer));
      },
    });
    await keep(job, GREENHOUSE, toFetch('Tidal modelling'));
    await keep(job, GREENHOUSE, toFetch('Tidal modelling'));
    await keep(job, GREENHOUSE, toFetch('Sonar mapping'));
    expect(fetches).toBe(3);
    expect(reads).toHaveLength(2);
  });

  it('keeps a posting it can’t keep as none, so it isn’t fetched or read again until it changes', async () => {
    const { db, reads, keep } = keeper();
    const GREENHOUSE = { source: 'greenhouse', sourceId: 'harbour-ferries/4417702' };
    const job = { id: 'job-2', ...GREENHOUSE };
    let fetches = 0;
    const empty = (revision: string) => ({
      revision,
      fetch: () => {
        fetches += 1;
        return Promise.resolve(markup(''));
      },
    });
    await keep(job, GREENHOUSE, empty('monday'));
    await keep(job, GREENHOUSE, empty('monday'));
    expect(fetches).toBe(1);
    expect(await db.postings.get('job-2')).toMatchObject({ revision: 'monday', parts: [] });
    await keep(job, GREENHOUSE, empty('tuesday'));
    expect(fetches).toBe(2);
    await keep(JOB, LEVER, markup('x'.repeat(LONGEST_POSTING)));
    await keep(JOB, LEVER, markup('x'.repeat(LONGEST_POSTING)));
    expect(reads).toHaveLength(3);
    // None doesn't stand in the way of another source's posting.
    await keep(JOB, REMOTE, markup('From Remote OK'));
    expect((await db.postings.get('job-1'))?.from).toBe('remote-ok|90412');
  });

  it('reads a posting again, and fetches it again, where an older reader read it', async () => {
    const { db, reads, keep } = keeper();
    const GREENHOUSE = { source: 'greenhouse', sourceId: 'harbour-ferries/4417702' };
    const job = { id: 'job-2', ...GREENHOUSE };
    let fetches = 0;
    const toFetch = {
      revision: 'monday',
      fetch: () => {
        fetches += 1;
        return Promise.resolve(markup('Sonar mapping'));
      },
    };
    await keep(JOB, LEVER, markup('Tidal modelling'));
    await keep(job, GREENHOUSE, toFetch);
    // As a reader before this one kept them, with nothing to say which it was.
    for (const id of ['job-1', 'job-2']) {
      await db.postings.update(id, (kept) => {
        delete kept.reader;
      });
    }
    await keep(JOB, LEVER, markup('Tidal modelling'));
    await keep(job, GREENHOUSE, toFetch);
    await keep(JOB, LEVER, markup('Tidal modelling'));
    await keep(job, GREENHOUSE, toFetch);
    expect(reads).toHaveLength(4);
    expect(fetches).toBe(2);
    expect((await db.postings.get('job-1'))?.reader).toBe(POSTING_READER);
  });

  it('reads it again when its markup changes', async () => {
    const { db, reads, keep } = keeper();
    await keep(JOB, LEVER, markup('Tidal modelling'));
    await keep(JOB, LEVER, markup('Sonar mapping'));
    expect(reads).toHaveLength(2);
    expect((await db.postings.get('job-1'))?.parts).toEqual([
      { headings: [], lines: ['Sonar mapping'] },
    ]);
  });

  it('keeps the job’s own listing’s posting over another source’s', async () => {
    const { db, keep } = keeper();
    // Another source's, where the job has none yet.
    await keep(JOB, REMOTE, markup('From Remote OK'));
    expect((await db.postings.get('job-1'))?.from).toBe('remote-ok|90412');
    // A third source's doesn't replace it.
    await keep(JOB, HN, markup('From Hacker News'));
    expect((await db.postings.get('job-1'))?.from).toBe('remote-ok|90412');
    // The job's own does, and then nothing else does.
    await keep(JOB, LEVER, markup('From Lever'));
    await keep(JOB, REMOTE, markup('From Remote OK, changed'));
    expect((await db.postings.get('job-1'))?.parts).toEqual([
      { headings: [], lines: ['From Lever'] },
    ]);
  });

  it('keeps the job’s own listing’s posting when another source’s read ends after it', async () => {
    const db = new AppDb(crypto.randomUUID());
    dbs.push(db);
    // Each read waits until it's let go, so two keeps can be under way at once. It's let go by the
    // markup it was given: which keep gets to its read first isn't fixed, as each first hashes its
    // markup, and Node does that off the main thread.
    const waiting = new Map<string, () => void>();
    const keep = postingKeeper(
      db,
      (pieces) =>
        new Promise((done) => {
          waiting.set(pieces.map(({ markup: line }) => line).join('\n'), () => {
            done(pieces.map(({ markup: line }) => ({ headings: [], lines: [line] })));
          });
        }),
    );
    const fromRemote = keep(JOB, REMOTE, markup('From Remote OK'));
    const fromLever = keep(JOB, LEVER, markup('From Lever'));
    await expect.poll(() => waiting.size).toBe(2);
    // The job's own listing's read ends first, then the other source's.
    waiting.get('From Lever')?.();
    await fromLever;
    waiting.get('From Remote OK')?.();
    await fromRemote;
    expect((await db.postings.get('job-1'))?.from).toBe('lever|harbour-ferries/7c1');
  });

  it('keeps none with no lines or past the longest, in place of what its listing gave before', async () => {
    const { db, keep } = keeper();
    await keep(JOB, LEVER, markup(''));
    expect((await db.postings.get('job-1'))?.parts).toEqual([]);
    await keep(JOB, LEVER, markup('Tidal modelling'));
    await keep(JOB, LEVER, markup('x'.repeat(LONGEST_POSTING)));
    expect(await db.postings.get('job-1')).toMatchObject({
      from: 'lever|harbour-ferries/7c1',
      parts: [],
    });
    // Another source's stays where the job's own listing gives none.
    await keep(JOB, REMOTE, markup('From Remote OK'));
    await keep(JOB, LEVER, markup(''));
    expect((await db.postings.get('job-1'))?.from).toBe('remote-ok|90412');
  });

  it('keeps nothing where the read fails, so the next refresh reads it again', async () => {
    const db = new AppDb(crypto.randomUUID());
    dbs.push(db);
    let fails = true;
    const keep = postingKeeper(db, (pieces) =>
      fails
        ? Promise.reject(new Error('The offscreen document closed.'))
        : Promise.resolve(pieces.map(({ markup: line }) => ({ headings: [], lines: [line] }))),
    );
    await expect(keep(JOB, LEVER, markup('Tidal modelling'))).rejects.toThrow();
    expect(await db.postings.get('job-1')).toBeUndefined();
    fails = false;
    await keep(JOB, LEVER, markup('Tidal modelling'));
    expect((await db.postings.get('job-1'))?.parts).toEqual([
      { headings: [], lines: ['Tidal modelling'] },
    ]);
  });
});
