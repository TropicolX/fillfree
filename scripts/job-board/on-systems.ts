// Reads the jobs of the employers whose careers sites are on a job system (`systems.ts`).
//
// Run: pnpm jobs:systems <folder>
// The folder holds `on-systems.json`, the sites' hosts, which `pnpm jobs:find` makes. What they have
// is written to `systems/` beside it, by host, and read back the next time: a list says what's open
// and not what it asks, so each posting is a request of its own, made once. It asks for two hours at
// most, those with jobs first: the sites it doesn't come to wait for the next run.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shownName } from '../../src/feed/add-employer';
import { BoardEmployer, type BoardJob, type EmployerJobs } from '../../src/job-board/job';
import { boardAsker, wasAsked, type Ask } from './ask';
import { KEPT_FOR, workedOut } from './collect';
import { readEntries, writeEntries } from './kept-files';
import { readHosts } from './known';
import { systemOf, type InList, type System } from './systems';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** How long a run goes on asking. */
const LONGEST = 2 * HOUR;
/** How many sites are read at once, all of them at the pace of the system they're on (`ask.ts`). */
const AT_ONCE = 12;
/** How many are read before what's been found is written, in case the run is cut short. */
const WRITTEN_EVERY = 200;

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

/** The sites to read now: those with jobs, then the rest, each from the longest untried. */
function dueNow(hosts: readonly string[], known: ReadonlyMap<string, Site>, now: number): string[] {
  const siteOf = (host: string) => known.get(host) ?? NEW;
  const hasJobs = (host: string) => jobsOf(siteOf(host)).length > 0;
  const leftFor = (host: string) => {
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

/** What a site has now, or why that can't be said. */
type Came = Site | { why: string; wasTried: boolean };

/** What a site has now, from what it had the last time. */
async function readSite(
  host: string,
  system: System,
  last: Site,
  ask: Ask,
  now: number,
): Promise<Came> {
  const list = await ask(system.listAt(host));
  if (list.kind === 'gone') return { ...NEW, triedAt: now, gone: true };
  if (list.kind === 'failed') return { why: list.why, wasTried: wasAsked(list) };
  const listed = system.readList(list.data);
  if (listed === undefined) return { why: 'a list in another shape', wasTried: true };

  let { company } = last;
  if (company === undefined && listed.length > 0) {
    const named = await ask(system.nameAt(host));
    company = named.kind === 'answered' ? system.readName(named.data) : undefined;
  }
  const calledNow = company ?? shownName(host.split('.')[0] ?? host);

  const jobs: Record<string, Kept> = {};
  let asked = 0;
  /** How many postings are still to be read. */
  let left = 0;
  /** A job's posting as it is now, or as it was where it can't be read or its turn hasn't come. */
  const keptOf = async ({ page, said }: InList): Promise<Kept | undefined> => {
    const before = last.jobs[page];
    if (before?.said === said && now - before.readAt < POSTING_LASTS) return before;
    const answer = asked < MOST_POSTINGS ? await ask(system.postingAt(host, page)) : undefined;
    asked += 1;
    if (answer === undefined || answer.kind === 'failed') {
      left += 1;
      return before;
    }
    const posting = answer.kind === 'answered' ? system.readPosting(answer.data) : undefined;
    if (posting === undefined) return { said, readAt: now };
    // Copied out: words cut from a posting keep all of it.
    const job = structuredClone(workedOut({ ...posting, job: page }, calledNow));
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
  const hosts = readHosts(folder).filter((host) => systemOf(host) !== undefined);
  const listed = new Set(hosts);
  const known = new Map([...readSites(folder)].filter(([host]) => listed.has(host)));
  const due = dueNow(hosts, known, now);
  const waiting = [...due];
  const reasons = new Map<string, string[]>();
  let done = 0;

  const look = async (host: string, system: System) => {
    const last = known.get(host) ?? NEW;
    // What goes wrong with one site is told as its own reason, and the others are still read.
    const came = await readSite(host, system, last, ask, now).catch((error: unknown): Came => ({
      why: String(error),
      wasTried: true,
    }));
    if ('why' in came) {
      reasons.set(came.why, [...(reasons.get(came.why) ?? []), host]);
      // One the run had no time for is as due as it was.
      known.set(host, { ...last, triedAt: came.wasTried ? now : last.triedAt });
    } else {
      known.set(host, came);
    }
    done += 1;
    if (done % WRITTEN_EVERY === 0) writeEntries(at(folder), known);
  };
  const work = async () => {
    for (let host = waiting.shift(); host !== undefined; host = waiting.shift()) {
      const system = systemOf(host);
      if (system !== undefined) await look(host, system);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  writeEntries(at(folder), known);

  const withJobs = [...known.values()].map(jobsOf).filter(({ length }) => length > 0);
  const unread = [...reasons].sort(([, a], [, b]) => b.length - a.length);
  const read = due.length - unread.reduce((sum, [, theirs]) => sum + theirs.length, 0);
  return [
    `${String(withJobs.flat().length)} jobs on ${String(withJobs.length)} sites on job systems, of ` +
      `${String(hosts.length)}: ${String(read)} of the ${String(due.length)} due read`,
    `  ${String([...known.values()].filter(({ gone }) => gone === true).length)} are gone, and ` +
      `${String([...known.values()].filter(({ more }) => more === true).length)} have postings ` +
      'still to be read',
    ...unread.map(
      ([why, theirs]) =>
        `  ${why}: ${String(theirs.length)}, such as ${theirs.slice(0, 3).join(', ')}`,
    ),
  ].join('\n');
}

/** What a folder's sites on job systems have at a time, each as an employer's own careers site. */
export const onSystems = (folder: string, now: number): EmployerJobs[] =>
  [...readSites(folder)].flatMap(([name, site]) => {
    const jobs = now - site.readAt > KEPT_FOR ? [] : jobsOf(site);
    const company = site.company ?? shownName(name.split('.')[0] ?? name);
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
