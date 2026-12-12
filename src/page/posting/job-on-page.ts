import { partsOf, type PostingPart } from '../../boards/description';
import type { Facts } from '../../jobs/facts';
import { readable, readingOf } from '../snapshot/shown';
import { postingIn, siteNameIn } from './posting-data';

/*
 * The job on the page someone saves it from (SPEC 4.11), read when they press and only then. The
 * page's own data first (`postingIn`), as it names every part when it's there; else the page as it
 * shows: its main heading as the title, the site's own name as the company, and the words of its
 * main part as the description. Words the page doesn't show are left out (SPEC 2.4), and so is
 * what a page holds round a posting: its navigation, header, footer, forms and buttons.
 */

/** A job as the page it's saved from gives it. */
export interface JobOnPage {
  title: string;
  /** None as `''`. */
  company: string;
  /** None as `''`. */
  place: string;
  facts: Facts;
  /** Its description, in parts under its headings. */
  parts: PostingPart[];
  /** Whether the page's own data gave it, or the page's words. */
  from: 'data' | 'page';
}

/** What a page holds round a posting's words, never part of them. */
const AROUND = [
  'nav',
  'header',
  'footer',
  'aside',
  'form',
  'button',
  'dialog',
  'template',
  '[role="navigation"]',
  '[role="banner"]',
  '[role="contentinfo"]',
  '[role="search"]',
  '[role="dialog"]',
].join(', ');

/** Elements with no words of their own and no box to measure: never what hides words. */
const EMPTY = new Set(['br', 'wbr', 'hr', 'img']);

/** Where a page says its own data: its `ld+json` scripts' text, read as data, never run. */
const dataOf = (page: Document) =>
  [...page.querySelectorAll('script[type="application/ld+json"]')].map(
    (script) => script.textContent,
  );

const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/**
 * A description as markup: markup as it is; markup written escaped, read; plain text in
 * paragraphs at its blank lines, with its other line breaks kept.
 */
function markupOf(description: string): string {
  if (description.includes('<')) return description;
  // Its character references read once, so escaped markup is markup, and "R&amp;D" is "R&D".
  const text = new DOMParser().parseFromString(description, 'text/html').documentElement
    .textContent;
  if (/<\/?[a-z]/i.test(text)) return text;
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => `<p>${escaped(paragraph.trim()).replaceAll('\n', '<br>')}</p>`)
    .join('');
}

const wordsOf = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

const metaOf = (page: Document, name: string) =>
  wordsOf(
    page.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content'),
  );

/** The part of a page its words are in: its `main`, else its article, else its body. */
const mainOf = (page: Document): Element | null =>
  page.querySelector('main, [role="main"]') ?? page.querySelector('article') ?? page.body;

/** The page's main heading: the first `h1` a person can read, in its main part first. */
function headingIn(page: Document, main: Element | null): HTMLElement | undefined {
  for (const heading of [...(main?.querySelectorAll('h1') ?? []), ...page.querySelectorAll('h1')]) {
    if (heading instanceof HTMLElement && readable(heading) && wordsOf(heading.innerText) !== '') {
      return heading;
    }
  }
  return undefined;
}

/** A page's title without the site's name after it: "Fleet Planner | Northwind" is the first. */
const titleOf = (title: string) => wordsOf(title.split(/\s+[|–—·-]\s+/)[0]);

/**
 * The markup of a page's main part as a person sees it: what isn't shown taken out, with what a
 * page holds round a posting, and the heading that's its title.
 */
function shownMarkup(main: Element, title: Element | undefined): string {
  const copy = main.cloneNode(true) as Element;
  const originals = [...main.querySelectorAll('*')];
  const copies = [...copy.querySelectorAll('*')];
  const gone = new Set<Element>();
  originals.forEach((original, at) => {
    const parent = original.parentElement;
    if (parent !== null && gone.has(parent)) {
      gone.add(original);
      return;
    }
    const reading =
      original === title || original.matches(AROUND)
        ? 'none'
        : EMPTY.has(original.localName)
          ? 'all'
          : readingOf(original);
    if (reading === 'all') return;
    const copied = copies[at];
    if (reading === 'inner') {
      // Its own words go, and the elements in it are each read for themselves.
      for (const node of [...(copied?.childNodes ?? [])]) {
        if (node.nodeType === Node.TEXT_NODE) node.remove();
      }
      return;
    }
    gone.add(original);
    copied?.remove();
  });
  return copy.innerHTML;
}

/** The job on a page; none where nothing on it reads as one: no data, no heading, no words. */
export function jobOnPage(page: Document): JobOnPage | undefined {
  const data = dataOf(page);
  const posting = postingIn(data);
  if (posting !== undefined) {
    const { description, ...said } = posting;
    return { ...said, parts: partsOf(markupOf(description)), from: 'data' };
  }
  const main = mainOf(page);
  const heading = headingIn(page, main);
  const parts = main === null ? [] : partsOf(shownMarkup(main, heading));
  const title =
    wordsOf(heading?.innerText) ||
    metaOf(page, 'og:title') ||
    (parts.length > 0 ? titleOf(page.title) : '');
  if (title === '') return undefined;
  return {
    title,
    company: siteNameIn(data) || metaOf(page, 'og:site_name') || metaOf(page, 'application-name'),
    place: '',
    facts: {},
    parts,
    from: 'page',
  };
}
