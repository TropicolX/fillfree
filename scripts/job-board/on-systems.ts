// Reads the jobs of the employers whose careers sites are on a job system (`systems.ts`).
//
// Run: pnpm jobs:systems <folder>
// The folder holds `on-systems.json`, the sites, which `pnpm jobs:find` makes; those on a
// system that lists everyone's jobs together are in its lists, and those on one whose pages name each
// other (`names`) are found as they're read. What they have is written to
// `systems/` beside it, by site, and read back the next time: a list says what's open and not what it
// asks, so each posting is a request of its own, made once. It asks for two hours at most, those
// with jobs first: the sites it doesn't come to wait for the next run.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shownName } from '../../src/feed/add-employer';
import { BoardEmployer, type BoardJob, type EmployerJobs } from '../../src/job-board/job';
import { isAgencyName, isForClient } from './agency';
import { boardAsker, wasAsked, type Answer, type Ask } from './ask';
import { KEPT_FOR, workedOut } from './collect';
import { readEntries, writeEntries } from './kept-files';
import { readOnSystems } from './known';
import { memorySaid } from './memory';
import { robotsFirst } from './robots-first';
import {
  listsAll,
  nameOn,
  systemOf,
  SYSTEMS,
  type About,
  type InList,
  type Posted,
  type System,
} from './systems';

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
/**
 * How long after a site was last read a job that wasn't there then is as new as when it's found:
 * longer than one with no jobs is left, or its next would never be new.
 */
const NEWS_FOR = QUIET_FOR + DAY;
/** The most postings a site is asked for in a run, so that one with thousands leaves others time. */
const MOST_POSTINGS = 200;

/** A job as it's kept between runs. */
interface Kept {
  /** What its employer's list said of it when its posting was read (`InList`): '' until it is. */
  said: string;
  readAt: number;
  /** None where the posting had none that can be shown. */
  job?: BoardJob;
  /** Whose it is, where its posting says: a group's site can have the jobs of all its companies. */
  company?: string;
  /** Whether it's for a client of theirs, as its posting says. */
  forClient?: true;
}

/** What's kept of a site. */
interface Site {
  /** When its list was last read, and when that was last tried. */
  readAt: number;
  triedAt: number;
  /** Whether it was gone when it was last asked for. */
  gone?: true;
  /** Whether it said then that it's a recruitment agency's. */
  agency?: true;
  /** What its employer is called, once it's been asked. */
  company?: string;
  /** The employer's own website, where its list says it: it may have more of its jobs (`sites.ts`). */
  website?: string;
  /** What its system says of it apart from its list, where its jobs need that, and when that was. */
  about?: About & { readAt: number };
  /** Its jobs, by where each is on the site (`InList`). */
  jobs: Record<string, Kept>;
  /** Whether it has postings that are still to be read. */
  more?: true;
}
const NEW: Site = { readAt: 0, triedAt: 0, jobs: {} };

const at = (folder: string) => join(folder, 'systems');
/** What a folder has of its sites, by what each goes by. Written by this alone. */
const readSites = (folder: string): Map<string, Site> => readEntries(at(folder));

/** The system a site is on, where each there has a list of its own. */
function ownSystemOf(site: string) {
  const system = systemOf(site);
  return system === undefined || listsAll(system) ? undefined : system;
}

const jobsOf = ({ jobs }: Site): BoardJob[] => Object.values(jobs).flatMap(({ job }) => job ?? []);

/** What an employer is called until it's known: "Northwind Freight" for "northwind-freight". */
const calledBy = (site: string): string => shownName(nameOn(site));

/**
 * Whether a site is a recruitment agency's: it says so, or at least half of its jobs are for a client
 * or under an agency's name. Those are others' jobs, as on a careers site of its own (`careers.ts`).
 */
function isAgencys(site: string, { company: its = calledBy(site), jobs, agency }: Site): boolean {
  if (agency === true) return true;
  const all = Object.values(jobs).filter(({ job }) => job !== undefined);
  const others = all.filter(
    ({ company = its, forClient }) => forClient === true || isAgencyName(company),
  );
  return others.length > 0 && others.length >= all.length / 2;
}

/** The jobs of everyone on the systems that list them together. */
interface Together {
  /** By their employers' sites. */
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
    for (const [site, jobs] of read.flatMap((some) => [...(some ?? [])])) {
      lists.set(site, [...(lists.get(site) ?? []), ...jobs]);
    }
  }
  return { lists, unread };
}

/** The sites on the page that a system has to begin from, where its own pages name them. */
async function sitesNamed(ask: Ask): Promise<string[]> {
  const systems = SYSTEMS.flatMap((system) => (listsAll(system) ? [] : (system.names ?? [])));
  const named = await Promise.all(
    systems.map(async ({ from, sitesIn }) => {
      if (from === undefined) return [];
      const answer = await ask(from, 'page');
      return answer.kind === 'answered' ? sitesIn(answer.data) : [];
    }),
  );
  return named.flat();
}

/**
 * The sites to read now: those with jobs, then the rest, each from the longest untried. Where a
 * system's lists show its jobs by themselves, the sites whose list was never read come first.
 */
function dueNow(
  sites: readonly string[],
  known: ReadonlyMap<string, Site>,
  { lists }: Together,
  now: number,
): string[] {
  const lastOf = (site: string) => known.get(site) ?? NEW;
  const hasJobs = (site: string) => jobsOf(lastOf(site)).length > 0;
  const isFirst = (site: string) =>
    lastOf(site).readAt === 0 && ownSystemOf(site)?.listsFirst === true;
  const leftFor = (site: string) => {
    // What it has now is here already, so there's only what's new to ask for.
    if (lists.has(site)) return 0;
    const { gone, agency, more } = lastOf(site);
    if (gone === true || agency === true) return GONE_FOR;
    if (more === true) return 0;
    return hasJobs(site) ? (ownSystemOf(site)?.leftFor ?? LEFT_FOR) : QUIET_FOR;
  };
  return sites
    .filter((site) => now - lastOf(site).triedAt >= leftFor(site))
    .sort(
      (a, b) =>
        Number(isFirst(b)) - Number(isFirst(a)) ||
        Number(hasJobs(b)) - Number(hasJobs(a)) ||
        lastOf(a).triedAt - lastOf(b).triedAt,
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

/** What an employer's list says. */
interface Listed {
  jobs: readonly InList[];
  company?: string;
  website?: string;
}

/** An employer's list as it is now, where it has one of its own: or what came of asking for it. */
async function listOf(
  site: string,
  system: System,
  { together: { lists }, found, ask, now }: Reading,
): Promise<Listed | 'gone' | 'agency' | Unread> {
  if (listsAll(system)) {
    const jobs = lists.get(site);
    return jobs === undefined ? 'gone' : { jobs };
  }
  const { aPage = Infinity } = system;
  const listed = new Map<string, InList>();
  let company: string | undefined;
  let website: string | undefined;
  for (let page = 1; ; page += 1) {
    const answer = await ask(system.listAt(site, page), system.listIs);
    if (answer.kind === 'gone') {
      // Its first page alone can say that the site is.
      return page === 1 ? 'gone' : { why: 'a page of its list is gone', wasTried: true };
    }
    if (answer.kind === 'failed') return { why: answer.why, wasTried: wasAsked(answer) };
    found(system.names?.sitesIn(answer.data) ?? []);
    const whose = system.whoseElse?.(answer.data);
    if (whose !== undefined) return whose;
    const some = system.readList(answer.data, site, now);
    // Without one of its pages, every job on that would look closed.
    if (some === undefined) return { why: 'a list in another shape', wasTried: true };
    company ??= system.companyOn?.(answer.data);
    website ??= system.websiteOn?.(answer.data);
    const before = listed.size;
    for (const one of some) listed.set(one.page, one);
    // A site that gives the same page for every one of them would never come to the last.
    if (some.length < aPage || listed.size === before) {
      return {
        jobs: [...listed.values()],
        ...(company !== undefined && { company }),
        ...(website !== undefined && { website }),
      };
    }
  }
}

/** What a system says of an employer, where that's to be asked for apart from its jobs. */
async function aboutIt(site: string, system: System, ask: Ask): Promise<About | 'gone' | Unread> {
  const address = listsAll(system) ? undefined : system.aboutAt?.(site);
  if (listsAll(system) || address === undefined) return {};
  const answer = await ask(address, system.aboutIs);
  const said = answer.kind === 'answered' ? system.readAbout?.(answer.data) : undefined;
  if (said !== undefined) return said;
  const why = answer.kind === 'failed' ? answer.why : 'nothing says whose it is';
  return { why, wasTried: wasAsked(answer) };
}

/** What reading a site needs from the run it's part of. */
interface Reading {
  together: Together;
  /** The postings that couldn't be read. */
  postings: Reasons;
  /** Takes up the sites that a page names. */
  found: (sites: readonly string[]) => void;
  ask: Ask;
  now: number;
}

/**
 * What's known of a site's employer apart from its jobs, asked for where it isn't: what it's called,
 * or all that its jobs need (`needsAbout`).
 */
async function toldOf(
  site: string,
  system: System,
  last: Site,
  { ask, now }: Reading,
): Promise<Pick<Site, 'company' | 'about'> | 'gone' | Unread> {
  const { company, about } = last;
  const isNeeded = !listsAll(system) && system.needsAbout === true;
  const isKnown = isNeeded
    ? about !== undefined && now - about.readAt < POSTING_LASTS
    : company !== undefined;
  if (isKnown) return last;
  const said = await aboutIt(site, system, ask);
  if (said === 'gone') return said;
  if ('why' in said) return isNeeded && about === undefined ? said : last;
  const name = said.company ?? company;
  return {
    ...(name !== undefined && { company: name }),
    // What the page doesn't say this time is as it was.
    ...(isNeeded && { about: { ...about, ...said, readAt: now } }),
  };
}

/** Where a job is, by its employer: where that is, or near there if it's another company's. */
const placeBy = (about: About | undefined, company: string | undefined) =>
  company === undefined || company === about?.company ? about?.at : about?.around;

/** What a site has now, from what it had the last time. Postings that fail go in `postings`. */
async function readSite(
  site: string,
  system: System,
  last: Site,
  reading: Reading,
): Promise<Site | Unread> {
  const { postings, ask, now } = reading;
  const list = await listOf(site, system, reading);
  if (list === 'gone' || list === 'agency') return { ...NEW, triedAt: now, [list]: true };
  if ('why' in list) return list;
  const { jobs: listed } = list;
  const told = listed.length === 0 ? last : await toldOf(site, system, last, reading);
  if (told === 'gone') return { ...NEW, triedAt: now, gone: true };
  if ('why' in told) return told;
  const { about } = told;
  const website = list.website ?? about?.website;
  let company = list.company ?? told.company;

  // Whether a job that isn't among those is new: all of them were read, and not long before this.
  const tellsNew = last.more !== true && now - last.readAt < NEWS_FOR;

  const jobs: Record<string, Kept> = {};
  const isListAlone = !listsAll(system) && system.listsFirst === true && last.readAt === 0;
  const most = isListAlone ? 0 : MOST_POSTINGS;
  let asked = 0;
  /** How many postings are still to be read. */
  let left = 0;
  /** What came of asking for a job's posting, where its list hasn't it and its turn has come. */
  const postingOf = async ({ page, posting }: InList): Promise<Answer | undefined> => {
    if (posting !== undefined) return { kind: 'answered', data: posting };
    const address = system.postingAt?.(site, page);
    if (address === undefined || asked === most) return undefined;
    asked += 1;
    return ask(address, system.postingIs);
  };
  /** A job as it's to be kept, by its posting, or by its list alone. */
  const shownBy = ({ page, ...one }: InList, said: string, posted: Posted): Kept => {
    const before = last.jobs[page];
    const theirs = posted.company ?? one.company;
    // What its system says of it is its own name, whatever companies the jobs on its list are with.
    company = list.company ?? about?.company ?? theirs ?? company;
    // A page can stop saying when its job was posted, and some never do.
    const foundNew = before === undefined && tellsNew ? now : undefined;
    const postedAt = posted.listed.postedAt ?? before?.job?.postedAt ?? foundNew;
    const listed = {
      ...posted.listed,
      ...placeBy(about, theirs),
      job: page,
      ...(postedAt !== undefined && { postedAt }),
    };
    // Copied out: words cut from a posting keep all of it.
    const job = structuredClone(workedOut(listed, theirs ?? company ?? calledBy(site)));
    return {
      said,
      readAt: now,
      job: { ...job, foundAt: before?.job?.foundAt ?? now },
      ...(theirs !== undefined && { company: theirs }),
      ...(isForClient(listed.posting ?? []) && { forClient: true }),
    };
  };
  /** A job's posting as it is now, or as it was where it can't be read or its turn hasn't come. */
  const keptOf = async (one: InList): Promise<Kept | undefined> => {
    const { page, said } = one;
    const before = last.jobs[page];
    if (before?.said === said && now - before.readAt < POSTING_LASTS) return before;
    const answer = await postingOf(one);
    if (answer === undefined || answer.kind === 'failed') {
      left += 1;
      if (answer !== undefined) note(postings, answer.why, `${site}/${page}`);
      const isRead = before !== undefined && before.said !== '';
      return isRead || one.listed === undefined ? before : shownBy(one, '', { listed: one.listed });
    }
    const posted = answer.kind === 'answered' ? system.readPosting(answer.data, one) : undefined;
    return posted === undefined ? { said, readAt: now } : shownBy(one, said, posted);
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
    ...(website !== undefined && { website }),
    ...(about !== undefined && { about }),
    ...(left > 0 && { more: true }),
  };
}

/** Reads the sites of a folder that are due, and says how it went. */
export async function readSystems(folder: string, asker: Ask, now = Date.now()): Promise<string> {
  const { ask, save } = robotsFirst(asker, folder, 'robots-systems.json', now);
  const kept = readSites(folder);
  const together = await listedTogether(ask);
  const { lists, unread } = together;
  /** Those that stay as they are, as their system's lists can't be read now. */
  const put = [...kept.keys()].filter((site) => unread.has(systemOf(site)?.domain ?? ''));
  const sites = new Set([
    ...readOnSystems(folder),
    ...lists.keys(),
    ...[...kept.keys()].filter((site) => ownSystemOf(site)?.names !== undefined),
    ...(await sitesNamed(ask)),
  ]);
  const listed = sites.union(new Set(put));
  const known = new Map([...kept].filter(([site]) => listed.has(site)));
  const due = dueNow([...sites], known, together, now);
  const waiting = Map.groupBy(due, systemOf);
  const reasons: Reasons = new Map();
  const unreadPostings: Reasons = new Map();
  /** Has those a page names that aren't known yet wait for their turn with the others. */
  const found = (named: readonly string[]) => {
    for (const site of new Set(named).difference(sites)) {
      sites.add(site);
      due.push(site);
      waiting.get(systemOf(site))?.push(site);
    }
  };
  const reading = { together, postings: unreadPostings, found, ask, now };
  let written = Date.now();

  const look = async (site: string, system: System) => {
    const last = known.get(site) ?? NEW;
    // What goes wrong with one site is told as its own reason, and the others are still read.
    const came = await readSite(site, system, last, reading).catch((error: unknown): Unread => ({
      why: String(error),
      wasTried: true,
    }));
    if ('why' in came) {
      note(reasons, came.why, site);
      // One the run had no time for is as due as it was.
      known.set(site, { ...last, triedAt: came.wasTried ? now : last.triedAt });
    } else {
      known.set(site, came);
    }
    if (Date.now() - written < WRITTEN_EVERY) return;
    writeEntries(at(folder), known);
    written = Date.now();
  };
  const work = async (system: System, theirs: string[]) => {
    for (let site = theirs.shift(); site !== undefined; site = theirs.shift()) {
      await look(site, system);
    }
  };
  // Each system's take their own turns, so that none waits for one that's slower.
  await Promise.all(
    [...waiting].flatMap(([system, theirs]) =>
      system === undefined ? [] : Array.from({ length: AT_ONCE }, () => work(system, theirs)),
    ),
  );
  writeEntries(at(folder), known);
  save();

  const all = [...known.values()];
  const agencies = new Set(
    [...known].flatMap(([site, its]) => (isAgencys(site, its) ? [its] : [])),
  );
  const others = all.filter((site) => !agencies.has(site));
  const withJobs = others.map(jobsOf).filter(({ length }) => length > 0);
  const read = due.length - [...reasons.values()].flat().length;
  const postings = all.flatMap(({ jobs }) => Object.values(jobs));
  return [
    `${String(withJobs.flat().length)} jobs on ${String(withJobs.length)} sites on job systems, of ` +
      `${String(sites.size)}: ${String(read)} of the ${String(due.length)} due read`,
    `  ${String(all.filter(({ gone }) => gone === true).length)} are gone, and ` +
      `${String(all.filter(({ more }) => more === true).length)} have postings still to be read; ` +
      `${String(postings.filter(({ job }) => job === undefined).length)} ` +
      'postings have no job in them',
    `  ${String(agencies.size)} are recruitment agencies’, whose ` +
      `${String([...agencies].flatMap(jobsOf).length)} jobs are left out`,
    ...[...unread].map(
      ([domain, reason]) => `  The lists of ${domain} couldn’t be read: ${reason}`,
    ),
    ...toldBy(reasons).map((line) => `  ${line}`),
    // Apart from the sites', which count as read: a system can refuse its postings alone.
    ...toldBy(unreadPostings).map((line) => `  Postings that couldn’t be read: ${line}`),
  ].join('\n');
}

/** The websites of a folder's employers that have jobs on a job system, with what each is called. */
export const websitesOnSystems = (folder: string): [website: string, company: string][] =>
  [...readSites(folder)].flatMap(([site, its]): [string, string][] => {
    const { website, company = calledBy(site) } = its;
    return website === undefined || jobsOf(its).length === 0 ? [] : [[website, company]];
  });

/** What a site on a job system has. */
export interface OnSystem extends EmployerJobs {
  /** Whether its employer has said what it's called, and it isn't by its address. */
  isNamed: boolean;
  /** Whether that's all of its jobs: not while its list, or a posting there, is still to be read. */
  isWhole: boolean;
}

/** Whether a site wasn't read for so long that what it has now can't be said. */
const isLateBy = ({ readAt }: Site, now: number): boolean => now - readAt > KEPT_FOR;

/**
 * Which site a job is shown on, where it's on more than one site's list: a group's has all of its
 * companies' jobs, so it's the shortest of those that were read lately.
 */
function listedOn(sites: ReadonlyMap<string, Site>, now: number) {
  const on = new Map<string, string>();
  const each = [...sites]
    .map(([site, its]) => ({ site, isLate: isLateBy(its, now), pages: Object.keys(its.jobs) }))
    // The one to show it on comes last.
    .sort(
      (a, b) =>
        Number(b.isLate) - Number(a.isLate) ||
        b.pages.length - a.pages.length ||
        (a.site < b.site ? 1 : -1),
    );
  for (const { site, pages } of each) {
    const jobOn = ownSystemOf(site)?.jobOn;
    if (jobOn !== undefined) for (const page of pages) on.set(jobOn(page), site);
  }
  return (site: string, page: string): boolean => {
    const jobOn = ownSystemOf(site)?.jobOn;
    return jobOn === undefined || on.get(jobOn(page)) === site;
  };
}

/**
 * What a folder's sites on job systems have at a time, each as an employer's own careers site, or as
 * that of each company whose jobs it has, or as an employer's on the board that its system is. Those
 * that are gone aren't among them, nor agencies'.
 */
export function onSystems(folder: string, now: number): OnSystem[] {
  const sites = readSites(folder);
  const isOn = listedOn(sites, now);
  return [...new Set([...sites.keys(), ...readOnSystems(folder)])].flatMap((site) => {
    const last = sites.get(site) ?? NEW;
    if (last.gone === true || isAgencys(site, last)) return [];
    const isLate = isLateBy(last, now);
    const all = Object.entries(last.jobs);
    const kept = all.flatMap(([page, its]) => (isOn(site, page) ? [its] : []));
    const isWhole =
      !isLate && last.more !== true && kept.length === all.length && kept.every(({ job }) => job);
    const byCompany = Map.groupBy(kept, ({ company }) => company ?? last.company);
    // One with no jobs is still an employer's.
    if (byCompany.size === 0) byCompany.set(last.company, []);
    const [host, own] = site.split('/');
    const { board } = ownSystemOf(site) ?? {};
    const on = board === undefined ? { board: 'careers', name: host } : { board, name: own };
    return [...byCompany].flatMap(([said, theirs]) => {
      const company = said ?? calledBy(site);
      const employer = BoardEmployer.safeParse({ ...on, company }).data;
      // What one had when it was last read still says whose it is.
      const jobs = isLate ? [] : theirs.flatMap(({ job }) => job ?? []);
      return employer ? [{ employer, isNamed: said !== undefined, jobs, isWhole }] : [];
    });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It holds on-systems.json, and gets systems/.');
    process.exit(2);
  }
  const said = await readSystems(folder, boardAsker(fetch, undefined, Date.now() + LONGEST));
  console.log(`${said}\n  ${memorySaid()}`);
}
