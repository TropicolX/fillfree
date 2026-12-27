import { z } from 'zod';
import type { Markup, PostingPart } from '../boards/description';
import {
  readStartupJobs,
  readStartupJobsFeed,
  STARTUP_JOBS_FEED,
  startupJobsAt,
  startupJobsId,
  type OnStartupJobs,
} from '../boards/startup-jobs';
import { heldIn } from '../boards/lookup';
import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';
import type { BoardJob } from './job';
import { EVERYWHERE } from './places';
import { isSoftware } from './software';
import { workedOutOf } from './worked-out';

/*
 * Startup Jobs' software jobs, kept in the browser for the countries the person chose. Its terms let
 * a person's own tool show them and not a host of ours, so each browser asks for its own: its feed of
 * the newest, or with a key of theirs, all its API has. Each is read again within seven days or goes,
 * as the terms ask.
 */

/** The name their key is kept by, beside their AI's. */
export const STARTUP_JOBS_KEY = 'startup-jobs:api-key';

/** A job kept from there, by its number there. */
export const KeptStartupJob = z.object({
  id: z.string(),
  employer: z.object({ name: z.string(), company: z.string() }),
  /** As it was worked out here: it's in no backup, so nothing else ever writes one. */
  job: z.custom<BoardJob>((job) => typeof job === 'object' && job !== null),
  /** When it was last in what was read. */
  readAt: z.number(),
});
export type KeptStartupJob = z.infer<typeof KeptStartupJob>;

/** How far the reading of one country's jobs has got, or every country's, from its API or its feed. */
const Progress = z.object({
  /** When the last reading of all of it that was finished began. */
  wholeAt: z.number().optional(),
  /** When it was last read down to what was here already. */
  newAt: z.number().optional(),
  /** The one under way: when it began, and what the next page is asked for by. */
  under: z.object({ since: z.number(), next: z.number().optional() }).optional(),
});
type Progress = z.infer<typeof Progress>;

/** How the reading stands, a row of the `board` table. */
export const STARTUP_JOBS = 'startup-jobs';
export const StartupJobsRead = z.object({
  name: z.literal(STARTUP_JOBS),
  /** By country, or `EVERYWHERE`: of its API's by the place alone, and of its feed's by `inFeed`. */
  read: z.record(z.string(), Progress),
  /** Whether their key was refused the last time it was used. */
  refused: z.boolean(),
});
type StartupJobsRead = z.infer<typeof StartupJobsRead>;

/**
 * When a reading last brought a job or let one go: a row of its own, as how far one has got is kept
 * a page at a time, which is no news to a page that lists them.
 */
export const STARTUP_JOBS_CHANGED = 'startup-jobs-changed';
export const StartupJobsChanged = z.object({
  name: z.literal(STARTUP_JOBS_CHANGED),
  changedAt: z.number(),
});

/** What the feed's jobs in a place are known by, as they're news on their own. */
const inFeed = (place: string) => `feed:${place}`;
const A_MINUTE = 60 * 1000;
const AN_HOUR = 60 * A_MINUTE;
const A_DAY = 24 * AN_HOUR;
/** How often a country's new ones are read: its API has most of them a day late. */
const NEW_EVERY = 2 * AN_HOUR;
/** The longest a job is kept without being read again. */
const KEPT_FOR = 7 * A_DAY;
/** Its API takes 20 asks a minute, and a few are left for the jobs they open meanwhile. */
const APART = 4000;
/** How long an answer has to come. */
const LONGEST = 30_000;

export interface StartupJobsDeps {
  db: AppDb;
  /** The places the person chose for the job board: null until they say. */
  chosen: () => Promise<readonly string[] | null>;
  /** Their key, where they've given one. */
  key: () => Promise<string | undefined>;
  /** Reads a posting's markup into its parts. */
  parts: (pieces: readonly Markup[]) => Promise<PostingPart[]>;
  send?: typeof fetch;
  now?: () => number;
  wait?: (time: number) => Promise<unknown>;
}

/** What was chosen, as it's asked for: every country, or each by its code. */
const askedFor = (chosen: readonly string[]): string[] =>
  chosen.includes(EVERYWHERE) ? [EVERYWHERE] : chosen.filter((place) => /^[A-Z]{2}$/.test(place));

const isIn = (place: string, { countries }: Pick<BoardJob, 'countries'>) =>
  place === EVERYWHERE || countries.includes(place);

/** A job as it's kept, with what its posting says worked out, where it came with one. */
async function workedOut(
  { employer, listed }: OnStartupJobs,
  parts: StartupJobsDeps['parts'],
): Promise<BoardJob> {
  const { job, title, place, countries = [], workplace, posting = [] } = listed;
  return {
    job,
    title,
    places: place === '' ? [] : [place],
    countries: [...countries],
    regions: [],
    remote: workplace === 'remote',
    ...workedOutOf(listed, employer.company, posting.length === 0 ? [] : await parts(posting)),
  };
}

/** Why an answer gave nothing, for the log. */
const whyNot = (answer: { data: unknown } | number): string =>
  typeof answer === 'number' ? `HTTP ${String(answer)}` : 'in another shape';

/** How the reading stands, as it's kept. */
async function standing(db: AppDb): Promise<StartupJobsRead> {
  const kept = await db.board.get(STARTUP_JOBS);
  return kept !== undefined && 'read' in kept
    ? kept
    : { name: STARTUP_JOBS, read: {}, refused: false };
}

/** Whether their key was refused the last time it was used. */
export const startupJobsRefused = async (db: AppDb): Promise<boolean> =>
  (await standing(db)).refused;

/** When what's kept of it last changed: 0 before any came. */
export async function startupJobsChangedAt(db: AppDb): Promise<number> {
  const kept = await db.board.get(STARTUP_JOBS_CHANGED);
  return kept !== undefined && 'changedAt' in kept ? kept.changedAt : 0;
}

/** Changes how it stands: how far some readings have got, and whether their key was taken. */
const note = (db: AppDb, how: Readonly<Record<string, Progress>>, refused?: boolean) =>
  db.transaction('rw', db.board, async () => {
    const before = await standing(db);
    const read = { ...before.read, ...how };
    await db.board.put({ ...before, read, refused: refused ?? before.refused });
  });

/**
 * Gives what reads on in Startup Jobs, for the places chosen: with no key, its feed; with one, every
 * page of each country once a day, and in between down to what's here already. Each page is kept as
 * it comes, with where the next is, so one cut short goes on from there.
 */
export function startupJobsReader({
  db,
  chosen,
  key,
  parts,
  send = fetch,
  now = Date.now,
  wait = (time) => new Promise((resolve) => setTimeout(resolve, time)),
}: StartupJobsDeps): () => Promise<void> {
  let askedAt = 0;
  /** Tells whoever lists them that some came or went. */
  const tell = () => db.board.put({ name: STARTUP_JOBS_CHANGED, changedAt: now() });

  /** Asks, at the pace it takes: its answer, or the status it was refused with. */
  async function ask(address: string, withKey?: string): Promise<{ data: unknown } | number> {
    const early = askedAt + APART - now();
    if (early > 0) await wait(early);
    askedAt = now();
    const answer = await send(address, {
      credentials: 'omit',
      signal: AbortSignal.timeout(LONGEST),
      ...(withKey !== undefined && { headers: { authorization: `Bearer ${withKey}` } }),
    });
    return answer.ok ? { data: await heldIn(answer) } : answer.status;
  }

  /**
   * Keeps the software jobs among some, and says how many there were and how many are new. On a first
   * reading they all come at once, so none is news: only later ones are kept with when they came.
   */
  async function keep(
    jobs: readonly OnStartupJobs[],
    isNews: (job: Pick<BoardJob, 'countries'>) => boolean,
  ) {
    const software = jobs.flatMap((one) => {
      const id = startupJobsId(one.listed.job);
      return id !== undefined && isSoftware(one.listed.title) ? [{ id, ...one }] : [];
    });
    const before = await db.startupJobs.bulkGet(software.map(({ id }) => id));
    const at = now();
    const rows = await Promise.all(
      software.map(async (one, index): Promise<KeptStartupJob> => {
        const had = before[index];
        const { id, employer, listed } = one;
        // The feed says less of a job than its API did.
        if (had !== undefined && listed.posting === undefined) return { ...had, readAt: at };
        const job = await workedOut(one, parts);
        const foundAt = had === undefined ? (isNews(job) ? at : undefined) : had.job.foundAt;
        return {
          id,
          employer,
          job: { ...job, ...(foundAt !== undefined && { foundAt }) },
          readAt: at,
        };
      }),
    );
    await db.startupJobs.bulkPut(rows);
    return { all: rows.length, fresh: before.filter((had) => had === undefined).length };
  }

  /** The places chosen now, as they're asked for: another's may be by the time an answer's here. */
  const wanted = async () => askedFor((await chosen()) ?? []);

  async function readFeed(places: readonly string[]): Promise<void> {
    const answer = await ask(STARTUP_JOBS_FEED);
    const jobs = typeof answer === 'number' ? undefined : readStartupJobsFeed(answer.data);
    if (jobs === undefined) {
      logger.warn('Startup Jobs: its feed couldn’t be read', whyNot(answer));
      return;
    }
    if (String(await wanted()) !== String(places)) return;
    const { read } = await standing(db);
    const before = places.filter((place) => read[inFeed(place)] !== undefined);
    const theirs = jobs.filter(({ listed: { countries = [] } }) =>
      places.some((place) => isIn(place, { countries: [...countries] })),
    );
    const { fresh } = await keep(theirs, (job) => before.some((place) => isIn(place, job)));
    if (fresh > 0) await tell();
    await note(db, Object.fromEntries(places.map((place) => [inFeed(place), { wholeAt: now() }])));
  }

  /** Reads on in one country's jobs, if it's time to, and says how that went. */
  async function readPlace(
    place: string,
    withKey: string,
  ): Promise<'read' | 'refused' | 'stopped'> {
    const got = async () => (await standing(db)).read[place];
    /** How far it had got as this last noted it: gone or another once all's deleted or restored. */
    let noted = await got();
    const { wholeAt, newAt = 0, under } = noted ?? {};
    /** Whether it's still theirs to read on in: it can take minutes, and they can change it all. */
    const isTheirs = async () =>
      (await wanted()).includes(place) &&
      (await key()) === withKey &&
      JSON.stringify(await got()) === JSON.stringify(noted);
    const isPast = (at = 0) => now() - at > A_DAY;
    // One left for a day begins again: what's come since would be before where it got to.
    const left = isPast(under?.since) ? undefined : under;
    /** When this reading of all of it began: none where only what's new is read. */
    const since = left?.since ?? (isPast(wholeAt) ? now() : undefined);
    if (since === undefined && now() - newAt < NEW_EVERY) return 'read';
    /** Where this one's cut short, the next goes on from there, and reads all that's left. */
    const began = since ?? now();
    let next = left?.next;
    /** How many came since whoever lists them was last told, and when that was. */
    let untold = 0;
    let toldAt = began;
    for (;;) {
      const country = place === EVERYWHERE ? undefined : place;
      const answer = await ask(startupJobsAt(country, next), withKey);
      const page = typeof answer === 'number' ? undefined : readStartupJobs(answer.data);
      if (page === undefined) {
        logger.warn('Startup Jobs: a page couldn’t be read', place, whyNot(answer));
        const isRefused = answer === 401;
        // Where it had got to may mean nothing there any more, so all of it's read again: its first
        // pages are here by now, and one that looks for what's new would stop at them.
        if (isRefused || answer === 400) {
          const again = next !== undefined && { under: { since: now() } };
          await note(db, { [place]: { wholeAt, newAt, ...again } }, isRefused);
        }
        return isRefused ? 'refused' : 'stopped';
      }
      if (!(await isTheirs())) return 'stopped';
      const { all, fresh } = await keep(page.jobs, () => wholeAt !== undefined);
      ({ next } = page);
      untold += fresh;
      // The newest come first, so past a page of ones that were here there's nothing new.
      const goesOn = next !== undefined && (since !== undefined || all === 0 || fresh > 0);
      if (goesOn) {
        // A whole country can take minutes, so they're told of it now and then as it comes.
        if (untold > 0 && now() - toldAt >= A_MINUTE) {
          await tell();
          untold = 0;
          toldAt = now();
        }
        noted = { wholeAt, newAt, under: { since: began, next } };
        await note(db, { [place]: noted }, false);
        continue;
      }
      if (since !== undefined) {
        // Those that all of it was read without have closed.
        await db.startupJobs
          .filter(({ job, readAt }) => isIn(place, job) && readAt < since)
          .delete();
      }
      // Read whole, any may have closed, or say something else now.
      if (since !== undefined || untold > 0) await tell();
      await note(db, { [place]: { wholeAt: since ?? wholeAt, newAt: now() } }, false);
      return 'read';
    }
  }

  /** Reads on in each, and says whether their key was taken. One that's stopped stops the rest. */
  async function readEach(places: readonly string[], withKey: string): Promise<boolean> {
    for (const place of places) {
      const came = await readPlace(place, withKey);
      if (came !== 'read') return came !== 'refused';
    }
    return true;
  }

  return async () => {
    const places = await wanted();
    const oldest = now() - KEPT_FOR;
    const gone = await db.startupJobs
      .filter(({ job, readAt }) => readAt < oldest || !places.some((place) => isIn(place, job)))
      .delete();
    if (gone > 0) await tell();
    const before = await standing(db);
    // One that's chosen again later is read as for the first time.
    const theirs = new Set(places.flatMap((place) => [place, inFeed(place)]));
    const left = Object.entries(before.read).filter(([of]) => theirs.has(of));
    if (left.length < Object.keys(before.read).length) {
      await db.board.put({ ...before, read: Object.fromEntries(left) });
    }
    if (places.length === 0) return;
    const withKey = await key();
    if (withKey === undefined || !(await readEach(places, withKey))) await readFeed(places);
  };
}
