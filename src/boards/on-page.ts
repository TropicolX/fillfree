import { type Posting, postingAt } from './posting';

/*
 * The employers' boards a company's own page leads to, and the page of its site that has its jobs
 * (DESIGN 7, "A company by its name"). Both are read from the page's markup with no document, as
 * the job board's collector has none.
 */

/** An employer on a board, as the board's addresses name it. */
export type OnBoard = Required<Pick<Posting, 'board' | 'company'>> & Pick<Posting, 'eu'>;

/** An address with a host of its own, up to what can't be in one, or what a script fills in. */
const ADDRESS = /(?:https?:)?\/\/[^\s"'`<>\\|()[\]{},;$]+/giu;

/**
 * Markup with its addresses as they're read. Scripts escape a slash or an "&"; attributes an "&",
 * and the quotes and tags around an address in what they hold.
 */
const unescaped = (markup: string): string =>
  markup
    .replace(/\\\/|\\u002f|&#(?:x2f|47);/giu, '/')
    .replace(/\\u0026|&(?:amp|#x26|#38);/giu, '&')
    .replace(/&(?:quot|apos|lt|gt|#x(?:22|27|3c|3e)|#(?:34|39|60|62));/giu, ' ');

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

/** The employers whose boards a page links to, holds or asks, the one it names most often first. */
export function employersOn(markup: string): OnBoard[] {
  const found = new Map<string, { on: OnBoard; times: number }>();
  for (const [address] of unescaped(markup).matchAll(ADDRESS)) {
    const { board, company, eu } = postingAt(asPage(address)) ?? {};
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
/** A link's address, in quotes or not, and what it says. What's before it may have a ">" in quotes. */
const LINK =
  /<a\s(?:[^>"']|"[^"]*"|'[^']*')*?(?<![\w:-])href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))[^>]*>([\s\S]*?)(?=<\/?a[\s>]|$)/giu;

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
  for (const [, quoted, single, bare, said = ''] of markup.matchAll(LINK)) {
    const href = unescaped(quoted ?? single ?? bare ?? '');
    if (!URL.canParse(href, at)) continue;
    const page = new URL(href, at);
    page.hash = '';
    // An email address or a phone number has no host.
    if (!isOnSite(page.hostname) || page.href === here.href) continue;
    const words = said.replace(/(?:<[^>]*>|&(?:nbsp|#160|#xa0);|\s)+/giu, ' ');
    // Every page is on a host such as "careers.", once the one they're linked from is.
    const where = page.hostname === here.hostname ? page.pathname : page.hostname + page.pathname;
    if (JOBS.test(where) || JOBS.test(words)) pages.add(page.href);
  }
  return [...pages].sort((one, other) => one.length - other.length).slice(0, MOST);
}
