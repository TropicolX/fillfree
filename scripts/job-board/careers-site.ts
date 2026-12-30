import type { BoardJob } from '../../src/job-board/job';
import { isForClient } from './agency';
import { GIVEN_UP, wasAsked, type Ask } from './ask';
import { workedOut } from './collect';
import { namedInList } from './company';
import { jobOnPage, type JobPage } from './job-page';
import type { Rules } from './robots';
import { jobsAmong, likeliest, nameIn, shapeOf } from './site-pages';
import { readSitemap } from './sitemap';

/*
 * One employer's own careers site. It lists its pages for search engines, and says what a job is in
 * the job's own page, the same way as all the others do. So it's read as a search engine reads it:
 * its sitemaps, then the pages whose addresses say they're jobs, each once. What they said is kept,
 * so the next time there's only what's new to ask for.
 */

const DAY = 24 * 60 * 60 * 1000;

/** The most sitemaps a site is asked for in a run, and the most pages. */
const MOST_FILES = 16;
const MOST_PAGES = 500;
/** The most sitemaps kept for the runs after, where there are more than that. */
const MOST_LEFT = 500;
/** How long a run spends on one site, the half of it at most on its sitemaps. */
const LONGEST = 20 * 60 * 1000;

/** How long before a job's page is read again, for what may have changed on it. */
const JOB_LASTS = 14 * DAY;
/** How long a job is kept where its page can't be read again. */
const GIVEN_UP_AFTER = 30 * DAY;
/** How long before a page with no job to keep is looked at again. */
const OTHER_LASTS = 30 * DAY;
/**
 * When what SAP's sites leave out of a job's marks was first read, its title, place and whose it is,
 * and how those write the address of its page. One that had no job to keep before then is read again.
 */
export const FILLED_IN_FROM = Date.parse('2026-12-30T04:00:00Z');
const IS_SAPS = /(?:^|\/)job\/[^/]+\/\d{5,}(?:-[a-z]{2}_[A-Z]{2})?\/?$/;
const isToReadAnew = (name: string, { was, seenAt }: Other): boolean =>
  (was === 'no job' || was === 'not one to keep') && seenAt < FILLED_IN_FROM && IS_SAPS.test(name);
/** How many pages of one kind are tried in a run, where none is a job's, before the rest wait. */
const ENOUGH_OTHERS = 5;
/** How many pages in a row can have no job, of whatever kinds, before the rest wait. */
const ENOUGH_IN_VAIN = 40;
/** How many jobs in a row can say nothing of who's hiring, before that's taken for all of them. */
const ENOUGH_UNNAMED = 10;
/** How many of its pages in a row can be refused before a site is left for the run. */
const ENOUGH_REFUSED = 3;

/** The longest address the extension keeps a job by. */
const LONGEST_ADDRESS = 2000;

/** A job as it's kept between runs. */
export interface Kept {
  company: string;
  job: BoardJob;
  /** When its page was last read. */
  readAt: number;
  /** When its page says it closes. */
  until?: number;
  /** Whether it says it's for a client of whoever wrote it. */
  forClient?: true;
  /** Whether nothing but its page's words told of it, as its title and all. */
  inWords?: true;
}

/** A page that looks like a job's, and had none to keep when it was read. */
interface Other {
  /** When that was. */
  seenAt: number;
  /**
   * Why: it was gone, had no job on it, had one that's closed or doesn't say whose it is, or was
   * another page of one. None on those from when only software jobs were kept, which may be jobs.
   */
  was?: 'gone' | 'no job' | 'not one to keep' | 'the same';
  /** The job it says the same as, by its name, where it's another page of one. */
  of?: string;
}

/** What's kept of a site. */
export interface Site {
  /** The host its pages are on: the one it's known by, or that with its "www." or without. */
  host?: string;
  /** When its list was last read, and when that was last tried. */
  readAt: number;
  triedAt: number;
  /** Its jobs, by where each is on the site: "jobs/1-harbour-pilot". */
  jobs: Record<string, Kept>;
  /** Its other pages that were read, by the same. */
  others: Record<string, Other>;
  /** Its pages that refused when they were last asked for, and when. */
  refused: Record<string, number>;
  /** Its lists there was no time for, in the order they're to be read. */
  lists?: string[];
  /** Whether there are pages to read that there was no time for. */
  more?: true;
  /** Whether there are any it was never asked for: for want of time, or as it began to refuse. */
  unasked?: true;
}

/** Why something of a site isn't known. */
export interface Unread {
  why: string;
  /** Its lists there was no time for, where all those there was time for failed: often none. */
  lists?: string[];
}
/** Why a site isn't read whose jobs' pages never say who's hiring: a job can't be kept without. */
export const NOBODY_NAMED = 'its jobs don’t say who’s hiring';

/**
 * The pages a site lists, whether that's all of them, and the lists there was no time for. Those
 * left by the run before take turns with the likeliest, so that every list is read in the end.
 */
async function listOf(
  site: string,
  { sitemaps, mayAsk, gap }: Rules,
  lastLeft: readonly string[],
  ask: Ask,
  until: number,
): Promise<{ pages: string[]; whole: boolean; left: string[] } | Unread> {
  let toRead = likeliest(sitemaps.length > 0 ? sitemaps : [`${site}/sitemap.xml`], site);
  let left = [...lastLeft];
  const read = new Set<string>();
  const isToRead = (file: string) =>
    !read.has(file) && (new URL(file).origin !== site || mayAsk(file));
  const pages = new Set<string>();
  let why = 'no list of its pages';
  let missed = 0;
  while (read.size < MOST_FILES) {
    left = left.filter(isToRead);
    toRead = toRead.filter(isToRead);
    const file = (read.size % 2 === 0 ? left[0] : toRead[0]) ?? toRead[0] ?? left[0];
    if (file === undefined) break;
    // Asked for again and again, a few that always fail would have the host given up on.
    const once = pages.size > 0 || new Set([...left, ...toRead]).size > 1;
    const answer = await ask(file, 'file', { gap, until, once });
    if (!wasAsked(answer)) {
      // Why one before it failed says more of the site.
      if (answer.kind === 'failed' && read.size === 0) ({ why } = answer);
      break;
    }
    read.add(file);
    const list = answer.kind === 'answered' ? readSitemap(String(answer.data)) : undefined;
    if (list === undefined) {
      missed += 1;
      if (answer.kind === 'failed') ({ why } = answer);
    } else if (list.kind === 'index') {
      toRead = likeliest([...toRead, ...list.files], site);
    } else {
      for (const page of list.pages) {
        // Either way of writing it goes to the same page.
        const address = page.replace(/^http:/, 'https:');
        if (new URL(address).origin === site && mayAsk(address)) pages.add(address);
      }
    }
  }
  left = [...new Set([...left, ...toRead])].filter(isToRead).slice(0, MOST_LEFT);
  // Where some were read and have no pages, those after them are still to be gone on with.
  if (pages.size === 0 && (left.length === 0 || missed === read.size)) {
    return { why, ...(read.size > 0 && { lists: left }) };
  }
  return { pages: [...pages], whole: missed === 0 && left.length === 0, left };
}

/** What a job's page says, as it's kept: none where it's closed. */
export function keptFrom(
  { listed, regions, until }: JobPage,
  company: string,
  name: string,
  now: number,
): Omit<Kept, 'readAt'> | undefined {
  if (until !== undefined && until <= now) return undefined;
  // Copied out: words cut from a page keep all of it.
  const where = regions && { regions };
  const job = structuredClone({ ...workedOut({ ...listed, job: name }, company), ...where });
  return {
    company,
    job,
    ...(until !== undefined && { until }),
    ...(isForClient(listed.posting ?? []) && { forClient: true }),
  };
}

/** Which kinds of a site's pages are jobs', by how their addresses are written. */
class Kinds {
  /** How the addresses of its jobs are written. */
  readonly jobs = new Set<string>();
  #others = new Map<string, number>();

  isJob(address: string): void {
    this.jobs.add(shapeOf(address));
  }

  isOther(address: string): void {
    const shape = shapeOf(address);
    this.#others.set(shape, (this.#others.get(shape) ?? 0) + 1);
  }

  /** Whether enough like it were tried, and none was a job's. */
  isNone(address: string): boolean {
    const shape = shapeOf(address);
    return !this.jobs.has(shape) && (this.#others.get(shape) ?? 0) >= ENOUGH_OTHERS;
  }
}

/** What a job's page says that tells it from another, where a site has one for each language. */
const saidBy = ({ title, places, countries }: BoardJob) =>
  JSON.stringify([title, places, countries]);

/** What's known of a site's pages as a run goes on. */
class Known {
  readonly jobs: Map<string, Kept>;
  readonly others: Map<string, Other>;
  readonly refused: Map<string, number>;
  /** Whether a page put aside for a job is to be read after all, as the job has changed or gone. */
  toReadAgain = false;
  #bySaid = new Map<string, string>();

  constructor(
    last: Site,
    listed: ReadonlySet<string>,
    mayStay: (name: string) => boolean,
    now: number,
  ) {
    /** What came of a page is remembered while it's listed, so that the others get their turn. */
    const isRemembered = (name: string, since: number) =>
      listed.has(name) || now - since < OTHER_LASTS;
    this.jobs = new Map(
      Object.entries(last.jobs).filter(
        ([name, { until = Infinity }]) => until > now && mayStay(name),
      ),
    );
    this.others = new Map(
      Object.entries(last.others).filter(
        ([name, other]) =>
          other.was !== undefined &&
          !isToReadAnew(name, other) &&
          isRemembered(name, other.seenAt) &&
          (other.of === undefined || this.jobs.has(other.of)),
      ),
    );
    this.refused = new Map(
      Object.entries(last.refused).filter(([name, refusedAt]) => isRemembered(name, refusedAt)),
    );
    for (const [name, { job }] of this.jobs) this.#bySaid.set(saidBy(job), name);
  }

  /** Whether it's so long since a job was read that it may have closed since. */
  isStale(name: string, now: number): boolean {
    const { readAt = now } = this.jobs.get(name) ?? {};
    return now - readAt >= GIVEN_UP_AFTER;
  }

  /** When a page was last asked for, whatever came of it: 0 where it never was. */
  askedAt(name: string): number {
    const { readAt = 0 } = this.jobs.get(name) ?? {};
    const { seenAt = 0 } = this.others.get(name) ?? {};
    return Math.max(readAt, seenAt, this.refused.get(name) ?? 0);
  }

  /** Whether it's long enough since a page was read. */
  isDue(name: string, now: number): boolean {
    const { readAt = 0 } = this.jobs.get(name) ?? {};
    const { seenAt = 0 } = this.others.get(name) ?? {};
    return now - readAt >= JOB_LASTS && now - seenAt >= OTHER_LASTS;
  }

  /** The job that says the same as this one, on another page. */
  sameAs(name: string, job: BoardJob): string | undefined {
    const same = this.#bySaid.get(saidBy(job));
    return same === name ? undefined : same;
  }

  keep(name: string, kept: Kept): void {
    const says = saidBy(kept.job);
    this.#unsay(name, says);
    this.jobs.set(name, kept);
    this.others.delete(name);
    this.#bySaid.set(says, name);
  }

  drop(name: string): void {
    this.#unsay(name);
    this.jobs.delete(name);
  }

  /** Puts a page aside, with its job where it was one's. */
  setAside(name: string, other: Other): void {
    this.drop(name);
    this.others.set(name, other);
  }

  /** Forgets what a job said, where it says something else now, and which pages said the same. */
  #unsay(name: string, now?: string): void {
    const last = this.jobs.get(name);
    if (last === undefined || saidBy(last.job) === now) return;
    this.#bySaid.delete(saidBy(last.job));
    for (const [other, { of }] of this.others) {
      if (of === name) this.toReadAgain = this.others.delete(other);
    }
  }
}

/** Two lists as one, each having every other turn for as long as both last. */
const inTurns = <T>(some: readonly T[], others: readonly T[]): T[] => [
  ...some.flatMap((one, i) => [one, ...others.slice(i, i + 1)]),
  ...others.slice(some.length),
];

/** What's to be known of a site to read it: its rules, and how its jobs' pages were once written. */
export interface Guide extends Rules {
  shapes?: readonly string[];
}

/** What a site has now, by its origin, from what it had the last time. */
export async function readSite(
  site: string,
  { shapes = [], ...rules }: Guide,
  last: Site,
  ask: Ask,
  now: number,
): Promise<Site | Unread> {
  const { gap = 0 } = rules;
  if (gap > LONGEST / 2) return { why: 'it asks for longer pauses than there’s time for' };
  const began = Date.now();
  const list = await listOf(site, rules, last.lists ?? [], ask, began + LONGEST / 2);
  if ('why' in list) return list;
  const wasThere = (name: string) =>
    Object.hasOwn(last.jobs, name) ||
    (Object.hasOwn(last.others, name) && last.others[name]?.was !== 'gone');
  /** A page that's gone can still be listed, beside the same job's in another language. */
  const isGone = (address: string) => {
    const other = last.others[nameIn(address)];
    return other?.was === 'gone' && now - other.seenAt < OTHER_LASTS;
  };
  const at = (name: string) => `${site}/${name}`;
  /** Its jobs' pages may be in a list that wasn't read, and the same in another language in one. */
  const still = Object.entries(list.whole ? {} : last.jobs)
    .filter(([, { until = Infinity }]) => until > now)
    .map(([name]) => at(name))
    .filter(rules.mayAsk);
  const there = [...list.pages, ...still].filter((address) => !isGone(address));
  const kinds = new Kinds();
  for (const name of Object.keys(last.jobs)) kinds.isJob(at(name));
  const pages = jobsAmong(there, {
    isKnown: wasThere,
    hasRefused: (name) => Object.hasOwn(last.refused, name),
    shapes: kinds.jobs.union(new Set(shapes)),
  });
  const listed = new Set(pages.map(nameIn));
  /** One that isn't listed may be in a list that couldn't be read, if it can still be asked for. */
  const mayStay = (name: string) => listed.has(name) || (!list.whole && rules.mayAsk(at(name)));
  const known = new Known(last, listed, mayStay, now);

  const unlisted = [...known.jobs.keys()].filter((name) => !listed.has(name)).map(at);
  // From the one it's longest since, so each gets its turn, however many refuse or have no job.
  const due = [...pages, ...unlisted]
    .filter((address) => address.length <= LONGEST_ADDRESS)
    .filter((address) => known.isDue(nameIn(address), now))
    .sort((a, b) => known.askedAt(nameIn(a)) - known.askedAt(nameIn(b)));
  // The jobs that are given up on otherwise can't wait for theirs, nor all go before the others.
  const isStale = (address: string) => known.isStale(nameIn(address), now);
  const toRead = inTurns(
    due.filter(isStale),
    due.filter((address) => !isStale(address)),
  );
  const within = { gap, until: began + LONGEST };
  let left = MOST_PAGES;
  let refused = 0;
  let unnamed = 0;
  let inVain = 0;
  let more = false;
  for (const address of toRead) {
    if (kinds.isNone(address)) continue;
    if (inVain >= ENOUGH_IN_VAIN) break;
    if (refused >= ENOUGH_REFUSED) break;
    const answer = left > 0 ? await ask(address, 'page', within) : undefined;
    if (answer === undefined || !wasAsked(answer)) {
      const isLeftAlone = answer?.kind === 'failed' && answer.why === GIVEN_UP;
      // Once some of its pages refused, that's one more way for the site to refuse.
      more = !isLeftAlone || refused === 0;
      break;
    }
    left -= 1;
    const name = nameIn(address);
    if (answer.kind === 'failed') {
      refused += 1;
      known.refused.set(name, now);
      continue;
    }
    refused = 0;
    known.refused.delete(name);
    if (answer.kind !== 'answered') {
      known.setAside(name, { seenAt: now, was: 'gone' });
      continue;
    }

    const said = jobOnPage(String(answer.data), address);
    if (said === undefined) {
      // A closed job's can lead to the site's search page, and not say that it's gone.
      const isGone = answer.from !== undefined && shapeOf(answer.from) !== shapeOf(address);
      if (!isGone) kinds.isOther(address);
      inVain += 1;
      known.setAside(name, { seenAt: now, was: isGone ? 'gone' : 'no job' });
      continue;
    }
    inVain = 0;
    kinds.isJob(address);
    const company = namedInList({ name: said.company });
    unnamed = company === undefined ? unnamed + 1 : 0;
    if (unnamed >= ENOUGH_UNNAMED && known.jobs.size === 0) return { why: NOBODY_NAMED };
    const kept = company === undefined ? undefined : keptFrom(said, company, name, now);
    const of = kept && known.sameAs(name, kept.job);
    if (kept === undefined || of !== undefined) {
      const was = of === undefined ? 'not one to keep' : 'the same';
      known.setAside(name, { seenAt: now, was, ...(of !== undefined && { of }) });
      continue;
    }
    const foundAt = known.jobs.get(name)?.job.foundAt ?? now;
    known.keep(name, { ...kept, job: { ...kept.job, foundAt }, readAt: now });
  }
  const isUnasked = (address: string) =>
    known.askedAt(nameIn(address)) === 0 && !kinds.isNone(address);
  const unasked = toRead.some(isUnasked);
  // Those that wait are read the next time, so only what refuses is given up on then.
  const wait = more || inVain >= ENOUGH_IN_VAIN;
  for (const name of known.jobs.keys()) {
    if (known.isStale(name, now) && (!wait || known.refused.has(name))) known.drop(name);
  }
  return {
    host: new URL(site).host,
    readAt: now,
    triedAt: now,
    jobs: Object.fromEntries(known.jobs),
    others: Object.fromEntries(known.others),
    refused: Object.fromEntries(known.refused),
    ...(list.left.length > 0 && { lists: list.left }),
    ...((more || known.toReadAgain) && { more: true }),
    ...(unasked && { unasked: true }),
  };
}
