import { setImmediate as nextTurn } from 'node:timers/promises';
import type { Markup, PostingPart } from '../../src/boards/description';
import type { Listed } from '../../src/boards/listed';
import { listAt, readList, restAt, withRest } from '../../src/boards/lookup';
import { shownName } from '../../src/feed/add-employer';
import type { Employer } from '../../src/feed/employer-board';
import type { BoardJob, Where } from '../../src/job-board/job';
import { workedOutOf } from '../../src/job-board/worked-out';
import type { Answer, Ask } from './ask';
import { namedInList } from './company';
import { readPosting } from './posting';
import { LOOKED_THROUGH, siteSaidIn } from './site-said';
import { whereIn } from './where';

/*
 * The employers' boards read into the jobs the job board's files hold: each employer's jobs, with
 * where each is, what its posting asks and what it says of visas worked out. A board that doesn't
 * answer keeps what it held the last time, so one bad hour doesn't empty it.
 */

/** An employer as its board has it: which board, and its name there. */
export type OnBoard = Pick<Employer, 'board' | 'name' | 'eu'>;

/** What an employer's board held when it was last read. */
export interface Held {
  readAt: number;
  jobs: readonly BoardJob[];
}

/** How long a board that doesn't answer keeps its jobs: past it, too many would have closed. */
export const KEPT_FOR = 3 * 24 * 60 * 60 * 1000;

const namesSomewhere = ({ countries, regions }: Where) => countries.length + regions.length > 0;
const whereAre = (places: readonly string[]) => whereIn(places.join('\n'));

/**
 * Where a job is: its places, in its employer's words, and the countries its list gives for them, or
 * else what they say. Where they name nowhere ("Hybrid", "Remote"), it's where the offices it's
 * filed under are; and those are shown for its places, unless it can be done from home.
 */
function whereOf({
  place,
  places,
  countries: given,
  offices = [],
  workplace,
}: Listed): Where & Pick<BoardJob, 'places'> {
  const said = places ?? (place === '' ? [] : [place]);
  const where = whereAre(said);
  const remote = where.remote || workplace === 'remote';
  if (given !== undefined) return { countries: [...given], regions: [], remote, places: said };
  if (namesSomewhere(where)) return { ...where, remote, places: said };
  const { countries, regions } = whereAre(offices);
  return { countries, regions, remote, places: remote || offices.length === 0 ? said : offices };
}

/** Where a posting has styles: in a tag for them, and on its others. */
const STYLES = /<style\b[\s\S]*?(?:<\/style\b[^<>]*>|$)|\sstyle\s*=\s*(?:"[^"]*"|'[^']*')/gi;

/**
 * A posting in parts. A broken style is an error to jsdom, which a browser passes over, so one that
 * can't be read is read without its styles. Where that fails too it's as if there were none: a run
 * reads tens of thousands.
 */
function partsOf(posting: readonly Markup[]): PostingPart[] {
  const read = (pieces: readonly Markup[]) => {
    try {
      return readPosting(pieces);
    } catch {
      return undefined;
    }
  };
  const unstyled = ({ markup, ...more }: Markup) => ({
    ...more,
    markup: markup.replace(STYLES, ''),
  });
  return read(posting) ?? read(posting.map(unstyled)) ?? [];
}

/** A job a company's board lists, with what its posting says worked out. */
export function workedOut(
  listed: Listed,
  company: string,
  parts = partsOf(listed.posting ?? []),
): BoardJob {
  const { job, title } = listed;
  return { job, title, ...whereOf(listed), ...workedOutOf(listed, company, parts) };
}

/** What was last put in line by `inTurn`. */
let last: Promise<unknown> = Promise.resolve();
/**
 * Does a piece of work after those before it, and once whatever else is due has had its turn. A long
 * list comes in hundreds of pieces, one a turn, and boards worked out one straight after another
 * would leave each waiting so long that the list is taken for one that has stopped coming.
 */
function inTurn<T>(work: () => T): Promise<T> {
  const done = last.then(() => nextTurn()).then(work);
  last = done.catch(() => undefined);
  return done;
}

/** How many jobs are worked out in one turn: about a tenth of a second's. */
const IN_ONE_TURN = 10;

/** What a company's board lists. */
export interface OnItsBoard {
  /** Its jobs, each worked out. */
  jobs: BoardJob[];
  /** The company's website, where their postings name one. */
  site: string | undefined;
}

/** Works out what a company's board lists. */
export async function jobsFrom(listed: readonly Listed[], company: string): Promise<OnItsBoard> {
  const jobs: BoardJob[] = [];
  const postings: PostingPart[][] = [];
  const workOut = (one: Listed) => {
    const parts = partsOf(one.posting ?? []);
    if (postings.length < LOOKED_THROUGH) postings.push(parts);
    return workedOut(one, company, parts);
  };
  for (let at = 0; at < listed.length; at += IN_ONE_TURN) {
    const some = listed.slice(at, at + IN_ONE_TURN);
    jobs.push(...(await inTurn(() => some.map(workOut))));
  }
  return { jobs, site: siteSaidIn(postings, company) };
}

/**
 * An employer's own key among all of them. A name on Lever's EU instance can be another employer's
 * on its main one; Greenhouse's EU employers are among all its others.
 */
export const keyOf = ({ board, name, eu }: Omit<OnBoard, 'board'> & { board: string }) =>
  `${board}${eu === true && board !== 'greenhouse' ? '.eu' : ''}:${name}`;

/** What came of reading the boards, each part in the order the employers came in. */
export interface Collected {
  /** By each employer's key (`keyOf`): one that's gone isn't there. */
  held: ReadonlyMap<string, Held>;
  /** What an employer is called, by its key, where its board's list says. */
  companies: ReadonlyMap<string, string>;
  /** An employer's website, by its key, where its postings name one. */
  sites: ReadonlyMap<string, string>;
  /** The keys of the employers their boards no longer have. */
  gone: readonly string[];
  /** The keys of the boards that couldn't be read, and why. */
  failed: ReadonlyMap<string, string>;
}

/**
 * An employer's jobs, each with its posting where the board has that in a list of its own
 * (`restAt`), which is asked for only where a job is without one. Nothing where that list doesn't
 * come: what was known of the job the last time says more than the job alone.
 */
async function withPostings(
  { board, name }: OnBoard,
  listed: readonly Listed[],
  ask: Ask,
): Promise<readonly Listed[] | undefined> {
  const at = restAt(board, name, listed);
  if (at === undefined) return listed;
  const answer = await ask(at);
  const rest = answer.kind === 'answered' ? readList(board, answer.data) : undefined;
  return rest && withRest(listed, rest);
}

/**
 * What an employer's board lists, and what the employer is called where its list says, or why
 * there's none to give.
 */
async function read(
  employer: OnBoard & { company?: string | undefined },
  ask: Ask,
): Promise<(OnItsBoard & { said: string | undefined }) | Exclude<Answer, { kind: 'answered' }>> {
  const { board, name, eu, company } = employer;
  const at = listAt(board, name, eu === true);
  if (at === undefined) return { kind: 'failed', why: 'no list to ask for' };
  // Greenhouse gives a job's posting and its offices only when asked.
  const answer = await ask(board === 'greenhouse' ? `${at}?content=true` : at);
  if (answer.kind !== 'answered') return answer;
  const listed = readList(board, answer.data);
  if (listed === undefined) return { kind: 'failed', why: 'a list in another shape' };
  const whole = await withPostings(employer, listed, ask);
  if (whole === undefined) return { kind: 'failed', why: 'no postings' };
  const said = namedInList(answer.data);
  return { ...(await jobsFrom(whole, said ?? company ?? shownName(name))), said };
}

/** A board's jobs as they are now, each with when it was first read there. */
function sinceFound(jobs: readonly BoardJob[], last: Held | undefined, now: number): BoardJob[] {
  const before = new Map(last?.jobs.map(({ job, foundAt }) => [job, foundAt]));
  return jobs.map((one) => {
    const foundAt = before.has(one.job) ? before.get(one.job) : now;
    return foundAt === undefined ? one : { ...one, foundAt };
  });
}

/** What a board holds now, from its jobs and what it held the last time. */
export const heldNow = (jobs: readonly BoardJob[], last: Held | undefined, now: number): Held => ({
  readAt: now,
  jobs: sinceFound(jobs, last, now),
});

/**
 * How many of a board's employers are in hand at once, from being asked for to being worked out. The
 * lists of thousands, with every posting in them, don't fit in memory, and they come faster than
 * they're worked out.
 */
const IN_HAND = 8;

/** Reads each employer's board, keeping what it held before where it can't be read. */
export async function collect(
  employers: readonly (OnBoard & { company?: string | undefined })[],
  before: ReadonlyMap<string, Held>,
  ask: Ask,
  now = Date.now(),
): Promise<Collected> {
  const boards = Map.groupBy(employers.entries(), ([, { board }]) => board);
  const work = [...boards.values()].flatMap((theirs) => {
    // Each takes the next that none of the others has.
    const next = theirs.values();
    return Array.from({ length: IN_HAND }, async () => {
      const its = [];
      for (const [at, employer] of next) {
        its.push({ at, key: keyOf(employer), came: await read(employer, ask) });
      }
      return its;
    });
  });
  const answers = (await Promise.all(work)).flat().sort((one, other) => one.at - other.at);
  const held = new Map<string, Held>();
  const companies = new Map<string, string>();
  const sites = new Map<string, string>();
  const gone: string[] = [];
  const failed = new Map<string, string>();
  for (const { key, came } of answers) {
    if ('jobs' in came) {
      held.set(key, heldNow(came.jobs, before.get(key), now));
      if (came.said !== undefined) companies.set(key, came.said);
      if (came.site !== undefined) sites.set(key, came.site);
    } else if (came.kind === 'gone') gone.push(key);
    else {
      failed.set(key, came.why);
      const last = before.get(key);
      if (last !== undefined && now - last.readAt <= KEPT_FOR) held.set(key, last);
    }
  }
  return { held, companies, sites, gone, failed };
}

/** What came of reading two lots of boards, as of one. */
export const together = (one: Collected, other: Collected): Collected => ({
  held: new Map([...one.held, ...other.held]),
  companies: new Map([...one.companies, ...other.companies]),
  sites: new Map([...one.sites, ...other.sites]),
  gone: [...one.gone, ...other.gone],
  failed: new Map([...one.failed, ...other.failed]),
});
