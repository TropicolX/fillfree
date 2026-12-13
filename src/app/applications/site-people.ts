import { logger } from '../../lib/logger';
import type { Site } from '../../research/site';
import { Contact } from '../../tracker/record';
import { isName, MOST_FOUND, type Found } from './posting-people';

/*
 * The people a company's own site names who hire or lead (DESIGN 7, "Finding who's hiring"), read
 * at the person's press: its home page and up to three of its pages named for people, each with no
 * cookies, read here. Someone is a name alone in its element with a title that hires or leads
 * alone in one of the next two, as a team page sets each person out. Not a title saying they were
 * ("Former", "ex-"), one naming another company ("CEO, Northwind"), or anyone under an
 * investors', advisors' or board's heading.
 */

/** The most pages of a site read for people, its home page among them. */
const MOST_PAGES = 4;
/** How long a page may take to come, in milliseconds. */
const PAGE_WAIT = 10_000;
/** What a web page comes as. */
const WEB_PAGE = /^(?:text\/html|application\/xhtml\+xml)\b/iu;
/** Words a link to a page of people says, or its address does. */
const PEOPLE_PAGE = /\b(?:team|people|about|leadership|company|founders?|who-we-are|our-story)\b/iu;
/** Words of a title that hires or leads. */
const TITLE = new RegExp(
  String.raw`\b(?:recruit\w*|talent|people|hr|human resources|(?:co-?)?founder|chief|` +
    String.raw`ceo|cto|coo|cpo|cfo|head of|director|manager|lead|vp|vice president)\b`,
  'iu',
);
/** Words of a title held before, not now. */
const WAS = /\b(?:former|formerly|previously|ex-)/iu;
/** A heading over people who back or advise a company, not people who work there. */
const BACKERS = /\b(?:investors?|advis[eo]rs?|board|backed|backers|angels?)\b/iu;
/** Words a title runs between its own: "Head of People", "Founder & CEO". */
const JOINER = /^(?:of|and|for|the|at|in|to|&|\/|-|·|de|la|y|und|et)$/iu;
/** What a team names inside a title, after a comma: "Director, Quality Assurance". */
const PART_OF_IT = new RegExp(
  `^(?:(?:${[
    'engineering',
    'product',
    'design',
    'marketing',
    'sales',
    'operations',
    'finance',
    'quality',
    'assurance',
    'research',
    'data',
    'security',
    'growth',
    'customer',
    'success',
    'partnerships',
    'legal',
    'it',
    'acquisition',
    'global',
    'technical',
    'executive',
    'search',
    'of',
    'and',
    '&',
  ].join('|')})\\s*)+$`,
  'iu',
);
/** What isn't read for people: what a page runs, its menus and its controls. */
const SKIPPED = 'script, style, noscript, template, svg, nav, form, button';

/** Whether an element is in the page's own header or footer, not a card's in an article or list. */
function atPageEdge(element: Element): boolean {
  const edge = element.closest('header, footer');
  return edge?.parentElement?.closest('article, section, li') === null;
}

/** A name in letters and digits alone, as a domain spells it: "harbourline". */
const spelled = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** A title that hires or leads at the company named `company` ("harbourline"), as written. */
function titleOf(text: string, company: string): string | undefined {
  const words = text.split(/\s+/u);
  if (text.length > 80 || words.length > 10 || !TITLE.test(text) || WAS.test(text)) {
    return undefined;
  }
  // A title, not a sentence: its words start with capitals, but for joiners and its own.
  if (/[.!?]$/u.test(text)) return undefined;
  const titled = (word: string) =>
    /^[\p{Lu}\p{N}&/·(]/u.test(word) || JOINER.test(word) || TITLE.test(word);
  if (!words.every(titled)) return undefined;
  // What follows a comma, "at" or "·" is a team of theirs, or the company itself.
  const after = text.split(/\s*(?:,|·|\||@|\bat\b)\s*/u).slice(1);
  const theirs = (piece: string) =>
    piece === '' || TITLE.test(piece) || PART_OF_IT.test(piece) || spelled(piece).includes(company);
  return after.every(theirs) ? text : undefined;
}

/** Words as a page shows them, one space between. */
const shown = (words: string | null) => (words ?? '').replace(/\s+/gu, ' ').trim();

/** An address as a page links to it, from the page's own; none where it isn't one. */
const urlOf = (href: string, page: string) =>
  URL.canParse(href, page) ? new URL(href, page) : undefined;

/** Whether an address is on the site: its domain, or a host under it. */
const onSite = (address: URL, domain: string) =>
  address.hostname === domain || address.hostname.endsWith(`.${domain}`);

/** A text fragment that opens a page at someone's name. A dash would end it, so it's escaped. */
const at = (page: string, name: string) =>
  `${page.split('#')[0] ?? page}#:~:text=${encodeURIComponent(name).replace(/-/gu, '%2D')}`;

/**
 * The people a page names who hire or lead, in order: each with their title as what they do, and
 * their own page on the site where their name links to one, else the page at their name.
 */
export function peopleOnPage(page: Document, address: string, domain: string): Found[] {
  const company = spelled(domain.split('.')[0] ?? domain);
  const said: { text: string; in: Element }[] = [];
  const walker = page.createTreeWalker(page.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    const text = shown(node.textContent);
    if (parent === null || text === '' || parent.closest(SKIPPED) !== null) continue;
    if (atPageEdge(parent)) continue;
    said.push({ text, in: parent });
  }
  const found = new Map<string, Found>();
  // What an investors', advisors' or board's heading heads: what holds it, from it on.
  let backers: Element | undefined;
  for (const [index, { text, in: element }] of said.entries()) {
    const heading = element.closest('h1, h2, h3, h4, h5, h6');
    if (!isName(text)) {
      if (heading !== null) {
        backers = BACKERS.test(text) ? (heading.parentElement ?? undefined) : undefined;
      }
      continue;
    }
    if (backers?.contains(element) === true || found.has(text.toLowerCase())) continue;
    // The look ahead stops at the next name: a title past it is that person's.
    let title: string | undefined;
    for (const next of said.slice(index + 1, index + 3)) {
      if (isName(next.text)) break;
      title = titleOf(next.text, company);
      if (title !== undefined) break;
    }
    if (title === undefined) continue;
    const href = element.closest('a[href]')?.getAttribute('href');
    const own = href === null || href === undefined ? undefined : urlOf(href, address);
    const theirs =
      own !== undefined && onSite(own, domain) && own.pathname !== new URL(address).pathname
        ? `${own.origin}${own.pathname}`
        : at(address, text);
    const kept = Contact.omit({ id: true }).safeParse({ name: text, role: title, link: theirs });
    if (kept.success) found.set(text.toLowerCase(), kept.data);
  }
  return [...found.values()];
}

/** The pages a home page links to that are named for people, on the site, up to three. */
export function peoplePagesOf(home: Document, address: string, domain: string): string[] {
  const pages: string[] = [];
  for (const link of home.querySelectorAll('a[href]')) {
    const to = urlOf(link.getAttribute('href') ?? '', address);
    if (to === undefined || !/^https?:$/u.test(to.protocol) || !onSite(to, domain)) continue;
    const page = `${to.origin}${to.pathname}`;
    const named = PEOPLE_PAGE.test(shown(link.textContent)) || PEOPLE_PAGE.test(to.pathname);
    if (named && page !== `${new URL(address).origin}${new URL(address).pathname}`) {
      if (!pages.includes(page)) pages.push(page);
    }
  }
  return pages.slice(0, MOST_PAGES - 1);
}

/** A page of the site, read as a document; an error saying why where it can't be. */
async function pageOf(
  address: string,
  domain: string,
  send: typeof fetch,
): Promise<{ address: string; page: Document }> {
  // No cookies: their site never learns who is looking.
  const answer = await send(address, {
    credentials: 'omit',
    headers: { accept: 'text/html' },
    signal: AbortSignal.timeout(PAGE_WAIT),
  });
  const landed = answer.url === '' ? address : answer.url;
  const kind = answer.headers.get('content-type') ?? '';
  if (!answer.ok) throw new Error(`The site answered ${String(answer.status)}.`);
  if (!WEB_PAGE.test(kind)) throw new Error(`The site gave ${kind || 'something'}, not a page.`);
  if (!onSite(new URL(landed), domain)) throw new Error('The site sent it to another site.');
  return {
    address: landed,
    page: new DOMParser().parseFromString(await answer.text(), 'text/html'),
  };
}

/**
 * The people a company's site names who hire or lead (`peopleOnPage`), from its home page and
 * the pages it links to named for people, each once, `MOST_FOUND` at most. Throws where its home
 * page can't be read; another page that can't is passed over, and logged.
 */
export async function peopleOnSite(site: Site, send: typeof fetch = fetch): Promise<Found[]> {
  const home = await pageOf(site.pages[0] ?? `https://${site.domain}/`, site.domain, send);
  const more = await Promise.all(
    peoplePagesOf(home.page, home.address, site.domain).map((address) =>
      pageOf(address, site.domain, send).catch((error: unknown) => {
        logger.warn('Applications: a page of a company’s site wasn’t read for people', error);
        return undefined;
      }),
    ),
  );
  const found = new Map<string, Found>();
  for (const read of [home, ...more]) {
    if (read === undefined) continue;
    for (const person of peopleOnPage(read.page, read.address, site.domain)) {
      const key = person.name.toLowerCase();
      if (!found.has(key)) found.set(key, person);
    }
  }
  return [...found.values()].slice(0, MOST_FOUND);
}
