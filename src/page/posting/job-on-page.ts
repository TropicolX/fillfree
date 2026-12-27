import { partsOf } from '../../boards/description';
import { thanksAt } from '../../boards/posting';
import { saysWent } from '../fill/handovers';
import { readingOf } from '../snapshot/shown';
import type { JobOnPage } from './job';
import { postingIn, siteNameIn } from './posting-data';

/*
 * The job on the page someone saves it from (SPEC 4.11), read when they press and only then. The
 * page's own data first (`postingIn`), as it names every part when it's there; else the page as it
 * shows: its main heading as the title, the site's own name as the company, and the words of its
 * main part as the description. Words the page doesn't show are left out (SPEC 2.4), and so is
 * what a page holds round a posting: its navigation, header, footer, forms and buttons.
 */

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

/** Words as a page shows them: runs of spaces made one, none at either end. */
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
    if (shownWords(heading) !== '') {
      return heading;
    }
  }
  return undefined;
}

/** A page's title without the site's name after it: "Fleet Planner | Northwind" is the first. */
const titleOf = (title: string) => wordsOf(title.split(/\s+[|–—·-]\s+/)[0]);

/** Whether an element parts the words either side of it, as a line break or a block does. */
const partsWords = (element: Element) =>
  element.localName === 'br' || !/^(inline|contents)/.test(getComputedStyle(element).display);

/**
 * A copy of an element as a person sees it: what they can't read taken out, and what's `out`.
 * `spaced`, a space either side of what parts words, so its text reads as words, as `innerText`
 * has them.
 */
function shownCopy(
  main: Element,
  out: (element: Element) => boolean,
  { spaced = false } = {},
): Element {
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
    const reading = out(original)
      ? 'none'
      : EMPTY.has(original.localName)
        ? 'all'
        : readingOf(original);
    const copied = copies[at];
    if (reading !== 'none' && spaced && partsWords(original)) {
      copied?.before(' ');
      copied?.after(' ');
    }
    if (reading === 'all') return;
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
  return copy;
}

/**
 * The markup of a page's main part as a person sees it: what isn't shown taken out, with what a
 * page holds round a posting, and the heading that's its title.
 */
export function shownMarkup(main: Element, title: Element | undefined): string {
  return shownCopy(main, (element) => element === title || element.matches(AROUND)).innerHTML;
}

/**
 * An element's words as a person reads them: none where they can't read it, and of what's in it
 * only what they can. Its `innerText` would keep words set in a 1px box or clipped away.
 */
export function shownWords(element: Element): string {
  const reading = readingOf(element);
  if (reading === 'none') return '';
  const copy = shownCopy(element, () => false, { spaced: true });
  // Its own words go, and the elements in it are each read for themselves.
  if (reading === 'inner') {
    for (const node of [...copy.childNodes]) if (node.nodeType === Node.TEXT_NODE) node.remove();
  }
  return wordsOf(copy.textContent);
}

/** The job a page's own data names, its description in parts; none where its data names none. */
export function jobInData(page: Document): JobOnPage | undefined {
  const posting = postingIn(dataOf(page));
  if (posting === undefined) return undefined;
  const { title, company, place, facts, description } = posting;
  return { title, company, place, facts, parts: partsOf(markupOf(description)), from: 'data' };
}

/** A heading that thanks them, as no job's title does: "Thank you for your interest in Northwind!". */
const THANKS = /^thank(s| you)\b/i;

/**
 * The job on a page; none where nothing on it reads as one: no data, no heading, no words. Nor on
 * the page that thanks them once they've applied, known by its address (`thanksAt`) or by its
 * heading, the employer's thanks. Its other words don't say: a posting tells what comes after
 * applying too.
 */
export function jobOnPage(page: Document, address = page.location.href): JobOnPage | undefined {
  const inData = jobInData(page);
  if (inData !== undefined) return inData;
  if (thanksAt(address)) return undefined;
  const data = dataOf(page);
  const main = mainOf(page);
  const heading = headingIn(page, main);
  const parts = main === null ? [] : partsOf(shownMarkup(main, heading));
  const title =
    (heading === undefined ? '' : shownWords(heading)) ||
    metaOf(page, 'og:title') ||
    (parts.length > 0 ? titleOf(page.title) : '');
  if (title === '' || THANKS.test(title) || saysWent(title)) return undefined;
  return {
    title,
    company: siteNameIn(data) || metaOf(page, 'og:site_name') || metaOf(page, 'application-name'),
    place: '',
    facts: {},
    parts,
    from: 'page',
  };
}
