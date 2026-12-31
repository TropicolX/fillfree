// Reads employers' own careers sites for the jobs on them: by the lists they have for search engines
// (`careers-site.ts`), or where those have none, by the links on their pages (`linked-site.ts`).
//
// Run: pnpm jobs:careers <folder> [<share>]
// The folder holds `sites.json`, which `pnpm jobs:sites` makes. What the sites have is written to
// `careers/` beside it, by their hosts, and read back the next time, so only what's new is asked for.
// It asks for two hours at most: the sites it doesn't come to wait for the next run. With a share,
// such as "2-of-4", it reads that part of the sites alone, and writes them to `careers-2-of-4/`, for
// `pnpm jobs:careers-together` to put with the others.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addressesOn } from '../../src/boards/on-page';
import { BoardEmployer, type EmployerJobs } from '../../src/job-board/job';
import { packOf } from '../../src/job-board/word-index';
import { matchOf } from '../../src/jobs/match';
import { isForOthers } from './agency';
import { boardAsker, OUT_OF_TIME, type Answer, type Ask } from './ask';
import { careersAt, domainOf, isIn, ON_SITES, shareNamed, type Share } from './careers-shares';
import {
  FILLED_IN_FROM,
  NOBODY_NAMED,
  readSite,
  type Guide,
  type Site,
  type Unread,
} from './careers-site';
import { KEPT_FOR } from './collect';
import { whoseAre } from './crawl';
import { readTowns } from './gazetteer';
import { bare } from './hosts';
import { readEntries, writeEntries } from './kept-files';
import { readTitles } from './known-titles';
import { isAskedInPart, readLinked, type Linked, type Telling } from './linked-site';
import { memorySaid } from './memory';
import { readLinks, writeLinks } from './page-links';
import { rulesIn, type Rules } from './robots';
import { isOneEmployers, READ_AS_ANY, readSites } from './sites';
import { SYSTEMS } from './systems';
import { nobodysOn, ownerOf } from './whose-site';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** How long a run goes on asking. */
const LONGEST = 2 * HOUR;
/**
 * How many sites are read at once. Each is asked for one page at a time and seconds apart, so one
 * takes a minute or so, nearly all of it waiting: what they need of the machine is little.
 */
const AT_ONCE = 240;
/** How often what's been found is written, in case the run is cut short: it can take seconds. */
const WRITTEN_EVERY = 10 * 60 * 1000;

/** How long a site is left before it's read again: with jobs, and with none. */
const LEFT_FOR = 10 * HOUR;
const QUIET_FOR = 6 * DAY;
/** And one whose jobs are other companies': it may have changed, but hardly ever does. */
const OTHERS_FOR = 90 * DAY;

/**
 * Raised by one where a front page tells more than it did of whose the site's jobs are: each is
 * looked at again then.
 */
export const LOOK = 2;

/** How many jobs it takes to tell whose they are, where there are pages still to read. */
const ENOUGH_TO_TELL = 10;

/**
 * Sites whose terms of use, read in December 2026, keep programs out of them or their jobs from being
 * listed elsewhere, by their domains. Some are job systems', with a site there for each employer.
 */
const LEFT_OUT = [
  'adp.com',
  'amazon.jobs',
  'apple.com',
  'arbys.com',
  'bcg.com',
  'breezy.hr',
  'buffalowildwings.com',
  'canadapost.ca',
  'careerist.ru',
  'careers-page.com',
  'careers.microsoft.com',
  'citi.com',
  'comeet.co',
  'comeet.com',
  'csod.com',
  'dejobs.org',
  'dover.com',
  'epreselec.com',
  'factorialhr.com',
  'ford.com',
  'fortive.com',
  'governmentjobs.com',
  'headhunter.ge',
  'headhunter.kg',
  'hh.kz',
  'hh.md',
  'hh.ru',
  'hh.uz',
  'hh1.az',
  'hibob.com',
  'hp.com',
  'icims.com',
  'indeed.com',
  'infojobs.net',
  'insight.com',
  'jobvite.com',
  'join.com',
  'joinhandshake.com',
  'kula.ai',
  'lockheedmartinjobs.com',
  'manatal.com',
  'metacareers.com',
  'morganstanley.com',
  'nvidia.com',
  'oraclecloud.com',
  'panerabread.com',
  'paycom.com',
  'paycomonline.net',
  'peopleadmin.com',
  'powerschool.com',
  'rabota.by',
  'recruitingbypaycor.com',
  'rippling-ats.com',
  'rippling.com',
  'schooljobs.com',
  'selectminds.com',
  'starbucks.com',
  'taleo.net',
  'tjx.com',
  'welcomekit.co',
  'workbrightats.com',
];
/**
 * Where a site builder puts what isn't on a domain of its own yet: templates to buy, with made-up
 * jobs on their careers pages, and the odd draft of a site that's up elsewhere.
 */
const TRIED_OUT = ['framer.ai', 'framer.app', 'framer.media', 'framer.website', 'webflow.io'];
/** Whether a host is on one of these domains. */
const isOn = (host: string, domains: readonly string[]) =>
  domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
/** Whether a site's terms keep programs out of it. */
export const keepsOut = (host: string) => isOn(host, LEFT_OUT);
/**
 * Whether a site is one of those, has only a template on it, or is on a job system whose sites are
 * read by its own lists.
 */
export const isLeftOut = (host: string) =>
  isOn(host, [...LEFT_OUT, ...TRIED_OUT, ...SYSTEMS.map(({ domain }) => bare(domain))]);

/** What's kept of a site. */
interface Known extends Site {
  /** Whether its jobs are other companies'. */
  whose?: 'others';
  /** What the company goes by on its front page, once that's been looked at. */
  goesBy?: string;
  /** Which `LOOK` its front page was last looked at in. */
  look?: number;
  /** What it has by its own links, where its lists have no job. */
  linked?: Linked;
}
const NEW: Known = { readAt: 0, triedAt: 0, jobs: {}, others: {}, refused: {} };

/** What a folder has of its sites, by their hosts. */
const readKnown = (folder: string): Map<string, Known> => readEntries(careersAt(folder));

const linkedOf = (site: Known | undefined) => Object.values(site?.linked?.jobs ?? {});
const jobsOf = (site: Known | undefined) => [...Object.values(site?.jobs ?? {}), ...linkedOf(site)];
/** Whether there are pages of a site, or lists of them, that there was no time for: jobs, maybe. */
const isInPart = ({ more, lists, linked }: Known) =>
  more === true || lists !== undefined || linked?.more === true;
/** When these were first read by their own links too: before, only what their lists have was found. */
const BY_LINKS_FROM = Date.parse('2026-12-30T03:00:00Z');
/** Whether a site was last tried before then: it may have jobs that nobody looked for. */
const isOldTry = ({ triedAt }: Site) => triedAt < BY_LINKS_FROM;
/** How SAP's sites write the address of a job's page: one read too soon is read again. */
const IS_SAPS = /(?:^|\/)job\/\*\/\*$/;
const isToReadAnew = ({ readAt }: Site, shapes: readonly string[]) =>
  readAt > 0 && readAt < FILLED_IN_FROM && shapes.some((shape) => IS_SAPS.test(shape));

/** The sites to read now: those with jobs, then the rest, each from the longest untried. */
function dueNow(
  hosts: readonly string[],
  found: Readonly<Record<string, readonly string[]>>,
  known: ReadonlyMap<string, Known>,
  now: number,
) {
  const hasJobs = (host: string) => jobsOf(known.get(host)).length > 0;
  const triedAt = (host: string) => known.get(host)?.triedAt ?? 0;
  const leftFor = (host: string) => {
    const site = known.get(host) ?? NEW;
    if (site.whose === 'others') {
      return isToReadAnew(site, found[host] ?? []) ? LEFT_FOR : OTHERS_FOR;
    }
    // One that couldn't be read since waits as long as any, though it has pages left to read.
    if (site.more === true && site.readAt === site.triedAt) return 0;
    return hasJobs(host) || isInPart(site) || isOldTry(site) ? LEFT_FOR : QUIET_FOR;
  };
  return hosts
    .filter((host) => now - triedAt(host) >= leftFor(host))
    .sort((a, b) => Number(hasJobs(b)) - Number(hasJobs(a)) || triedAt(a) - triedAt(b));
}

/** How many sites on one of those job systems are read at once. */
const AT_ONCE_THERE = 3;
/**
 * What a site is read in turn with: those on one domain are likely on one system, so they're read one
 * after another. A job system that's known to be one, with hundreds of employers, has a few turns.
 */
function turnOf(host: string): string {
  const domain = domainOf(host);
  const turn = READ_AS_ANY.includes(domain) ? packOf(host, AT_ONCE_THERE) : 0;
  return `${domain} ${String(turn)}`;
}

/** Whether a site's jobs are on Eightfold's system, whose guard goes by all of its sites at once. */
const isGuarded = ({ sitemaps }: Rules) =>
  sitemaps.some((file) => /\/careers\/sitemap\w*\.xml\?domain=/.test(file));
/** How long to leave between two requests to any of those: it refuses more than two a second. */
const GUARDED_GAP = 3000;

/** Whether the jobs on a site are other companies', by what they say themselves. */
function areOthers(site: Known): boolean {
  const jobs = jobsOf(site);
  const companies = new Map<string, number>();
  for (const { company } of jobs) {
    const name = company.toLowerCase();
    companies.set(name, (companies.get(name) ?? 0) + 1);
  }
  const forClients = jobs.filter(({ forClient }) => forClient === true).length;
  return (
    (forClients > 0 && forClients >= jobs.length / 2) ||
    !isOneEmployers({ jobs: jobs.length, companies })
  );
}

/** A site with what it has by its own links. */
const withLinks = (site: Known, linked: Linked): Known => ({
  ...site,
  linked,
  ...(isAskedInPart(linked) && { unasked: true }),
});

/** What a site has now: by its lists, or where they have no job, by its own links. */
async function readEither(
  site: string,
  rules: Guide,
  last: Known,
  telling: Telling | undefined,
  ask: Ask,
  now: number,
): Promise<Known | Unread> {
  const listed = await readSite(site, rules, last, ask, now);
  // Lists that can't be read now may still have the jobs they had.
  const hasNone =
    'why' in listed
      ? ![NOBODY_NAMED, OUT_OF_TIME].includes(listed.why) && Object.keys(last.jobs).length === 0
      : Object.keys(listed.jobs).length === 0;
  if (telling === undefined || !hasNone) return listed;

  const linked = await readLinked(site, rules, last.linked, telling, ask, now);
  if ('why' in linked) {
    if (linked.why === OUT_OF_TIME) return linked;
    if ('why' in listed || last.linked === undefined) return listed;
    // What it had by its links is as old as it was.
    return withLinks({ ...listed, readAt: last.readAt }, last.linked);
  }
  // One with no list yet to go on from starts anew each time, so it isn't gone on with at once.
  const canGoOn = linked.more === true && Object.keys(linked.on).length > 0;
  if ('why' in listed && linked.more === true && !canGoOn) return listed;
  // What came of its other pages is remembered, as it is where its lists can be read.
  const { others, refused } = last;
  const { host } = new URL(site);
  const { lists = [] } = listed;
  const none: Known = { ...NEW, host, readAt: now, triedAt: now, others, refused };
  const its = 'why' in listed ? { ...none, ...(lists.length > 0 && { lists }) } : listed;
  return { ...withLinks(its, linked), ...(canGoOn && { more: true }) };
}

/**
 * What a site has now, if its jobs are its own: its front page is looked at first, but only where that
 * wasn't yet, or it would tell more now.
 */
async function readOwn(
  site: string,
  rules: Guide,
  last: Known,
  telling: Telling | undefined,
  ask: Ask,
  now: number,
): Promise<Known | Unread> {
  const others: Known = { ...NEW, readAt: now, triedAt: now, whose: 'others' };
  let { goesBy, look } = last;
  let front: Answer | undefined;
  if (look !== LOOK && rules.mayAsk(`${site}/`)) {
    front = await ask(`${site}/`, 'page', { gap: rules.gap });
    if (front.kind === 'failed' && front.why === OUT_OF_TIME) return front;
    const page = front.kind === 'answered' ? String(front.data) : '';
    if (isForOthers(page)) return others;
    if (front.kind !== 'failed') {
      look = LOOK;
      // One that's gone says nothing better. Copied out: words cut from a page keep all of it.
      if (page !== '' || goesBy === undefined) {
        goesBy = structuredClone(ownerOf(new URL(site).host, page));
      }
    }
  }
  /** Its links are read from there on. */
  const askOnce: Ask = (address, ...how) =>
    front !== undefined && address === `${site}/` ? Promise.resolve(front) : ask(address, ...how);
  const came = await readEither(site, rules, last, telling, askOnce, now);
  if ('why' in came) return came.why === NOBODY_NAMED ? others : came;
  // A site of many lists has some left after every run, so only pages left unread put this off.
  const canTell = came.unasked !== true || jobsOf(came).length >= ENOUGH_TO_TELL;
  if (canTell && areOthers(came)) return others;
  return { ...came, ...(goesBy !== undefined && { goesBy }), ...(look !== undefined && { look }) };
}

/** Reads the careers sites of a folder that are due, or a share of them, and says how it went. */
export async function readCareers(
  folder: string,
  ask: Ask,
  now = Date.now(),
  share?: Share,
): Promise<string> {
  if (!existsSync(join(folder, 'sites.json'))) {
    // Going on with none would empty what's kept.
    throw new Error('No sites.json there: pnpm jobs:sites makes it');
  }
  const found = readSites(folder).sites;
  const sites = Object.keys(found).filter(
    (host) => !isLeftOut(host) && (share === undefined || isIn(share, host)),
  );
  const listed = new Set(sites);
  const known = new Map([...readKnown(folder)].filter(([host]) => listed.has(host)));
  const due = dueNow(sites, found, known, now);
  // There are none before a folder's first files.
  const titles = readTitles(folder);
  const telling = titles && { titles, ...readTowns(folder) };
  const reasons = new Map<string, string[]>();
  let written = Date.now();

  // Whose board a site leads to is noted on the way, as many have their jobs there and none here.
  const links = whoseAre(readLinks(careersAt(folder), ON_SITES));
  const asking: Ask = async (address, what, within) => {
    const answer = await ask(address, what, within);
    if (answer.kind !== 'answered') return answer;
    if (answer.from !== undefined) links.add(answer.from);
    if (what === 'page') for (const each of addressesOn(String(answer.data))) links.add(each);
    return answer;
  };

  const save = () => {
    writeEntries(careersAt(folder, share), known);
    writeLinks(careersAt(folder, share), ON_SITES, links.seen());
  };
  const keep = (host: string, came: Known | Unread) => {
    if ('why' in came) {
      reasons.set(came.why, [...(reasons.get(came.why) ?? []), host]);
      const { lists = [], ...last } = known.get(host) ?? NEW;
      const left = came.lists ?? lists;
      // One the run had no time for is as due as it was.
      const triedAt = came.why === OUT_OF_TIME ? last.triedAt : now;
      known.set(host, { ...last, triedAt, ...(left.length > 0 && { lists: left }) });
    } else {
      known.set(host, came);
    }
    if (Date.now() - written < WRITTEN_EVERY) return;
    save();
    written = Date.now();
  };

  /** What goes wrong with one site is told as its own reason, and the others are still read. */
  const orSay = (host: string) => (error: unknown) => {
    keep(host, { why: String(error) });
  };
  /** The sites that share a guard, one after another, while the others go on. */
  let guarded = Promise.resolve();
  const look = async (host: string) => {
    const answer = await asking(`https://${host}/robots.txt`, 'file');
    if (answer.kind === 'failed') {
      keep(host, answer);
      return;
    }
    // Some answer at "www." alone; one that leads to another site has moved there.
    const from = answer.kind === 'answered' ? answer.from : undefined;
    const site = new URL(from ?? `https://${host}`);
    if (bare(site.host) !== bare(host) || site.protocol !== 'https:') {
      keep(host, { why: 'it leads to another site' });
      return;
    }
    const said = answer.kind === 'answered' ? String(answer.data) : '';
    const rules: Guide = { ...rulesIn(said, site.origin), shapes: found[host] ?? [] };
    const last = known.get(host) ?? NEW;
    if (!isGuarded(rules)) {
      keep(host, await readOwn(site.origin, rules, last, telling, asking, now));
      return;
    }
    const slow = { ...rules, gap: Math.max(rules.gap ?? 0, GUARDED_GAP) };
    guarded = guarded
      .then(async () => {
        keep(host, await readOwn(site.origin, slow, last, telling, asking, now));
      })
      .catch(orSay(host));
  };
  const waiting = [...Map.groupBy(due, turnOf).values()];
  const work = async () => {
    for (let theirs = waiting.shift(); theirs !== undefined; theirs = waiting.shift()) {
      for (const host of theirs) await look(host).catch(orSay(host));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  await guarded;
  save();

  const all = [...known.values()];
  const withJobs = all.map(jobsOf).filter(({ length }) => length > 0);
  const byLinks = all.map(linkedOf).filter(({ length }) => length > 0);
  const unread = [...reasons].sort(([, a], [, b]) => b.length - a.length);
  const read = due.length - unread.reduce((sum, [, hosts]) => sum + hosts.length, 0);
  return [
    `${String(withJobs.flat().length)} jobs on ${String(withJobs.length)} careers sites of ` +
      `${String(sites.length)}, ${String(read)} of the ${String(due.length)} due read`,
    `  ${String(all.filter(({ whose }) => whose === 'others').length)} with other companies’ jobs`,
    `  ${String(byLinks.flat().length)} jobs on ${String(byLinks.length)} by their own links`,
    ...unread.map(
      ([why, hosts]) =>
        `  ${why}: ${String(hosts.length)}, such as ${hosts.slice(0, 3).join(', ')}`,
    ),
  ].join('\n');
}

type Kept = Site['jobs'][string];
/** What SAP's sites can have for a company's name: its code there, such as "klpportsP2" or "2027". */
const IS_CODE = /^[a-z][a-z\d]*(?:P\d)?$|^\d+$/;
/** The name of a job's page on one of those: "job/Ystad-Cook/2027/", or "…/2027-en_GB". */
const IS_SAPS_JOB = /(?:^|\/)job\/[^/]+\/\d+(?:-[a-z]{2}_[A-Z]{2})?\/?$/;
/**
 * A site's jobs under their companies' names, by what it's known by: whose the site is, for a job
 * that has a code there, or a name that's nobody's.
 */
function namedOn(known: string, site: Known): Kept[] {
  const host = site.host ?? known;
  const isNobodys = nobodysOn(host);
  const isCode = ([page, { company }]: [string, Kept]) =>
    IS_CODE.test(company) && IS_SAPS_JOB.test(page);
  const { goesBy } = site;
  const its = goesBy === undefined || isNobodys(goesBy) ? ownerOf(host, '') : goesBy;
  return Object.entries({ ...site.jobs, ...site.linked?.jobs }).map((each) =>
    isCode(each) || isNobodys(each[1].company) ? { ...each[1], company: its } : each[1],
  );
}
/** What tells a job from another one on some other site: whose it is, what, and where. */
const toldBy = ({ company, job: { title, places, countries } }: Kept) =>
  JSON.stringify([matchOf({ company, title }), places, countries]);

/** Whether some of a site is still to be read: for want of time, or as it refused. */
const isUnread = (site: Site) =>
  isInPart(site) || site.unasked === true || Object.keys(site.refused).length > 0;

/** What careers sites have, by who's hiring: a site can be for a few brands. */
export interface OnCareers {
  employers: EmployerJobs[];
  /** The companies with a job on a site that isn't all read, or hasn't been for days. */
  unread: string[];
  /** The sites with a job that nothing but words told of: what's called one there may be none. */
  inWords: ReadonlySet<string>;
}

/** What a folder's careers sites have at a time. */
export function onCareers(folder: string, now: number): OnCareers {
  // Each run reads anew which sites to leave out: one read before then is still kept.
  const sites = [...readKnown(folder)].filter(([host]) => !isLeftOut(host));
  const unread = sites
    .filter(([, site]) => now - site.readAt > KEPT_FOR || isUnread(site))
    .flatMap(([known, site]) => namedOn(known, site).map(({ company }) => company));
  /** The jobs on the sites before: an employer can have the same ones on two, one a language. */
  const before = new Set<string>();
  const employers = sites.flatMap(([known, site]) => {
    if (now - site.readAt > KEPT_FOR) return [];
    const isOpen = ({ until = Infinity }: Kept) => until > now;
    const jobs = namedOn(known, site).filter((one) => isOpen(one) && !before.has(toldBy(one)));
    const theirs = [...Map.groupBy(jobs, ({ company }) => company)].flatMap(([company, some]) => {
      const name = site.host ?? known;
      const employer = BoardEmployer.safeParse({ board: 'careers', name, company }).data;
      return employer === undefined ? [] : [{ employer, some }];
    });
    for (const one of theirs.flatMap(({ some }) => some)) before.add(toldBy(one));
    return theirs.map(({ employer, some }) => ({ employer, jobs: some.map(({ job }) => job) }));
  });
  const inWords = new Set(
    sites.flatMap(([known, site]) =>
      linkedOf(site).some((one) => one.inWords === true) ? [site.host ?? known] : [],
    ),
  );
  return { employers, unread, inWords };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, words] = process.argv.slice(2);
  const share = words === undefined ? undefined : shareNamed(words);
  if (folder === undefined || (words !== undefined && share === undefined)) {
    console.error('Which folder, and which share of its sites, as in "jobs 2-of-4"?');
    process.exit(2);
  }
  const ask = boardAsker(fetch, undefined, Date.now() + LONGEST);
  const said = await readCareers(folder, ask, Date.now(), share);
  console.log(`${said}\n  ${memorySaid()}`);
}
