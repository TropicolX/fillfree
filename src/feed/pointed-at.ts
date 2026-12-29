import { employersOn, jobsPagesOn, type OnBoard } from '../boards/on-page';
import { companyAsked } from '../jobs/company-asked';
import { isRequiredSite } from '../permissions/hosts';
import { domainOf, named as isNamed } from '../research/site';
import { Employer, type FeedBoard } from './employer-board';
import { type Found, foundAs, heard, type LookedFor } from './find-employer';

/*
 * An employer found by where someone points: its page on a job board, or the company's own site,
 * which most often leads to one (DESIGN 7, "A company by its name"). A site is read only once the
 * browser lets fillfree, as the person asks, and with no cookies.
 */

/** An employer on one of the boards the feed reads. */
type OnFeedBoard = OnBoard & { board: FeedBoard };

/** Where someone points for a company. */
export type Pointed =
  { is: 'board'; on: OnFeedBoard } | { is: 'site'; address: string; domain: string };

const FEED_BOARDS = new Set<string>(Employer.shape.board.options);
const isRead = (on: OnBoard): on is OnFeedBoard => FEED_BOARDS.has(on.board);

/** The best-known sites with a page for every company, by their name where they've many domains. */
const NOT_THEIRS = new Set([
  ...['linkedin', 'indeed', 'glassdoor', 'google', 'facebook.com', 'instagram.com', 'x.com'],
  ...['twitter.com', 'youtube.com', 'github.com', 'crunchbase.com', 'wikipedia.org'],
  ...['wellfound.com', 'ycombinator.com', 'trustpilot.com'],
]);

/** What a typed address points to, read as https where it has no scheme; nothing for other words. */
export function pointedAt(typed: string): Pointed | undefined {
  const words = typed.trim();
  const address = /^https?:\/\//iu.test(words) ? words : `https://${words}`;
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  // An email address isn't a site's.
  if (url.username !== '') return undefined;
  url.protocol = 'https:';
  // One from the end of a sentence can have its full stop.
  url.hostname = url.hostname.replace(/\.$/u, '');
  const [on] = employersOn(`"${url.href}"`).filter(isRead);
  if (on !== undefined) return { is: 'board', on };
  if (isRequiredSite(url)) return undefined;
  const { name, domain } = domainOf(url.hostname) ?? {};
  if (name === undefined || domain === undefined) return undefined;
  if (NOT_THEIRS.has(name) || NOT_THEIRS.has(domain)) return undefined;
  return { is: 'site', address: url.href, domain };
}

/** How long a page has to come, in milliseconds. */
const PAGE_WAIT = 10_000;
/** How many pages are read at once, and how many links deep from the one they gave. */
const AT_ONCE = 4;
const DEEP = 2;
/** Where a company's jobs often are, tried where its front page links to no such page. */
const USUAL = ['/careers', '/jobs'];
/** How many of the employers a site names are asked for. */
const ASKED_FOR = 3;

/**
 * The first employers a site names that will do (`isTaken`), or nothing where none of it could be
 * read.
 */
async function employersAt(
  { address, domain }: { address: string; domain: string },
  isTaken: (on: OnFeedBoard) => boolean,
  send: typeof fetch,
): Promise<OnFeedBoard[] | undefined> {
  const isOnSite = (host: string) => host === domain || host.endsWith(`.${domain}`);
  /** A page, and where it was in the end. */
  const read = async (page: string) => {
    const answer = await send(page, {
      credentials: 'omit',
      headers: { accept: 'text/html' },
      signal: AbortSignal.timeout(PAGE_WAIT),
    });
    // An answer made here has no address of its own.
    const at = answer.url === '' ? page : answer.url;
    // Some lead straight to their board, whose address says enough.
    if (employersOn(`"${at}"`).some(isRead)) return { at, markup: '' };
    if (!answer.ok || !isOnSite(new URL(at).hostname)) return undefined;
    return { at, markup: await answer.text() };
  };
  const front = new URL('/', address).href;
  const seen = new Set([address, front]);
  let turn = [...seen];
  for (let depth = 0; depth <= DEEP && turn.length > 0; depth += 1) {
    const pages = await Promise.all(turn.map((page) => read(page).catch(() => undefined)));
    const came = pages.filter((page) => page !== undefined);
    // Where neither page they start from comes, no other will.
    if (depth === 0 && came.length === 0) return undefined;
    const employers = employersOn(came.map(({ at, markup }) => `"${at}" ${markup}`).join(' '));
    const taken = employers.filter(isRead).filter(isTaken);
    if (taken.length > 0) return taken;
    const links = came.flatMap(({ at, markup }) => jobsPagesOn(markup, at, isOnSite));
    const usual = USUAL.map((path) => new URL(path, front).href);
    turn = [];
    for (const link of depth === 0 && links.length === 0 ? usual : links) {
      const page = link.replace(/^http:/iu, 'https:');
      if (seen.has(page) || turn.length === AT_ONCE) continue;
      seen.add(page);
      turn.push(page);
    }
  }
  return [];
}

/** A name in one word, as an address or a board spells it. */
const spelled = (name: string) => companyAsked(name).replaceAll(' ', '');
/** The ways a company's own can be spelled: "Harbour & Pilot" is "harbourpilot" too. */
const spellings = (company: string) => {
  const words = companyAsked(company).split(' ');
  return [words, words.filter((word) => word !== 'and')].map((way) => way.join(''));
};

/**
 * Whether two names, each in one word, are much the same. One of a few letters is in many a word,
 * so it's only the same alone, or with a short word such as "get" or "hq".
 */
const isLike = (one: string, other: string) =>
  Math.min(one.length, other.length) > 3
    ? one.includes(other) || other.includes(one)
    : isNamed(one, other) || isNamed(other, one);

/** What says where someone came from, or their language, in an address. */
const SENT = /^(?:utm_|gh_src$|ref$|source$|lang$|locale$)/iu;
/** What a site's own address has beside its domain: the way to its front page, or to its jobs. */
const ITS_OWN = new RegExp(
  `^(?:${[
    ...['', 'www', '[a-z]{2}', '[a-z]{2}[-_][a-z]{2}', 'index', 'home', 'html?', 'php', 'aspx?'],
    ...['about', 'about[-_]?us', 'company', 'team', 'people', 'culture', 'life', 'careers?'],
    ...['jobs?', 'join', 'join[-_]?us', 'work[-_]?with[-_]?us', 'hiring', 'recruiting'],
    ...['vacanc(?:y|ies)', 'openings', '(?:open|current)[-_](?:roles|positions|jobs|openings)'],
    ...[
      'karriere',
      'stellen(?:angebote)?',
      'vacatures',
      'carri(?:e|%c3%a8)res?',
      'emplois?',
      'empleos?',
    ],
  ].join('|')})$`,
  'iu',
);

/**
 * The employer someone points to, called `company`. Where a site names more than one, the ones
 * called as the company is come first, and then the ones named most: the first with jobs is it, or
 * the first there is. One called otherwise will do only on a site that's surely the company's own,
 * by its name or by an address with nothing in it but the way to its jobs: many sites have a page
 * for each of many companies, and jobs of their own. `unread` is where none of the site could be
 * read.
 */
export async function employerPointedAt(
  company: string,
  pointed: Pointed,
  send: typeof fetch = fetch,
): Promise<LookedFor | { is: 'unread' }> {
  const called = spellings(company);
  const isCalled = (name: string) => called.some((way) => isLike(spelled(name), way));
  const isTheirs = ({ address, domain }: { address: string; domain: string }) => {
    const { hostname, pathname, searchParams, hash } = new URL(address);
    const beside = `${hostname.slice(0, -domain.length)}/${pathname}`.split(/[./]/u);
    const isItsOwn = (word: string) => ITS_OWN.test(word) && !called.includes(spelled(word));
    // A page can be told by what's asked for, or by its script's own address after the "#".
    const isPlain = !hash.includes('/') && [...searchParams.keys()].every((key) => SENT.test(key));
    return isCalled(domain.split('.')[0] ?? '') || (isPlain && beside.every(isItsOwn));
  };
  const isAny = pointed.is === 'board' || isTheirs(pointed);
  const isTaken = (on: OnFeedBoard) => isAny || isCalled(on.company);
  const named = pointed.is === 'board' ? [pointed.on] : await employersAt(pointed, isTaken, send);
  if (named === undefined) return { is: 'unread' };
  const likeliest = [
    ...named.filter((on) => isCalled(on.company)),
    ...named.filter((on) => !isCalled(on.company)),
  ];
  const { asking, isSilent } = heard(send);
  let first: Found | undefined;
  for (const { board, company: name, eu } of likeliest.slice(0, ASKED_FOR)) {
    const found = await foundAs({ board, name, company }, asking, eu);
    first ??= found;
    if (found !== undefined && found.jobs.length > 0) return { is: 'found', ...found };
  }
  if (first !== undefined) return { is: 'found', ...first };
  return { is: isSilent() ? 'no-answer' : 'not-found' };
}
