import { plainWords } from '../../engine/fit';
import { jobIn, markupOf } from './data-on-page';

/*
 * The posting on a job's page on its employer's own site, asked for and only parsed: nothing on it
 * runs or is laid out. Most pages have it in their data, for search engines, and many of the others
 * in marks on their tags. On the rest it's what comes after the heading that is the job's title.
 */

/** What a posting has at least, in characters: some pages' data has only its first line. */
const ENOUGH = 200;

/** What's on a page for getting round it, asking or waiting, and what nobody sees. */
const NOT_SAID = [
  'button, dialog, footer, iframe, nav, noscript, script, select, style, svg, template',
  '[role="alertdialog"], [role="contentinfo"], [role="dialog"], [role="navigation"]',
  '[hidden], [aria-hidden="true"]',
].join(', ');

/** What's named for a page's foot, or for what it asks about its cookies. */
const NAMED = ['cookie', 'consent', 'footer']
  .flatMap((name) => [`[class*="${name}" i]`, `[id*="${name}" i]`])
  .join(', ');
/** What can hold a menu, or a list of other jobs. */
const LISTS = 'aside, div, ol, section, ul';

const wordsIn = (element: Element): number =>
  element.textContent.replace(/\s+/g, ' ').trim().length;
const lengthOf = (markup: string): number =>
  wordsIn(new DOMParser().parseFromString(markup, 'text/html').body);

/** Whether an element is links, for most of its words: a menu, or a list of other jobs. */
function isLinks(element: Element): boolean {
  const links = [...element.querySelectorAll('a[href]')];
  if (links.length < 3) return false;
  return links.reduce((sum, link) => sum + wordsIn(link), 0) > 0.6 * wordsIn(element);
}

/** Its description in the page's marks, HTML's microdata: the longest, where it has several. */
function inMarks(page: Document): string {
  const posting = page.querySelector('[itemtype$="/JobPosting"]');
  if (posting === null) return '';
  const said = [...posting.querySelectorAll('[itemprop~="description"]')]
    .filter((each) => each.parentElement?.closest('[itemscope]') === posting)
    .map((each) => each.getAttribute('content') ?? each.innerHTML)
    .sort((one, other) => other.length - one.length)[0];
  // SAP's sites have it in the posting's tag, with no word on which part it is.
  return said ?? (page.querySelector('.jobDisplayShell') === null ? '' : posting.innerHTML);
}

/** How much of a title a heading has at least, by their words, to be it. */
const IS_TITLE = 0.6;

/** The heading that's the job's title: with the most of its words, and of those the fewest others. */
function titleOn(page: Document, title: string): Element | undefined {
  const words = plainWords(title);
  let best: { heading: Element; has: number; others: number } | undefined;
  for (const heading of page.querySelectorAll('h1, h2, h3')) {
    const its = plainWords(heading.textContent);
    const has = words.filter((word) => its.includes(word)).length;
    const others = its.length - has;
    if (has < IS_TITLE * words.length || has === 0) continue;
    if (best === undefined || has > best.has || (has === best.has && others < best.others)) {
      best = { heading, has, others };
    }
  }
  return best?.heading;
}

/** What the page says after its title: in its main part, or on all of it where that says little. */
function afterTitle(page: Document, title: string): string {
  const heading = titleOn(page, title);
  if (heading === undefined) return '';
  const main = heading.closest('main, [role="main"]');
  const inMain = main === null ? '' : saidAfter(heading, main);
  return lengthOf(inMain) < ENOUGH ? saidAfter(heading, page.body) : inMain;
}

/** The words after a heading, up to the end of what it's in, without what's round a posting. */
function saidAfter(heading: Element, within: Element): string {
  const page = heading.ownerDocument;
  const rest = page.createRange();
  rest.setStartAfter(heading);
  rest.setEnd(within, within.childNodes.length);
  const held = page.createElement('div');
  held.append(rest.cloneContents());
  for (const each of held.querySelectorAll(NOT_SAID)) each.remove();
  // One to apply with goes too, but not one the title is in, which some sites have round all of it.
  const forms = [...held.querySelectorAll('form')];
  if (heading.closest('form') !== null) forms.shift();
  for (const form of forms) form.remove();
  // Not one that all the rest is in: a page's own name can have any of these in it.
  const most = wordsIn(held) / 2;
  for (const each of held.querySelectorAll(NAMED)) if (wordsIn(each) < most) each.remove();
  // The innermost first, so that a page with more other jobs than words of this one keeps those.
  for (const each of [...held.querySelectorAll(LISTS)].reverse()) if (isLinks(each)) each.remove();
  return held.innerHTML;
}

/** The posting on a job's page, as markup: nothing where there's none to be read. */
export function postingOnPage(page: Document, title: string): string | undefined {
  const data = markupOf(jobIn(page)?.description ?? '');
  const said = [data, inMarks(page)].find((each) => lengthOf(each) >= ENOUGH);
  if (said !== undefined) return said;
  const after = afterTitle(page, title);
  if (lengthOf(after) >= ENOUGH) return after;
  return lengthOf(data) > 0 ? data : undefined;
}
