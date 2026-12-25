import { listAt, readList, type Listed } from '../../src/boards/lookup';
import type { Employer } from '../../src/feed/employer-board';
import { factsOf, type Facts } from '../../src/jobs/facts';
import type { Answer } from './ask';
import { isSoftware } from './software';
import { whereIn, type Where } from './where';

/*
 * The employers' boards read into the jobs the job board's files hold: each employer's software
 * jobs, with where each is worked out. A board that doesn't answer keeps what it held the last
 * time, so one bad hour doesn't empty it.
 */

/** A software job. Its page is its employer's board's, by the names both go by there. */
export interface BoardJob extends Facts, Where {
  /** The board's own name for it. */
  job: string;
  title: string;
  /** Each place it's posted at, in its employer's words. */
  places: readonly string[];
}

/** What an employer's board held when it was last read. */
export interface Held {
  readAt: number;
  jobs: readonly BoardJob[];
}

/** How long a board that doesn't answer keeps its jobs: past it, too many would have closed. */
const KEPT_FOR = 3 * 24 * 60 * 60 * 1000;

const namesSomewhere = ({ countries, regions }: Where) => countries.length + regions.length > 0;
const whereAre = (places: readonly string[]) => whereIn(places.join('\n'));

/**
 * Where a job is: its places, in its employer's words, and what they say. Where they name nowhere
 * ("Hybrid", "Remote"), it's where the offices it's filed under are; and those are shown for its
 * places, unless it can be done from home.
 */
function whereOf({
  place,
  places,
  offices = [],
  workplace,
}: Listed): Where & Pick<BoardJob, 'places'> {
  const said = places ?? (place === '' ? [] : [place]);
  const where = whereAre(said);
  const remote = where.remote || workplace === 'remote';
  if (namesSomewhere(where)) return { ...where, remote, places: said };
  const { countries, regions } = whereAre(offices);
  return { countries, regions, remote, places: remote || offices.length === 0 ? said : offices };
}

/** The software jobs among those a board lists. */
export const softwareJobs = (listed: readonly Listed[]): BoardJob[] =>
  listed
    .filter(({ title }) => isSoftware(title))
    .map((one) => ({ job: one.job, title: one.title, ...whereOf(one), ...factsOf(one) }));

/** An employer's own key among all of them. */
export const keyOf = ({ board, name, eu }: Employer) =>
  `${board}${eu === true ? '.eu' : ''}:${name}`;

/** What came of reading the boards. */
export interface Collected {
  /** By each employer's key (`keyOf`): one that's gone isn't there. */
  held: ReadonlyMap<string, Held>;
  /** The keys of the employers their boards no longer have. */
  gone: readonly string[];
  /** The keys of the boards that couldn't be read, and why. */
  failed: ReadonlyMap<string, string>;
}

/** Reads each employer's board, keeping what it held before where it can't be read. */
export async function collect(
  employers: readonly Employer[],
  before: ReadonlyMap<string, Held>,
  ask: (address: string) => Promise<Answer>,
  now = Date.now(),
): Promise<Collected> {
  const held = new Map<string, Held>();
  const gone: string[] = [];
  const failed = new Map<string, string>();
  await Promise.all(
    employers.map(async (employer) => {
      const { board, name, eu } = employer;
      const key = keyOf(employer);
      const at = listAt(board, name, eu === true);
      const answer: Answer =
        at === undefined
          ? { kind: 'failed', why: 'no list to ask for' }
          : // Greenhouse gives a job's offices only with its posting.
            await ask(board === 'greenhouse' ? `${at}?content=true` : at);
      if (answer.kind === 'gone') {
        gone.push(key);
        return;
      }
      const listed = answer.kind === 'answered' ? readList(board, answer.data) : undefined;
      if (listed !== undefined) {
        held.set(key, { readAt: now, jobs: softwareJobs(listed) });
        return;
      }
      failed.set(key, answer.kind === 'failed' ? answer.why : 'a list in another shape');
      const last = before.get(key);
      if (last !== undefined && now - last.readAt <= KEPT_FOR) held.set(key, last);
    }),
  );
  return { held, gone, failed };
}
