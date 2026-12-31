import { linksOn } from '../../src/boards/on-page';
import { plainWords } from '../../src/feed/plain-words';
import { isJobsHost } from './crawl-pages';
import { bare } from './hosts';
import { isLikeTitle, type Titles } from './known-titles';
import { seenOf } from './page-heading';
import { isInJobs, readable, shapeOf } from './site-pages';

/*
 * The links to an employer's jobs on the pages of its own site that list them. A site writes the
 * addresses of its jobs the one way, so its links are taken or left as sets, by how many of each are
 * like a job's title.
 */

/** A file, which is no page. */
const IS_FILE = /\.(?:pdf|docx?|odt|rtf|png|jpe?g|gif|webp|svg|zip|ics|xml|json|md)$/i;
/** What an address has to say where its visitor came from. */
const IS_TRACK = /^(?:utm_.*|fbclid|gclid)$/i;
/** The page with a job's form, under the job's own: "/jobs/12-night-pilot/apply". */
const ITS_FORM = /\/apply\/?$/i;
/** How many of a set have to be like a title: some of a site's own are known nowhere else. */
const ENOUGH = 0.3;
/** The longest a title is, near enough: words past that tell something of the job. */
const LONGEST = 100;

/** What a page is called in its address, as words: "night pilot" of "/jobs/12-night-pilot.html". */
const calledIn = (address: string): string =>
  (readable(new URL(address).pathname).split('/').findLast(Boolean) ?? '')
    .replace(/\.\w{2,5}$/, '')
    .split(/[-_+\s]+/)
    .filter((word) => !/\d/.test(word))
    .join(' ');

/** A page of a site, and where it is. */
export interface PageOf {
  at: string;
  markup: string;
}

/** The address a link on a page goes to, where that's a page of the same site's, as it's kept. */
function pageOf(at: URL, to: URL): string | undefined {
  if (bare(to.host) !== bare(at.host) || IS_FILE.test(to.pathname)) {
    return undefined;
  }
  // By the host the site is read at, and whole, as a path can start with two slashes.
  const page = new URL(`${at.origin}${to.pathname}${to.search}`);
  for (const name of [...page.searchParams.keys()]) {
    if (IS_TRACK.test(name)) page.searchParams.delete(name);
  }
  return page.href;
}

/** The pages of its site that a page links to where its jobs can be, with what's in each link. */
export function* pagesLinkedOn({ at, markup }: PageOf): Generator<[page: string, inside: string]> {
  const here = new URL(at);
  for (const [to, inside] of linksOn(seenOf(markup), at)) {
    const page = pageOf(here, to);
    if (page !== undefined && (isJobsHost(here.hostname) || isInJobs(page))) yield [page, inside];
  }
}

/**
 * The pages that a site's own lists link to as its jobs, by their addresses. Each has what the links
 * to it say, a piece for every part of them, such as a title and a town.
 */
export function jobLinksOn(lists: readonly PageOf[], titles: Titles): Map<string, string[]> {
  const said = new Map<string, string[]>();
  for (const [page, inside] of lists.flatMap((list) => [...pagesLinkedOn(list)])) {
    const pieces = said.get(page) ?? [];
    said.set(page, pieces);
    for (const piece of inside.split(/<[^<>]*>/)) {
      const words = plainWords(piece);
      if (/\p{L}/u.test(words)) pieces.push(words);
    }
  }
  const isTitled = (page: string) =>
    [calledIn(page), ...(said.get(page) ?? [])].some(
      (words) => words.length <= LONGEST && isLikeTitle(titles, words),
    );
  const sets = [...Map.groupBy(said.keys(), shapeOf).values()];
  const jobs = new Set(
    sets.filter((set) => set.filter(isTitled).length >= ENOUGH * set.length).flat(),
  );
  const isFormOf = (page: string) => {
    const job = page.replace(ITS_FORM, '');
    return job !== page && (jobs.has(job) || jobs.has(`${job}/`));
  };
  return new Map([...said].filter(([page]) => jobs.has(page) && !isFormOf(page)));
}
