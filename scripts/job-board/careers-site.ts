import type { BoardJob } from '../../src/job-board/job';
import { isSoftware } from '../../src/job-board/software';
import { OUT_OF_TIME, type Ask } from './ask';
import { workedOut } from './collect';
import { namedInList } from './company';
import { jobOnPage } from './job-page';
import type { Rules } from './robots';
import { likeliest, nameIn, shapeOf, softwareAmong } from './site-pages';
import { readSitemap } from './sitemap';

/*
 * One employer's own careers site. It lists its pages for search engines, and says what a job is in
 * the job's own page, the same way as all the others do. So it's read as a search engine reads it:
 * its sitemaps, then the pages whose addresses say they're software jobs, each once. What they said
 * is kept, so the next time there's only what's new to ask for.
 */

const DAY = 24 * 60 * 60 * 1000;

/** The most sitemaps a site is asked for in a run, and the most pages. */
const MOST_FILES = 16;
const MOST_PAGES = 150;
/** How long a run spends waiting on one site, at the pause it asks for between two requests. */
const LONGEST = 20 * 60 * 1000;

/** How long before a job's page is read again, for what may have changed on it. */
const JOB_LASTS = 14 * DAY;
/** How long before a page that isn't a software job's is looked at again. */
const OTHER_LASTS = 30 * DAY;
/** How many pages of one kind are tried before none of that kind is taken for a job's. */
const ENOUGH_OTHERS = 5;
/** How many of its pages in a row can be refused before a site is left for the run. */
const ENOUGH_REFUSED = 3;

/** The longest address the extension keeps a job by. */
const LONGEST_ADDRESS = 2000;

/** A job as it's kept between runs. */
interface Kept {
  company: string;
  job: BoardJob;
  /** When its page was last read. */
  readAt: number;
  /** When its page says it closes. */
  until?: number;
}

/** What's kept of a site. */
export interface Site {
  /** The host its pages are on: the one it's known by, or that with its "www." or without. */
  host?: string;
  /** When its list was last read, and when that was last tried. */
  readAt: number;
  triedAt: number;
  /** Its software jobs, by where each is on the site: "jobs/1-harbour-pilot". */
  jobs: Record<string, Kept>;
  /** Its pages that look like a software job's and aren't, and when that was seen. */
  others: Record<string, number>;
  /** Whether there were more pages to read than there was time for. */
  more?: true;
}

/** Why something of a site isn't known. */
export interface Unread {
  why: string;
}

/** The pages a site lists, and whether that's all of them. */
async function listOf(
  site: string,
  { sitemaps, mayAsk, gap }: Rules,
  ask: Ask,
): Promise<{ pages: string[]; whole: boolean } | Unread> {
  let toRead = likeliest(sitemaps.length > 0 ? sitemaps : [`${site}/sitemap.xml`], site);
  const read = new Set<string>();
  const pages = new Set<string>();
  let why = 'no list of its pages';
  let missed = 0;
  while (read.size < MOST_FILES) {
    const file = toRead.shift();
    if (file === undefined) break;
    if (read.has(file) || (new URL(file).origin === site && !mayAsk(file))) continue;
    read.add(file);
    const answer = await ask(file, 'file', gap);
    const list = answer.kind === 'answered' ? readSitemap(String(answer.data)) : undefined;
    if (list === undefined) {
      missed += 1;
      if (answer.kind === 'failed') ({ why } = answer);
    } else if (list.kind === 'index') {
      toRead = likeliest([...toRead, ...list.files], site);
    } else if (list.kind === 'pages') {
      for (const page of list.pages) {
        // Either way of writing it goes to the same page.
        const address = page.replace(/^http:/, 'https:');
        if (new URL(address).origin === site && mayAsk(address)) pages.add(address);
      }
    }
  }
  if (pages.size === 0) return { why };
  return { pages: [...pages], whole: missed === 0 && toRead.length === 0 };
}

/** What a page of a site says, as it's kept: none where it isn't a software job's, or is closed. */
function keptFrom(page: string, name: string, now: number): Omit<Kept, 'readAt'> | undefined {
  const { listed, company: said, until } = jobOnPage(page) ?? {};
  if (listed === undefined || !isSoftware(listed.title)) return undefined;
  if (until !== undefined && until <= now) return undefined;
  const company = namedInList({ name: said });
  if (company === undefined) return undefined;
  // Copied out: words cut from a page keep all of it.
  const job = structuredClone(workedOut({ ...listed, job: name }, company));
  return { company, job, ...(until !== undefined && { until }) };
}

/** Which kinds of a site's pages have been a job's, by how their addresses are written. */
class Kinds {
  #jobs = new Set<string>();
  #others = new Map<string, number>();

  constructor(jobs: Iterable<string>, others: Iterable<string>) {
    for (const address of jobs) this.isJob(address);
    for (const address of others) this.isOther(address);
  }

  isJob(address: string): void {
    this.#jobs.add(shapeOf(address));
  }

  isOther(address: string): void {
    const shape = shapeOf(address);
    this.#others.set(shape, (this.#others.get(shape) ?? 0) + 1);
  }

  /** Whether enough like it were tried, and none was a job's. */
  isNone(address: string): boolean {
    const shape = shapeOf(address);
    return !this.#jobs.has(shape) && (this.#others.get(shape) ?? 0) >= ENOUGH_OTHERS;
  }
}

/** What a site has now, by its origin, from what it had the last time. */
export async function readSite(
  site: string,
  rules: Rules,
  last: Site,
  ask: Ask,
  now: number,
): Promise<Site | Unread> {
  const list = await listOf(site, rules, ask);
  if ('why' in list) return list;
  const isKnown = (name: string) =>
    Object.hasOwn(last.jobs, name) || Object.hasOwn(last.others, name);
  const pages = softwareAmong(list.pages, isKnown);
  const there = new Set(pages.map(nameIn));
  const jobs = new Map(
    Object.entries(last.jobs).filter(
      ([name, { until = Infinity }]) => until > now && (there.has(name) || !list.whole),
    ),
  );
  const others = new Map(
    Object.entries(last.others).filter(([, seenAt]) => now - seenAt < OTHER_LASTS),
  );
  const at = (name: string) => `${site}/${name}`;
  const kinds = new Kinds([...jobs.keys()].map(at), [...others.keys()].map(at));

  const { host } = new URL(site);
  const readAt = (address: string) => jobs.get(nameIn(address))?.readAt ?? 0;
  const toRead = pages
    .filter((address) => address.length <= LONGEST_ADDRESS)
    .filter((address) => !others.has(nameIn(address)) && now - readAt(address) >= JOB_LASTS)
    .sort((a, b) => readAt(a) - readAt(b));
  const most = Math.min(MOST_PAGES, Math.floor(LONGEST / (rules.gap ?? 1)));
  /** One job's two pages, where a site has one for each of its languages, say the same. */
  const said = ({ title, places }: BoardJob) => JSON.stringify([title, places]);
  const bySaid = new Map([...jobs].map(([name, { job }]) => [said(job), name]));
  let asked = 0;
  let refused = 0;
  let more = false;
  for (const address of toRead) {
    if (kinds.isNone(address)) continue;
    if (refused >= ENOUGH_REFUSED) break;
    const answer = asked < most ? await ask(address, 'page', rules.gap) : undefined;
    if (answer === undefined || (answer.kind === 'failed' && answer.why === OUT_OF_TIME)) {
      more = true;
      break;
    }
    asked += 1;
    if (answer.kind === 'failed') {
      refused += 1;
      continue;
    }
    refused = 0;

    const name = nameIn(address);
    const kept = answer.kind === 'answered' ? keptFrom(String(answer.data), name, now) : undefined;
    if (kept === undefined) kinds.isOther(address);
    else kinds.isJob(address);
    const twin = kept && bySaid.get(said(kept.job));
    if (kept === undefined || (twin !== undefined && twin !== name)) {
      jobs.delete(name);
      others.set(name, now);
      continue;
    }
    const foundAt = jobs.get(name)?.job.foundAt ?? now;
    jobs.set(name, { ...kept, job: { ...kept.job, foundAt }, readAt: now });
    bySaid.set(said(kept.job), name);
  }
  return {
    host,
    readAt: now,
    triedAt: now,
    jobs: Object.fromEntries(jobs),
    others: Object.fromEntries(others),
    ...(more && { more }),
  };
}
