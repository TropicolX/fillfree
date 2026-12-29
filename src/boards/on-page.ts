import { type Posting, postingAt } from './posting';

/*
 * The employers' boards a company's own page leads to, and the page of its site that has its jobs
 * (DESIGN 7, "A company by its name"). Both are read from the page's markup with no document, as
 * the job board's collector has none.
 */

/** An employer on a board, as the board's addresses name it. */
export type OnBoard = Required<Pick<Posting, 'board' | 'company'>> & Pick<Posting, 'eu'>;

/**
 * An address with a host of its own, up to what can't be in one, or what a script fills in. What
 * ends the sentence it's in isn't its own.
 */
const ADDRESS = /(?:https?:)?\/\/[^\s"'`<>\\|()[\]{},;$]+(?<![.:!?*…‘’“”«»])/giu;

/**
 * Markup with its addresses as they're read. Scripts escape a slash or an "&"; attributes an "&",
 * and the quotes and tags around an address in what they hold. No other character by its name or
 * number is in one.
 */
const unescaped = (markup: string): string =>
  markup
    .replace(/\\\/|\\u002f|&#(?:x2f|47);/giu, '/')
    .replace(/\\u0026|&(?:amp|#x26|#38);/giu, '&')
    .replace(/&(?:[a-z][a-z\d]*|#\d+|#x[\da-f]+);/giu, ' ');

/**
 * The addresses a page's scripts ask a board at, and the ones it had before, each with the
 * employer's page there now.
 */
const OTHERWISE: readonly (readonly [RegExp, string])[] = [
  [/^boards-api(\.eu)?\.greenhouse\.io\/v1\/boards\/([^/?]+).*/u, 'job-boards$1.greenhouse.io/$2'],
  [/^api(\.eu)?\.lever\.co\/v0\/postings\/([^/?]+).*/u, 'jobs$1.lever.co/$2'],
  [/^api\.ashbyhq\.com\/posting-api\/job-board\/([^/?]+).*/u, 'jobs.ashbyhq.com/$1'],
  [/^apply\.workable\.com\/api\/v\d+\/(?:widget\/)?accounts\/([^/?]+).*/u, 'apply.workable.com/$1'],
  [
    /^(?!(?:www|apply|jobs|help|resources|get)\.)([a-z0-9-]+)\.workable\.com(?:\/.*)?$/u,
    'apply.workable.com/$1',
  ],
];

/** An address as the employer's page on its board, where it's one of those. */
function asPage(address: string): string {
  const rest = address.replace(/^(?:https?:)?\/\//iu, '');
  const [at, page] = OTHERWISE.find(([at]) => at.test(rest)) ?? [];
  return `https://${at === undefined || page === undefined ? rest : rest.replace(at, page)}`;
}

/** The addresses a page links to, holds or asks, one on a board as the employer's page there. */
export function* addressesOn(markup: string): Generator<string> {
  for (const [address] of unescaped(markup).matchAll(ADDRESS)) yield asPage(address);
}

/** The employers whose boards a page links to, holds or asks, the one it names most often first. */
export function employersOn(markup: string): OnBoard[] {
  const found = new Map<string, { on: OnBoard; times: number }>();
  for (const address of addressesOn(markup)) {
    const { board, company, eu } = postingAt(address) ?? {};
    if (board === undefined || company === undefined) continue;
    const key = `${board}:${company.toLowerCase()}`;
    const one = found.get(key) ?? { on: { board, company, ...(eu && { eu }) }, times: 0 };
    one.times += 1;
    found.set(key, one);
  }
  return [...found.values()].sort((one, other) => other.times - one.times).map(({ on }) => on);
}

/** What the words of a link to a company's jobs start with, in its address or in what it says. */
const JOBS =
  /(?<!\p{L})(?:careers?|jobs?|join[ _-]?(?:us|our|the)|work[ _-]?(?:with|for|at)[ _-]?us|(?:we[ _’'-]?(?:a?re)?[ _-]?)?hiring|vacanc|open[ _-]?(?:roles|positions)|karriere|stellen|vacature|werken[ _-]?bij|carri[eè]res?|emploi|recrut|empleo|trabaj|carreira|vagas|lavora|karier|praca)/iu;
/**
 * A link's attributes, which may have a "<" or a ">" in quotes, and what it says. A tag that never
 * ends is left at the next: a page of them would take minutes if each were read to its end.
 */
const LINK = /<a\s((?:[^<>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)(?=<\/?a[\s>]|$)/giu;
/** The address among a link's attributes, in quotes or not. */
const HREF =
  /^(?:[^"']|"[^"]*"|'[^']*')*?(?<![\w:-])href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/iu;

/** A page's comments and scripts, where a tag is only text. */
const NO_TAGS = /<script\b[\s\S]*?(?:<\/script\s*>|$)|<!--[\s\S]*?(?:-->|$)/giu;
/** A tag that says what a page's addresses are by, with what the tag has. */
const BASE = /<base\s((?:[^<>"']|"[^"]*"|'[^']*')*)>/iu;

/** The address a tag's attributes give, or none as `''`. */
function hrefIn(attributes: string): string {
  const [, quoted, single, bare] = HREF.exec(attributes) ?? [];
  return unescaped(quoted ?? single ?? bare ?? '');
}

/** What the addresses on a page are by: where it is, unless it says another. */
function baseOf(markup: string, at: string): URL {
  const base = hrefIn(BASE.exec(markup.replace(NO_TAGS, ' '))?.[1] ?? '');
  return new URL(URL.canParse(base, at) ? base : '', at);
}

/** Where the links on a page go, and the markup each says it in. */
export function* linksOn(markup: string, at: string): Generator<[to: URL, said: string]> {
  const base = baseOf(markup, at);
  for (const [, attributes = '', said = ''] of markup.matchAll(LINK)) {
    const href = hrefIn(attributes);
    if (!URL.canParse(href, base)) continue;
    const to = new URL(href, base);
    to.hash = '';
    // Not an email address or a phone number, nor the site's app, whose links can have its host.
    if (/^https?:$/.test(to.protocol)) yield [to, said];
  }
}

/** How many of a site's links to its jobs are worth following. */
const MOST = 3;

/**
 * The pages of its own site a page links to for the company's jobs, the shortest address first, as
 * that's the list and not a job on it. `isOnSite` says which hosts are its site's.
 */
export function jobsPagesOn(
  markup: string,
  at: string,
  isOnSite: (host: string) => boolean,
): string[] {
  const pages = new Set<string>();
  const here = new URL(at);
  here.hash = '';
  for (const [page, said] of linksOn(markup, at)) {
    if (!isOnSite(page.hostname) || page.href === here.href) continue;
    const words = said.replace(/(?:<[^<>]*>|&(?:nbsp|#160|#xa0);|\s)+/giu, ' ');
    // Every page is on a host such as "careers.", once the one they're linked from is.
    const where = page.hostname === here.hostname ? page.pathname : page.hostname + page.pathname;
    if (JOBS.test(where) || JOBS.test(words)) pages.add(page.href);
  }
  return [...pages].sort((one, other) => one.length - other.length).slice(0, MOST);
}
