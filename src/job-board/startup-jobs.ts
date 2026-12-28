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
import { isOpening } from './opening';
import { EVERYWHERE, isLeftOut, leftOutOf } from './places';
import { workedOutOf } from './worked-out';

/*
 * Startup Jobs' jobs, kept in the browser for the countries the person chose. Its terms let a
 * person's own tool show them and not a host of ours, so each browser asks for its own: its feed of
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
  /** When the last reading that was finished began. */
  wholeAt: z.number().optional(),
  /** How many jobs that had, until another's under way. */
  jobs: z.number().optional(),
  /** The one under way: when it began, how many it's had, and what the next page is asked for by. */
  under: z.object({ since: z.number(), jobs: z.number(), next: z.number().optional() }).optional(),
});
type Progress = z.infer<typeof Progress>;

/** How the reading stands, a row of the `board` table. */
export const STARTUP_JOBS = 'startup-jobs';
export const StartupJobsRead = z.object({
  name: z.literal(STARTUP_JOBS),
  /** By country, or `EVERYWHERE`: of its API's by `inApi`, and of its feed's by `inFeed`. */
  read: z.record(z.string(), Progress),
  /** Whether their key was refused the last time it was used. */
  refused: z.boolean(),
});
type StartupJobsRead = z.infer<typeof StartupJobsRead>;

/**
 * When what's kept last changed: a row of its own, as how far a reading has got is written a page at
 * a time, which is no news to whoever lists them.
 */
export const STARTUP_JOBS_CHANGED = 'startup-jobs-changed';
export const StartupJobsChanged = z.object({
  name: z.literal(STARTUP_JOBS_CHANGED),
  changedAt: z.number(),
});

/** What a place's jobs from its API are known by: by the place alone, it was those in engineering. */
const inApi = (place: string) => `all:${place}`;
/** And those from its feed, as they're news on their own. */
const inFeed = (place: string) => `feed:${place}`;
const A_MINUTE = 60 * 1000;
const AN_HOUR = 60 * A_MINUTE;
const A_DAY = 24 * AN_HOUR;
/**
 * How often a country's are read, each time all of them. Its API has most a day late, and not in the
 * order they came, so a look at the newest alone would miss some and be no sooner to speak of.
 */
const EVERY = 8 * AN_HOUR;
/** One with more jobs than this is some megabytes and minutes to read, so it's read once a day. */
const MANY = 2000;
/** The longest a job is kept without being read again. */
export const KEPT_FOR = 7 * A_DAY;
/** Its API takes 20 asks a minute, and a few are left for the jobs they open meanwhile. */
export const APART = 4000;
/** How long an answer has to come. */
const LONGEST = 30_000;

export interface StartupJobsDeps {
  db: AppDb;
  /** The places whose jobs on the board they see: none where it isn't in use. */
  places: () => Promise<readonly string[]>;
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

/**
 * When a country was last read whole: never, where that's so long ago that what it brought has gone,
 * so it's read as for the first time.
 */
const readWhole = ({ wholeAt }: Progress = {}, now: number) =>
  wholeAt !== undefined && wholeAt >= now - KEPT_FOR ? wholeAt : undefined;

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

/** What came of asking: what was held in an answer that's OK, and its status, 0 where none came. */
interface Answer {
  status: number;
  data?: unknown;
}

/** Why an answer gave nothing, for the log. */
const whyNot = ({ status, data }: Answer): string =>
  data !== undefined ? 'in another shape' : status === 0 ? 'no answer' : `HTTP ${String(status)}`;

/** Whether their key was refused the last time it was used. */
export async function startupJobsRefused(db: AppDb): Promise<boolean> {
  const kept = await db.board.get(STARTUP_JOBS);
  return kept !== undefined && 'refused' in kept && kept.refused;
}

/**
 * What's kept of it, in the places chosen: whether it's read for any of them, how many jobs, and
 * whether more are on the way.
 */
export async function startupJobsHere(
  db: AppDb,
  chosen: readonly string[],
  now = Date.now(),
): Promise<{ isRead: boolean; jobs: number; coming: boolean }> {
  const kept = await db.board.get(STARTUP_JOBS);
  const read = kept !== undefined && 'read' in kept ? kept.read : {};
  const out = new Set(leftOutOf(chosen));
  const places = askedFor(chosen);
  return {
    isRead: places.length > 0,
    jobs: await db.startupJobs.filter(({ job }) => !isLeftOut(job, out)).count(),
    coming: places.some((place) => readWhole(read[inApi(place)], now) === undefined),
  };
}

/** Has a key tried again, where the one before it was refused. */
export const forgetRefusal = (db: AppDb): Promise<void> =>
  db.transaction('rw', db.board, async () => {
    const kept = await db.board.get(STARTUP_JOBS);
    if (kept !== undefined && 'refused' in kept) await db.board.put({ ...kept, refused: false });
  });

/** When what's kept of it last changed: 0 before any came. */
export async function startupJobsChangedAt(db: AppDb): Promise<number> {
  const kept = await db.board.get(STARTUP_JOBS_CHANGED);
  return kept !== undefined && 'changedAt' in kept ? kept.changedAt : 0;
}

/**
 * Gives what reads on in Startup Jobs, for the places chosen: with no key, its feed; with one, every
 * page of each country. Each page is kept as it comes, with where the next is, so a reading that's
 * cut short goes on from there.
 */
export function startupJobsReader({
  db,
  places: seen,
  key,
  parts,
  send = fetch,
  now = Date.now,
  wait = (time) => new Promise((resolve) => setTimeout(resolve, time)),
}: StartupJobsDeps): () => Promise<void> {
  let askedAt = 0;
  /** How the reading stands, as this last wrote it. */
  let mine: StartupJobsRead = { name: STARTUP_JOBS, read: {}, refused: false };
  /** Whether what's kept has changed since that was last said, and when it last was. */
  let untold = false;
  let toldAt = 0;

  /** Asks, at the pace it takes. */
  async function ask(address: string, withKey?: string): Promise<Answer> {
    const early = askedAt + APART - now();
    if (early > 0) await wait(early);
    askedAt = now();
    try {
      const answer = await send(address, {
        credentials: 'omit',
        signal: AbortSignal.timeout(LONGEST),
        ...(withKey !== undefined && { headers: { authorization: `Bearer ${withKey}` } }),
      });
      const { status } = answer;
      return answer.ok ? { status, data: await heldIn(answer) } : { status };
    } catch {
      return { status: 0 };
    }
  }

  /** The places as they are now, as they're asked for: another's may be by the time an answer's here. */
  const wanted = async () => askedFor(await seen());

  /** Whether it stands as this last wrote it: not once all's been deleted, or a backup restored. */
  const isMine = async () =>
    JSON.stringify(await db.board.get(STARTUP_JOBS)) === JSON.stringify(mine);

  /** Says that what's kept has changed, where it has. */
  const tell = () =>
    db.transaction('rw', db.board, async () => {
      if (!untold || !(await isMine())) return;
      toldAt = now();
      await db.board.put({ name: STARTUP_JOBS_CHANGED, changedAt: toldAt });
      untold = false;
    });

  /**
   * Writes what a page brought and how far that is, both or neither, and says whether it did: only
   * where it still stands as this last wrote it.
   */
  async function write(
    how: Partial<Omit<StartupJobsRead, 'name'>>,
    rows: readonly KeptStartupJob[] = [],
    closed?: (one: KeptStartupJob) => boolean,
  ): Promise<boolean> {
    const wrote = await db.transaction('rw', db.board, db.startupJobs, async () => {
      if (!(await isMine())) return false;
      const next = { ...mine, ...how };
      const before = await db.startupJobs.count();
      await db.startupJobs.bulkPut(rows);
      if ((await db.startupJobs.count()) > before) untold = true;
      if (closed !== undefined && (await db.startupJobs.filter(closed).delete()) > 0) untold = true;
      await db.board.put(next);
      mine = next;
      return true;
    });
    // Whoever lists them reads them all again for it, so in a long reading it's said now and then.
    if (now() - toldAt >= A_MINUTE) await tell();
    return wrote;
  }

  /**
   * Some jobs as they're kept. On a first reading they all come at once, so none is news: only
   * later ones are kept with when they came.
   */
  async function rowsOf(
    jobs: readonly OnStartupJobs[],
    isNews: (job: Pick<BoardJob, 'countries'>) => boolean,
  ): Promise<KeptStartupJob[]> {
    const theirs = jobs.flatMap((one) => {
      const id = startupJobsId(one.listed.job);
      return id === undefined || !isOpening(one.listed.title) ? [] : [{ id, ...one }];
    });
    const before = await db.startupJobs.bulkGet(theirs.map(({ id }) => id));
    const at = now();
    return Promise.all(
      theirs.map(async (one, index): Promise<KeptStartupJob> => {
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
  }

  async function readFeed(places: readonly string[]): Promise<void> {
    const answer = await ask(STARTUP_JOBS_FEED);
    const jobs = answer.data === undefined ? undefined : readStartupJobsFeed(answer.data);
    if (jobs === undefined) {
      logger.warn('Startup Jobs: its feed couldn’t be read', whyNot(answer));
      return;
    }
    const before = places.filter((place) => mine.read[inFeed(place)] !== undefined);
    const theirs = jobs.filter(({ listed: { countries = [] } }) =>
      places.some((place) => isIn(place, { countries: [...countries] })),
    );
    const rows = await rowsOf(theirs, (job) => before.some((place) => isIn(place, job)));
    if (String(await wanted()) !== String(places)) return;
    const got = Object.fromEntries(places.map((place) => [inFeed(place), { wholeAt: now() }]));
    await write({ read: { ...mine.read, ...got } }, rows);
  }

  /**
   * Reads on in one country's jobs, if it's time to, and says whether to go on to the next one's: not
   * where it's no longer theirs to read, their key's refused, or it's asked too often.
   */
  async function readPlace(place: string, withKey: string): Promise<'on' | 'refused' | 'stop'> {
    const { under, jobs: had = 0 } = mine.read[inApi(place)] ?? {};
    const wholeAt = readWhole(mine.read[inApi(place)], now());
    if (now() - (wholeAt ?? 0) < (had > MANY ? A_DAY : EVERY)) return 'on';
    // One left for a day begins again: what's come since would be before where it got to.
    const left = under !== undefined && now() - under.since < A_DAY ? under : undefined;
    const { since } = left ?? { since: now() };
    let jobs = left?.jobs ?? 0;
    const got = (progress: Progress) => ({ ...mine.read, [inApi(place)]: progress });
    let next = left?.next;
    for (;;) {
      const country = place === EVERYWHERE ? undefined : place;
      const answer = await ask(startupJobsAt(country, next), withKey);
      const page = answer.data === undefined ? undefined : readStartupJobs(answer.data);
      const rows = page && (await rowsOf(page.jobs, () => wholeAt !== undefined));
      // A reading can take minutes, and they can change what it's for meanwhile.
      if (!(await wanted()).includes(place) || (await key()) !== withKey) return 'stop';
      if (rows === undefined) {
        logger.warn('Startup Jobs: a page couldn’t be read', place, whyNot(answer));
        const { status } = answer;
        const refused = status === 401;
        // Where it had got to may mean nothing there any more, so it begins again.
        const beginsAgain = refused || status === 400;
        if (beginsAgain && !(await write({ read: got({ wholeAt }), refused }))) return 'stop';
        return refused ? 'refused' : status === 429 ? 'stop' : 'on';
      }
      next = page?.next;
      jobs += rows.length;
      const isWhole = next === undefined;
      const wrote = await write(
        {
          read: got(isWhole ? { wholeAt: since, jobs } : { wholeAt, under: { since, jobs, next } }),
          refused: false,
        },
        rows,
        // Those that all of it was read without have closed.
        isWhole ? ({ job, readAt }) => isIn(place, job) && readAt < since : undefined,
      );
      if (!wrote) return 'stop';
      if (isWhole) return 'on';
    }
  }

  /** Reads on in each, and says whether their key was taken. */
  async function readEach(places: readonly string[], withKey: string): Promise<boolean> {
    for (const place of places) {
      const came = await readPlace(place, withKey);
      if (came !== 'on') return came !== 'refused';
    }
    return true;
  }

  return async () => {
    const places = await wanted();
    const oldest = now() - KEPT_FOR;
    const gone = await db.startupJobs
      .filter(({ job, readAt }) => readAt < oldest || !places.some((place) => isIn(place, job)))
      .delete();
    if (places.length === 0) {
      await db.board.bulkDelete([STARTUP_JOBS, STARTUP_JOBS_CHANGED]);
      return;
    }
    untold = gone > 0;
    toldAt = now();
    // Written before anything's asked for, so whatever's deleted meanwhile is seen to be.
    mine = await db.transaction('rw', db.board, async () => {
      const kept = await db.board.get(STARTUP_JOBS);
      const before = kept !== undefined && 'read' in kept ? kept : { read: {}, refused: false };
      // One that's chosen again later is read as for the first time.
      const theirs = new Set(places.flatMap((place) => [inApi(place), inFeed(place)]));
      const read = Object.fromEntries(Object.entries(before.read).filter(([of]) => theirs.has(of)));
      const row: StartupJobsRead = { name: STARTUP_JOBS, read, refused: before.refused };
      await db.board.put(row);
      return row;
    });
    const withKey = await key();
    if (withKey === undefined || !(await readEach(places, withKey))) await readFeed(places);
    await tell();
  };
}
