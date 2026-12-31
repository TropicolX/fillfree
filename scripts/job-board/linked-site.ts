import { jobsPagesOn } from '../../src/boards/on-page';
import { wasAsked, type Answer, type Ask } from './ask';
import { keptFrom, type Kept, type Unread } from './careers-site';
import { namedInList } from './company';
import type { Towns } from './gazetteer';
import { bare } from './hosts';
import { jobLinksOn, pagesLinkedOn, type PageOf } from './job-links';
import { jobOnPage } from './job-page';
import type { Titles } from './known-titles';
import { jobInWords } from './page-in-words';
import type { Rules } from './robots';
import { jobsAmong, nameIn, shapeOf } from './site-pages';
import { countryOf, ownerOf } from './whose-site';

/*
 * The jobs on an employer's own site that says them to people alone: its lists for search engines
 * don't have them, or their pages have no data. So it's read as a person reads it: from its front
 * page to the pages that list its jobs, and by the links there. A job is open for as long as one of
 * those still links to it.
 */

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

/** How far from the front page its lists are looked for, and how many pages are read that far. */
const DEEPEST = 2;
const MOST_LISTS = 3;
/** Where a site has its jobs whose front page doesn't link to them. */
const USUAL = ['careers', 'jobs'];
/** The most pages that a run opens of those the lists link to, and how long it takes over a site. */
const MOST_PAGES = 100;
const LONGEST = 10 * MINUTE;
/** How many of those in a row can be refused before a site is left for the run. */
const ENOUGH_REFUSED = 3;

/** How long before a page is read again, whether it had a job or not, and its lists looked for. */
const LASTS = 14 * DAY;
/** How long a job is kept whose page can't be read, and a list that can't be, with what it had. */
const GIVEN_UP_AFTER = 30 * DAY;

/** A page of a site that lists jobs. */
interface List {
  /** The pages it links to as jobs', by where each is on the site. */
  pages: string[];
  /** When it was last read. */
  readAt: number;
}

/** What's kept of such a site. */
export interface Linked {
  /** Whose it is. */
  company: string;
  /** Its lists, by where each is on the site: "about/careers". */
  on: Record<string, List>;
  /** When those were last looked for, from its front page on. */
  foundAt: number;
  /** Whether a page on the way there couldn't be read, so there may be others. */
  inPart?: true;
  /** Its jobs, by the same. */
  jobs: Record<string, Kept>;
  /** The pages its lists link to that had no job to keep, and when they were last asked for. */
  others: Record<string, number>;
  /** Whether there are any it wasn't asked for, for want of time. */
  more?: true;
}

/**
 * Whether there are jobs it may have that it was never asked for: for want of time, or as others
 * refused before them. What it has of the rest tells little of whose they are.
 */
export const isAskedInPart = ({ on, jobs, others }: Linked): boolean =>
  Object.values(on).some(({ pages }) =>
    pages.some((name) => !Object.hasOwn(jobs, name) && !Object.hasOwn(others, name)),
  );

/** What tells a job where nothing in a page's data does. */
export interface Telling extends Towns {
  titles: Titles;
}

/** A page of a site that came of asking, where it's still on it. */
function pageOf(site: string, address: string, answer: Answer): PageOf | undefined {
  if (answer.kind !== 'answered') return undefined;
  const { from: at = address } = answer;
  const isThere = bare(new URL(at).host) === bare(new URL(site).host);
  return isThere ? { at, markup: String(answer.data) } : undefined;
}

/** The fewest of some lists, or nearly, that have a link to each of the jobs that any of them has. */
function fewestOf(lists: Linked['on'], isJob: (name: string) => boolean): Linked['on'] {
  const each = Object.entries(lists).map(([name, list]) => ({
    ...{ name, list },
    jobs: new Set(list.pages.filter(isJob)),
  }));
  const mostOf = (left: ReadonlySet<string>) =>
    each.reduce((best, one) =>
      one.jobs.intersection(left).size > best.jobs.intersection(left).size ? one : best,
    );
  const fewest: Linked['on'] = {};
  let left = new Set(each.flatMap(({ jobs }) => [...jobs]));
  while (left.size > 0) {
    const { name, list, jobs } = mostOf(left);
    fewest[name] = list;
    left = left.difference(jobs);
  }
  return fewest;
}

/** A site's lists of its jobs, as far as they could be read. */
interface Lists {
  found: Pick<Linked, 'company' | 'foundAt' | 'inPart'>;
  lists: PageOf[];
  /** The jobs' pages they link to, with what the links say. */
  links: Map<string, string[]>;
  /** What came of each page asked for, as one can be a job's page too. */
  asked: Map<string, Answer>;
}

/** Finds a site's lists: where they were the last time, else from its front page on. */
async function listsOf(
  site: string,
  last: Linked | undefined,
  titles: Titles,
  ask: (address: string) => Promise<Answer | undefined>,
  now: number,
): Promise<Lists | Unread> {
  const asked: Lists['asked'] = new Map();
  const at = (name: string) => `${site}/${name}`;
  const read = async (addresses: readonly string[]): Promise<PageOf[]> => {
    const lists: PageOf[] = [];
    for (const address of addresses) {
      const answer = asked.get(address) ?? (await ask(address));
      if (answer === undefined) continue;
      asked.set(address, answer);
      const page = pageOf(site, address, answer);
      if (page !== undefined) lists.push(page);
    }
    return lists;
  };
  const { company: its = '', foundAt = 0, inPart, more, on = {} } = last ?? {};
  const before = await read(Object.keys(on).map(at));
  const theirs = jobLinksOn(before, titles);
  const were = { company: its, foundAt, ...(inPart && { inPart }) };
  const asBefore = { found: were, lists: before, links: theirs, asked };
  // One with more to read is gone on with first: the way there can be all there's time for.
  const isEnough = inPart !== true || more === true;
  if (isEnough && now - foundAt < LASTS && theirs.size > 0) return asBefore;

  const front = at('');
  const [first] = await read([front]);
  if (first === undefined) {
    if (theirs.size > 0) return asBefore;
    const answer = asked.get(front);
    return { why: answer?.kind === 'failed' ? answer.why : 'its front page isn’t there' };
  }
  const { host, hostname } = new URL(site);
  const isOnSite = (other: string) => bare(other) === bare(hostname);
  const had = new Set([front]);
  const way = [first];
  let from = way;
  for (let depth = 1; depth <= DEEPEST; depth += 1) {
    const linked = from.flatMap((page) => jobsPagesOn(page.markup, page.at, isOnSite));
    const pages = new Set(linked.length === 0 && depth === 1 ? USUAL.map(at) : linked);
    const next = [...pages.difference(had)].slice(0, MOST_LISTS);
    for (const address of next) had.add(address);
    from = await read(next);
    way.push(...from);
  }
  // Copied out: words cut from a page keep all of it.
  const company = structuredClone(ownerOf(host, first.markup));
  const isWhole = [...asked.values()].every(({ kind }) => kind !== 'failed');
  // One that nothing leads to any more isn't a list of what's open, where all of the way was read.
  const lists = isWhole ? way : [...before, ...way];
  const links = jobLinksOn(lists, titles);
  const found = { company, foundAt: now, ...(!isWhole && { inPart: true as const }) };
  return { found, lists, links, asked };
}

/** Jobs with those only words told of under the name that all of the others' data has, if it's one. */
function underOneName(jobs: ReadonlyMap<string, Kept>, company: string) {
  const said = new Set([...jobs.values()].flatMap((job) => (job.inWords ? [] : job.company)));
  const [name = company] = said.size === 1 ? said : [];
  const theirs = [...jobs].map(
    ([at, job]) => [at, job.inWords ? { ...job, company: name } : job] as const,
  );
  return { company: name, jobs: Object.fromEntries(theirs) } satisfies Partial<Linked>;
}

/** What a site has now by its own links, by its origin, from what it had the last time. */
export async function readLinked(
  site: string,
  { mayAsk, gap }: Rules,
  last: Linked | undefined,
  { titles, ...towns }: Telling,
  ask: Ask,
  now: number,
): Promise<Linked | Unread> {
  const within = { gap, until: Date.now() + LONGEST };
  const askFor = (address: string) =>
    mayAsk(address) ? ask(address, 'page', within) : Promise.resolve(undefined);
  const its = await listsOf(site, last, titles, askFor, now);
  if ('why' in its) return its;
  const { found, lists, links, asked } = its;
  const { company } = found;

  const before = new Map(Object.entries(last?.jobs ?? {}));
  const isKnown = (name: string) => before.has(name);
  const pages = jobsAmong([...links.keys()].filter(mayAsk), { isKnown });
  const listed = new Set(pages.map(nameIn));
  /** The lists that couldn't be read, as they were: what they had may be there still. */
  const unread = Object.entries(last?.on ?? {}).filter(
    ([name, { readAt }]) =>
      asked.get(`${site}/${name}`)?.kind === 'failed' && now - readAt < GIVEN_UP_AFTER,
  );
  const held = new Set(unread.flatMap(([, { pages }]) => pages));
  const mayStay = (name: string) => listed.has(name) || held.has(name);
  const others = new Map(Object.entries(last?.others ?? {}).filter(([name]) => mayStay(name)));
  // One whose page hasn't failed since it was read only waits for its turn, however long that takes.
  const isGivenUp = (name: string, readAt: number) =>
    others.has(name) && now - readAt >= GIVEN_UP_AFTER;
  const jobs = new Map(
    [...before].filter(
      ([name, { readAt, until = Infinity }]) =>
        mayStay(name) && until > now && !isGivenUp(name, readAt),
    ),
  );
  const askedAt = (address: string) => {
    const name = nameIn(address);
    return Math.max(jobs.get(name)?.readAt ?? 0, others.get(name) ?? 0);
  };
  const due = pages
    .filter((address) => now - askedAt(address) >= LASTS)
    .sort((one, other) => askedAt(one) - askedAt(other));

  const places = { titles, ...towns, country: countryOf(new URL(site).host) };
  let refused = 0;
  let more = due.length > MOST_PAGES || [...asked.values()].some((answer) => !wasAsked(answer));
  /** Those that may still have a job, so the lists with them are kept too. */
  const untold = new Set(due.map(nameIn));
  for (const address of due.slice(0, MOST_PAGES)) {
    if (refused >= ENOUGH_REFUSED) break;
    const answer = asked.get(address) ?? (await ask(address, 'page', within));
    if (!wasAsked(answer)) {
      more = true;
      break;
    }
    const name = nameIn(address);
    others.set(name, now);
    if (answer.kind === 'failed') {
      refused += 1;
      continue;
    }
    refused = 0;
    untold.delete(name);
    jobs.delete(name);
    const page = pageOf(site, address, answer);
    // A closed job's can lead to the site's list of them.
    if (page === undefined || shapeOf(page.at) !== shapeOf(address)) continue;
    const inData = jobOnPage(page.markup, address);
    const listed = inData?.listed ?? jobInWords(page, links.get(address) ?? [], places);
    if (listed === undefined) continue;
    const theirs = namedInList({ name: inData?.company }) ?? company;
    const kept = keptFrom({ company, ...inData, listed }, theirs, name, now);
    if (kept === undefined) continue;
    others.delete(name);
    const foundAt = before.get(name)?.job.foundAt ?? now;
    const inWords = inData === undefined && { inWords: true as const };
    jobs.set(name, { ...kept, ...inWords, job: { ...kept.job, foundAt }, readAt: now });
  }
  const each = lists.map((list): [string, List] => {
    const on = new Set([...pagesLinkedOn(list)].map(([page]) => nameIn(page)));
    return [nameIn(list.at), { pages: [...on.intersection(listed)], readAt: now }];
  });
  /** Whether one that couldn't be read had a page that no other list links to: it may have moved. */
  const isNeeded = ([, { pages }]: (typeof unread)[number]) =>
    pages.some((name) => !listed.has(name));
  return {
    ...found,
    ...underOneName(jobs, company),
    on: {
      ...Object.fromEntries(unread.filter(isNeeded)),
      ...fewestOf(Object.fromEntries(each), (name) => jobs.has(name) || untold.has(name)),
    },
    others: Object.fromEntries(others),
    ...(more && { more }),
  };
}
