import { z } from 'zod';
import { isLinkedIn } from '../layer/layer';
import { shownWords } from '../posting/job-on-page';

/*
 * Someone's own page on LinkedIn (SPEC 4.10), read at the person's press and only then (SPEC
 * 2.4): their name and headline as its top card shows them, and nothing else. Its shape is a
 * profile page's as LinkedIn served it in December 2026: it has no `h1` and its classes are
 * hashed, so they're not read. The name is the main part's first `h2`, and the tab's title, "(2)
 * Ama Mensah | LinkedIn", names them too. The top card is the nearest part holding the name and
 * the "Contact info" link; the headline is the first of its own lines after the name that isn't a
 * link (a verification badge beside the name is one). The line after it says where they work now
 * and where they studied, "Island Lines + 1 more · <school>", the company a link to their own
 * page's experience (`/in/<name>/#`).
 */

/** The most characters kept of a headline, as a contact's role keeps. */
const MOST_HEADLINE = 200;

/** Who a LinkedIn page is of, as it shows them, and where they work now. */
export const PersonOnPageSchema = z.object({
  name: z.string().min(1).max(200),
  headline: z.string().min(1).max(MOST_HEADLINE).exactOptional(),
  company: z.string().min(1).max(300).exactOptional(),
});
export type PersonOnPage = z.infer<typeof PersonOnPageSchema>;

/** A name as a profile's tab title gives it, after any count of what's new. */
const TITLED = /^(?:\(\d+\+?\)\s*)?(.+?)\s+\|\s+LinkedIn$/u;
/** How many more places they work, after the company the card names: " + 1 more". */
const MORE = /\s+\+\s*\d+\s+more$/u;
/** The part of a profile's address that names it, as LinkedIn writes it. */
const NAME_PART = /^\/in\/([\w%-]{1,100})\/?(?:overlay\/[^?#]*)?$/u;

/**
 * Someone's own page on LinkedIn, as `https://www.linkedin.com/in/<name>/`, from its address or
 * an overlay on it ("Contact info"); none for any other page, one of its detail pages included.
 */
export function linkedInPersonAddress(address: string): string | undefined {
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.protocol !== 'https:' || !isLinkedIn(url.hostname)) return undefined;
  const name = NAME_PART.exec(url.pathname)?.[1];
  return name === undefined ? undefined : `https://www.linkedin.com/in/${name}/`;
}

/** Whether an element comes after another in the page. */
const after = (element: Element, other: Element) =>
  (other.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

/** The top card: the nearest part holding the name and the "Contact info" link. */
function topCard(page: Document, heading: Element): Element | undefined {
  let top: Element | null = heading;
  while (top !== null && top.querySelector('a[href*="/overlay/contact-info/"]') === null) {
    top = top.parentElement;
  }
  return top === null || top === page.body ? undefined : top;
}

/** The card's own lines after the name. */
const linesAfter = (top: Element, heading: Element) =>
  [...top.children].filter((each) => each.localName === 'p' && after(each, heading));

/**
 * The top card's headline: of the card's own lines, the first after the name that isn't a link,
 * nor holds one. The place is in a part of its own, with "Contact info", so it's never taken.
 */
function headlineIn(top: Element, heading: Element): string | undefined {
  const line = linesAfter(top, heading).find(
    (each) =>
      each.closest('a') === null && each.querySelector('a') === null && shownWords(each) !== '',
  );
  return line === undefined ? undefined : shownWords(line).slice(0, MOST_HEADLINE).trim();
}

/**
 * Where they work now: the link to their own page's experience on the card's line of work and
 * school, without its count of more.
 */
function companyIn(top: Element, heading: Element): string | undefined {
  for (const line of linesAfter(top, heading)) {
    const link = [...line.querySelectorAll('a')].find((each) =>
      /\/in\/[^/]+\/#$/u.test(each.getAttribute('href') ?? ''),
    );
    if (link !== undefined) return shownWords(link).replace(MORE, '').trim().slice(0, 300);
  }
  return undefined;
}

/**
 * Who a LinkedIn page is of: the main part's heading that says the name the tab's title gives,
 * else its first, and the top card's headline and company; none where the page has no heading to
 * read.
 */
export function linkedInPersonOn(page: Document): PersonOnPage | undefined {
  const titled = TITLED.exec(page.title.trim())?.[1];
  const headings = [...(page.querySelector('main') ?? page.body).querySelectorAll('h2')].filter(
    (each) => shownWords(each) !== '',
  );
  const heading = headings.find((each) => shownWords(each) === titled) ?? headings[0];
  if (heading === undefined) return undefined;
  const top = topCard(page, heading);
  const headline = top === undefined ? undefined : headlineIn(top, heading);
  const company = top === undefined ? undefined : companyIn(top, heading);
  return PersonOnPageSchema.safeParse({
    name: shownWords(heading),
    ...(headline !== undefined && headline !== '' && { headline }),
    ...(company !== undefined && company !== '' && { company }),
  }).data;
}

/**
 * The person on the page beside the panel and their page's own address, as fillfree's script
 * there reads them at the person's press; no one where nothing on it reads as someone.
 */
export function personOn(
  page: Document,
  at = page.location.href,
): { person?: PersonOnPage; address: string } {
  const address = linkedInPersonAddress(at) ?? at.split('#')[0] ?? at;
  const person = linkedInPersonOn(page);
  return person === undefined ? { address } : { person, address };
}
