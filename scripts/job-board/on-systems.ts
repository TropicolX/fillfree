// Reads the jobs of the employers whose careers sites are on a job system (`systems.ts`).
//
// Run: pnpm jobs:systems <folder>
// The folder holds `on-systems.json`, the sites' hosts, which `pnpm jobs:find` makes; those on a
// system that lists everyone's jobs together are in its lists. What they have is written to
// `systems/` beside it, by host, and read back the next time: a list says what's open and not what it
// asks, so each posting is a request of its own, made once. It asks for two hours at most, those
// with jobs first: the sites it doesn't come to wait for the next run.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shownName } from '../../src/feed/add-employer';
import { BoardEmployer, type BoardJob, type EmployerJobs } from '../../src/job-board/job';
import { boardAsker, wasAsked, type Ask } from './ask';
import { KEPT_FOR, workedOut } from './collect';
import { readEntries, writeEntries } from './kept-files';
import { readHosts } from './known';
import { listsAll, systemOf, SYSTEMS, type InList, type System } from './systems';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** How long a run goes on asking. */
const LONGEST = 2 * HOUR;
/** How many of a system's sites are read at once, all of them at its pace (`ask.ts`). */
const AT_ONCE = 12;
/** How often what's been found is written, in case the run is cut short: it can take seconds. */
const WRITTEN_EVERY = 10 * 60 * 1000;

/** How long a site is left before it's read again: with jobs, with none, and once it's gone. */
const LEFT_FOR = 10 * HOUR;
const QUIET_FOR = 3 * DAY;
const GONE_FOR = 60 * DAY;
/** How long before a posting is read again, for what its list doesn't say has changed. */
const POSTING_LASTS = 30 * DAY;
/** The most postings a site is asked for in a run, so that one with thousands leaves others time. */
const MOST_POSTINGS = 200;

/** A job as it's kept between runs. */
interface Kept {
  /** What its employer's list said of it when its posting was read (`InList`). */
  said: string;
  readAt: number;
  /** None where the posting had none that can be shown. */
  job?: BoardJob;
}

/** What's kept of a site. */
interface Site {
  /** When its list was last read, and when that was last tried. */
  readAt: number;
  triedAt: number;
  /** Whether it was gone when it was last asked for. */
  gone?: true;
  /** What its employer is called, once it's been asked. */
  company?: string;
  /** Its jobs, by where each is on the site (`InList`). */
  jobs: Record<string, Kept>;
  /** Whether it has postings that are still to be read. */
  more?: true;
}
const NEW: Site = { readAt: 0, triedAt: 0, jobs: {} };

const at = (folder: string) => join(folder, 'systems');
/** What a folder has of its sites, by their hosts. Written by this alone. */
const readSites = (folder: string): Map<string, Site> => readEntries(at(folder));

const jobsOf = ({ jobs }: Site): BoardJob[] => Object.values(jobs).flatMap(({ job }) => job ?? []);

/** The jobs of everyone on the systems that list them together. */
interface Together {
  /** By their employers' hosts. */
  lists: ReadonlyMap<string, readonly InList[]>;
  /** Why some system's can't be read now, by its domain. */
  unread: ReadonlyMap<string, string>;
}

/** Asks for the lists that have everyone's jobs. An employer's can be in more than one of them. */
async function listedTogether(ask: Ask): Promise<Together> {
  const lists = new Map<string, InList[]>();
  const unread = new Map<string, string>();
  for (const system of SYSTEMS.filter(listsAll)) {
    const answers = await Promise.all(system.lists.map((file) => ask(file, 'file')));
    const read = answers.map((answer) =>
      answer.kind === 'answered' ? system.readLists(String(answer.data)) : undefined,
    );
    // Without one of them, every job in it would look closed.
    if (read.includes(undefined)) {
      const failed = answers.find(({ kind }) => kind !== 'answered');
      unread.set(system.domain, failed?.kind === 'failed' ? failed.why : 'a list in another shape');
      continue;
    }
    for (const [host, jobs] of read.flatMap((some) => [...(some ?? [])])) {
      lists.set(host, [...(lists.get(host) ?? []), ...jobs]);
    }
  }
  return { lists, unread };
}

/** The sites to read now: those with jobs, then the rest, each from the longest untried. */
function dueNow(
  hosts: readonly string[],
  known: ReadonlyMap<string, Site>,
  { lists }: Together,
  now: number,
): string[] {
  const siteOf = (host: string) => known.get(host) ?? NEW;
  const hasJobs = (host: string) => jobsOf(siteOf(host)).length > 0;
  const leftFor = (host: string) => {
    // What it has now is here already, so there's only what's new to ask for.
    if (lists.has(host)) return 0;
    const { gone, more } = siteOf(host);
    if (gone === true) return GONE_FOR;
    if (more === true) return 0;
    return hasJobs(host) ? LEFT_FOR : QUIET_FOR;
  };
  return hosts
    .filter((host) => now - siteOf(host).triedAt >= leftFor(host))
    .sort(
      (a, b) => Number(hasJobs(b)) - Number(hasJobs(a)) || siteOf(a).triedAt - siteOf(b).triedAt,
    );
}

/** Why it can't be said what a site has now, and whether it was asked. */
interface Unread {
  why: string;
  wasTried: boolean;
}

/** What couldn't be read, by why. */
type Reasons = Map<string, string[]>;

/** Notes one more thing that couldn't be read. */
const note = (reasons: Reasons, why: string, what: string) => {
  const others = reasons.get(why);
  if (others === undefined) reasons.set(why, [what]);
  else others.push(what);
};

/** The reasons as lines of a report, the most common first. */
const toldBy = (reasons: Reasons): string[] =>
  [...reasons]
    .sort(([, a], [, b]) => b.length - a.length)
    .map(
      ([why, theirs]) =>
        `${why}: ${String(theirs.length)}, such as ${theirs.slice(0, 3).join(', ')}`,
    );

/** What an employer is called until it's known: "Northwind Freight" for "northwind-freight". */
const calledBy = (host: string) => shownName(host.split('.')[0] ?? host);

/** An employer's list as it is now, where it has one of its own: or what came of asking for it. */
async function listOf(
  host: string,
  system: System,
  { lists }: Together,
  ask: Ask,
): Promise<readonly InList[] | 'gone' | Unread> {
  if (listsAll(system)) return lists.get(host) ?? 'gone';
  const answer = await ask(system.listAt(host));
  if (answer.kind === 'gone') return 'gone';
  if (answer.kind === 'failed') return { why: answer.why, wasTried: wasAsked(answer) };
  return system.readList(answer.data) ?? { why: 'a list in another shape', wasTried: true };
}

/** What an employer is called, where that's to be asked for apart from its jobs. */
async function nameOf(host: string, system: System, ask: Ask): Promise<string | undefined> {
  if (listsAll(system)) return undefined;
  const answer = await ask(system.nameAt(host));
  return answer.kind === 'answered' ? system.readName(answer.data) : undefined;
}

/** What reading a site needs from the run it's part of. */
interface Reading {
  together: Together;
  /** The postings that couldn't be read. */
  postings: Reasons;
  ask: Ask;
  now: number;
}

/** What a site has now, from what it had the last time. Postings that fail go in `postings`. */
async function readSite(
  host: string,
  system: System,
  last: Site,
  { together, postings, ask, now }: Reading,
): Promise<Site | Unread> {
  const listed = await listOf(host, system, together, ask);
  if (listed === 'gone') return { ...NEW, triedAt: now, gone: true };
  if ('why' in listed) return listed;

  let { company } = last;
  if (company === undefined && listed.length > 0) company = await nameOf(host, system, ask);

  const jobs: Record<string, Kept> = {};
  let asked = 0;
  /** How many postings are still to be read. */
  let left = 0;
  /** A job's posting as it is now, or as it was where it can't be read or its turn hasn't come. */
  const keptOf = async ({ page, said }: InList): Promise<Kept | undefined> => {
    const before = last.jobs[page];
    if (before?.said === said && now - before.readAt < POSTING_LASTS) return before;
    const answer =
      asked < MOST_POSTINGS ? await ask(system.postingAt(host, page), system.postingIs) : undefined;
    asked += 1;
    if (answer === undefined || answer.kind === 'failed') {
      left += 1;
      if (answer !== undefined) note(postings, answer.why, `${host}/${page}`);
      return before;
    }
    const posted = answer.kind === 'answered' ? system.readPosting(answer.data) : undefined;
    if (posted === undefined) return { said, readAt: now };
    company = posted.company ?? company;
    // A page can stop saying when its job was posted.
    const postedAt = posted.listed.postedAt ?? before?.job?.postedAt;
    const listed = { ...posted.listed, job: page, ...(postedAt !== undefined && { postedAt }) };
    // Copied out: words cut from a posting keep all of it.
    const job = structuredClone(workedOut(listed, company ?? calledBy(host)));
    return { said, readAt: now, job: { ...job, foundAt: before?.job?.foundAt ?? now } };
  };
  for (const one of listed) {
    const kept = await keptOf(one);
    if (kept !== undefined) jobs[one.page] = kept;
  }
  return {
    readAt: now,
    triedAt: now,
    jobs,
    ...(company !== undefined && { company }),
    ...(left > 0 && { more: true }),
  };
}

/** Reads the sites of a folder that are due, and says how it went. */
export async function readSystems(folder: string, ask: Ask, now = Date.now()): Promise<string> {
  const kept = readSites(folder);
  const together = await listedTogether(ask);
  const { lists, unread } = together;
  /** Those that stay as they are, as their system's lists can't be read now. */
  const put = [...kept.keys()].filter((host) => unread.has(systemOf(host)?.domain ?? ''));
  const hosts = [...readHosts(folder), ...lists.keys()];
  const listed = new Set([...hosts, ...put]);
  const known = new Map([...kept].filter(([host]) => listed.has(host)));
  const due = dueNow(hosts, known, together, now);
  const reasons: Reasons = new Map();
  const unreadPostings: Reasons = new Map();
  const reading = { together, postings: unreadPostings, ask, now };
  let written = Date.now();

  const look = async (host: string, system: System) => {
    const last = known.get(host) ?? NEW;
    // What goes wrong with one site is told as its own reason, and the others are still read.
    const came = await readSite(host, system, last, reading).catch((error: unknown): Unread => ({
      why: String(error),
      wasTried: true,
    }));
    if ('why' in came) {
      note(reasons, came.why, host);
      // One the run had no time for is as due as it was.
      known.set(host, { ...last, triedAt: came.wasTried ? now : last.triedAt });
    } else {
      known.set(host, came);
    }
    if (Date.now() - written < WRITTEN_EVERY) return;
    writeEntries(at(folder), known);
    written = Date.now();
  };
  const work = async (system: System, waiting: string[]) => {
    for (let host = waiting.shift(); host !== undefined; host = waiting.shift()) {
      await look(host, system);
    }
  };
  // Each system's take their own turns, so that none waits for one that's slower.
  await Promise.all(
    [...Map.groupBy(due, systemOf)].flatMap(([system, theirs]) =>
      system === undefined ? [] : Array.from({ length: AT_ONCE }, () => work(system, theirs)),
    ),
  );
  writeEntries(at(folder), known);

  const withJobs = [...known.values()].map(jobsOf).filter(({ length }) => length > 0);
  const read = due.length - [...reasons.values()].flat().length;
  const postings = [...known.values()].flatMap(({ jobs }) => Object.values(jobs));
  return [
    `${String(withJobs.flat().length)} jobs on ${String(withJobs.length)} sites on job systems, of ` +
      `${String(hosts.length)}: ${String(read)} of the ${String(due.length)} due read`,
    `  ${String([...known.values()].filter(({ gone }) => gone === true).length)} are gone, and ` +
      `${String([...known.values()].filter(({ more }) => more === true).length)} have postings ` +
      `still to be read; ${String(postings.filter(({ job }) => job === undefined).length)} ` +
      'postings have no job in them',
    ...[...unread].map(
      ([domain, reason]) => `  The lists of ${domain} couldn’t be read: ${reason}`,
    ),
    ...toldBy(reasons).map((line) => `  ${line}`),
    // Apart from the sites', which count as read: a system can refuse its postings alone.
    ...toldBy(unreadPostings).map((line) => `  Postings that couldn’t be read: ${line}`),
  ].join('\n');
}

/** What a folder's sites on job systems have at a time, each as an employer's own careers site. */
export const onSystems = (folder: string, now: number): EmployerJobs[] =>
  [...readSites(folder)].flatMap(([name, site]) => {
    const jobs = now - site.readAt > KEPT_FOR ? [] : jobsOf(site);
    const company = site.company ?? calledBy(name);
    const employer = BoardEmployer.safeParse({ board: 'careers', name, company }).data;
    return employer === undefined || jobs.length === 0 ? [] : [{ employer, jobs }];
  });

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It holds on-systems.json, and gets systems/.');
    process.exit(2);
  }
  console.log(await readSystems(folder, boardAsker(fetch, undefined, Date.now() + LONGEST)));
}
