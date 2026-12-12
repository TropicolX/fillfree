import { partsOf } from '../../boards/description';
import { factsOf, Pay } from '../../jobs/facts';
import { isLinkedIn } from '../layer/layer';
import { readable } from '../snapshot/shown';
import type { JobOnPage } from './job';
import { jobInData, shownMarkup, wordsOf } from './job-on-page';

/*
 * The job open on LinkedIn (SPEC 4.11), read at the person's press and only then: on its own
 * page, or open in its details beside a list of jobs. Not measured: LinkedIn's job pages are
 * behind a sign-in, so this goes by what's public about them. The job's details hold its
 * description under "About the job" (in the element named `job-details`); above it, its title as
 * the heading, a link to the company's page, a line of the place, when it was posted and how many
 * applied, set apart by "·", and the pay where LinkedIn shows it ("$120K/yr - $150K/yr"). Only
 * what a person can read counts (SPEC 2.4). Signed out, the job's page carries its own data,
 * which is read where there are no details.
 */

/**
 * A LinkedIn job's own page, whatever list it was opened from: `/jobs/view/<id>/`, from that page
 * (its address may end in the job's name and its number) or a list's `currentJobId`. None for
 * any other page.
 */
export function linkedInJobAddress(address: string): string | undefined {
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.protocol !== 'https:' || !isLinkedIn(url.hostname)) return undefined;
  const id =
    /^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/.exec(url.pathname)?.[1] ??
    url.searchParams.get('currentJobId');
  return id !== null && /^\d{1,20}$/.test(id)
    ? `https://www.linkedin.com/jobs/view/${id}/`
    : undefined;
}

/** What LinkedIn writes before an amount, for the currency it's in. */
const CURRENCIES: Readonly<Record<string, string>> = {
  $: 'USD',
  CA$: 'CAD',
  A$: 'AUD',
  NZ$: 'NZD',
  '£': 'GBP',
  '€': 'EUR',
  '₹': 'INR',
};

/** What LinkedIn writes after an amount, for the span it's for. */
const SPANS: Readonly<Record<string, Pay['per']>> = {
  yr: 'year',
  mo: 'month',
  wk: 'week',
  day: 'day',
  hr: 'hour',
};

const AMOUNT = String.raw`(CA\$|A\$|NZ\$|\$|£|€|₹)(\d+(?:[.,]\d+)*)(K?)\/(yr|mo|wk|day|hr)`;

/** "$120K/yr - $150K/yr", or one amount: a range, in one currency, for one span. */
const PAY = new RegExp(String.raw`^${AMOUNT}(?:\s*[-–]\s*${AMOUNT})?$`);

const amountOf = (digits: string, thousands: string) => {
  const amount = Number(digits.replaceAll(',', ''));
  return thousands === 'K' ? amount * 1000 : amount;
};

/** Pay as LinkedIn shows it; nothing for any other words, or a range in two currencies or spans. */
export function payShown(words: string): Pay | undefined {
  const match = PAY.exec(words.replace(/\s+/g, ' ').trim());
  if (match === null) return undefined;
  const [
    ,
    sign = '',
    digits = '',
    thousands = '',
    span = '',
    toSign,
    toDigits,
    toThousands,
    toSpan,
  ] = match;
  if (toSign !== undefined && (toSign !== sign || toSpan !== span)) return undefined;
  const min = amountOf(digits, thousands);
  const max = toDigits === undefined ? undefined : amountOf(toDigits, toThousands ?? '');
  return Pay.safeParse({ currency: CURRENCIES[sign], min, max, per: SPANS[span] }).data;
}

/** Whether an element comes before another in the page and isn't one that holds it. */
const before = (element: Element, other: Element) =>
  !element.contains(other) &&
  (element.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

const shownWords = (element: Element) =>
  element instanceof HTMLElement && readable(element) ? wordsOf(element.innerText) : '';

/** The job's description: the element named `job-details`, else what "About the job" heads. */
function descriptionIn(page: Document): { description: Element; heading?: Element } | undefined {
  const named = page.getElementById('job-details');
  const heading = [...page.querySelectorAll('h2, h3')].find(
    (each) => shownWords(each).toLowerCase() === 'about the job',
  );
  if (named !== null && shownWords(named) !== '') {
    return heading !== undefined && named.contains(heading)
      ? { description: named, heading }
      : { description: named };
  }
  const section = heading?.parentElement;
  return heading === undefined || section === null || section === undefined
    ? undefined
    : { description: section, heading };
}

/**
 * The job's title: of the page's `h1`s and its links to the job's own page, the one a person can
 * read nearest above the description. Beside a list, the list's own link to the job comes first
 * in the page, and the details' heading after it.
 */
function titleIn(page: Document, description: Element, address: string) {
  const job = linkedInJobAddress(address);
  const links = [...page.querySelectorAll('a[href*="/jobs/view/"]')].filter((link) => {
    const href = link.getAttribute('href') ?? '';
    const to = URL.canParse(href, address) ? new URL(href, address).href : '';
    return job !== undefined && linkedInJobAddress(to) === job;
  });
  return [...page.querySelectorAll('h1'), ...links]
    .filter((each) => before(each, description) && shownWords(each) !== '')
    .sort((one, other) =>
      one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )
    .at(-1);
}

/** On a job's own page, its title's company: "Harbour Pilot | Practice Studio | LinkedIn". */
function companyInTitle(page: Document, address: string): string {
  const pieces = page.title.split(' | ').map((piece) => piece.trim());
  const ownPage = URL.canParse(address) && new URL(address).pathname.startsWith('/jobs/view/');
  return ownPage && pieces.length === 3 && pieces[2] === 'LinkedIn' ? (pieces[1] ?? '') : '';
}

/** The pieces of a line set apart by "·": "Bergen, Norway · 2 weeks ago" is two. */
const piecesOf = (words: string) =>
  words
    .split('·')
    .map((piece) => piece.trim())
    .filter((piece) => piece !== '');

/**
 * The place, from the first line set apart by "·" above the description (the deepest element
 * whose words are such a line): its first piece, or the second where the first is the company.
 * None where that piece has a figure in it, as a time or a count of people does.
 */
function placeIn(details: Element, description: Element, company: string): string {
  const line = [...details.querySelectorAll('*')].find(
    (each) =>
      before(each, description) &&
      piecesOf(shownWords(each)).length > 1 &&
      ![...each.children].some((child) => piecesOf(shownWords(child)).length > 1),
  );
  const pieces = piecesOf(line === undefined ? '' : shownWords(line));
  const place = pieces[0] === company ? pieces[1] : pieces[0];
  return place === undefined || /\d/.test(place) ? '' : place;
}

/** The pay above the description, where a piece of words there is LinkedIn's way of giving it. */
function payIn(details: Element, description: Element): Pay | undefined {
  for (const each of details.querySelectorAll('*')) {
    if (!before(each, description) || each.children.length > 0) continue;
    for (const piece of piecesOf(shownWords(each))) {
      const pay = payShown(piece);
      if (pay !== undefined) return pay;
    }
  }
  return undefined;
}

/**
 * The job open on a LinkedIn page, at `address` (the page's own); none where no job is open, or
 * none can be read.
 */
export function linkedInJobOn(page: Document, address = page.location.href): JobOnPage | undefined {
  const found = descriptionIn(page);
  if (found === undefined) return jobInData(page);
  const { description, heading } = found;
  const title = titleIn(page, description, address);
  if (title === undefined) return undefined;
  let details: Element | null = title.parentElement;
  while (details !== null && !details.contains(description)) details = details.parentElement;
  if (details === null) return undefined;
  const companyLink = [...details.querySelectorAll('a[href*="/company/"]')].find(
    (link) => before(link, description) && shownWords(link) !== '',
  );
  const company =
    companyLink === undefined ? companyInTitle(page, address) : shownWords(companyLink);
  return {
    title: shownWords(title),
    company,
    place: placeIn(details, description, company),
    facts: factsOf({ pay: payIn(details, description) }),
    parts: partsOf(shownMarkup(description, heading)),
    from: 'page',
  };
}
