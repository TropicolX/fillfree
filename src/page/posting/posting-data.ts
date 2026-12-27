import { countryOfState } from '../../bank/states';
import { factsOf, momentOf, payOf, type Facts } from '../../jobs/facts';

/*
 * A posting as a page's own data gives it: schema.org's `JobPosting`, which job search engines
 * read, in the page's `ld+json` scripts. Its title, company, place, pay, when it was posted,
 * whether it's remote, and its description's markup. What the scripts hold is read as data:
 * nothing in it is run or followed. A value in a shape not read here is left out, never the
 * posting; a posting with no title is none.
 */

/** A posting as its page's data gives it. */
export interface PostingData {
  title: string;
  /** None as `''`. */
  company: string;
  /** Each place it names, as its address gives it; none as `''`. */
  place: string;
  /** Those places one by one, however many, each with its country as the address has it, or `''`. */
  places: { words: string; country: string }[];
  /** The places a remote one may be done from, where it says, in the same way. */
  from: PostingData['places'];
  facts: Facts;
  /** When it says it closes, where it does. */
  closesAt?: number;
  /** Its description, as markup or as text; none as `''`. */
  description: string;
}

/** Places named at most, past which the rest are counted: some postings list dozens. */
const MOST_PLACES = 5;

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);

/** Whether a node is of a schema.org type, by its name or its full address. */
const isA = (node: Node, type: string) =>
  listOf(node['@type']).some(
    (each) => typeof each === 'string' && (each === type || each.endsWith(`/${type}`)),
  );

/** The few character references data's strings carry, as text. */
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** A character reference as text: `&amp;`, `&#38;`, `&#x26;`; one not known, as it's written. */
function referenced(whole: string, name: string): string {
  if (!name.startsWith('#')) return ENTITIES[name.toLowerCase()] ?? whole;
  const hex = /^#x/i.test(name);
  const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
}

/** Words as a string gives them, its references read and its spaces made one. */
function wordsOf(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, referenced)
    .replace(/\s+/g, ' ')
    .trim();
}

/** A name as a node gives it: the string itself, or its `name`. */
const nameOf = (value: unknown): string =>
  isNode(value) ? wordsOf(value['name']) : wordsOf(value);

/** A country as an address gives it: its name, or a two-letter code read as its name in English. */
function countryOf(value: unknown): string {
  const said = nameOf(value);
  if (!/^[a-z]{2}$/i.test(said)) return said;
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(said.toUpperCase()) ?? said;
  } catch {
    return said;
  }
}

/** A place as a `Place` gives it: its town, region and country, each once, else its name. */
function placeOf(value: unknown): string {
  if (!isNode(value)) return wordsOf(value);
  const address = value['address'];
  if (!isNode(address)) return wordsOf(address) || nameOf(value);
  const parts = [
    wordsOf(address['addressLocality']),
    wordsOf(address['addressRegion']),
    countryOf(address['addressCountry']),
  ].filter((part, at, all) => part !== '' && all.indexOf(part) === at);
  return parts.length > 0 ? parts.join(', ') : nameOf(value);
}

/** The places a posting names, each once. */
function placesIn(posting: Node): PostingData['places'] {
  const places = listOf(posting['jobLocation']).map((place) => {
    const address = isNode(place) && isNode(place['address']) ? place['address'] : {};
    return { words: placeOf(place), country: nameOf(address['addressCountry']) };
  });
  return [
    ...new Map(places.filter(({ words }) => words !== '').map((one) => [one.words, one])).values(),
  ];
}

/**
 * The country a state is in, by its name or its code alone, as it's known to be one here: "CA" is
 * California, and "Georgia", a country's name too, is left to whoever reads the words.
 */
const countryOfItsState = (state: string): string =>
  countryOfState(state, '+1') ?? countryOfState(state, '+61') ?? '';

/** Where a remote job may be done from, where its posting says: a country, unless it says a state. */
function fromIn(posting: Node): PostingData['from'] {
  if (!remote(posting)) return [];
  return listOf(posting['applicantLocationRequirements'])
    .map((place) =>
      isNode(place) && place['@type'] !== undefined && !isA(place, 'Country')
        ? {
            words: nameOf(place),
            country: isA(place, 'State') ? countryOfItsState(nameOf(place)) : '',
          }
        : { words: countryOf(place), country: nameOf(place) },
    )
    .filter(({ words }) => words !== '');
}

/** Where a job is that's done from any of these, or that doesn't say. */
export const remoteFrom = (from: PostingData['from']): string =>
  from.length > 0 ? `Remote (${from.map(({ words }) => words).join(', ')})` : 'Remote';

/** Each place a posting names, or where a remote one may be done from. */
function placesOf(posting: Node): string {
  const places = placesIn(posting).map(({ words }) => words);
  if (places.length === 0 && remote(posting)) return remoteFrom(fromIn(posting));
  const named = places.slice(0, MOST_PLACES).join('; ');
  const more = places.length - MOST_PLACES;
  return more > 0 ? `${named}; and ${String(more)} more` : named;
}

/** Whether a posting says it's worked from anywhere: `TELECOMMUTE`, schema.org's only kind. */
const remote = (posting: Node) =>
  listOf(posting['jobLocationType']).some(
    (kind) => typeof kind === 'string' && kind.toUpperCase() === 'TELECOMMUTE',
  );

/** A number as data gives it: a number, or one written as a string. */
function amountOf(value: unknown): number | undefined {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || !/^\s*\d[\d,]*(?:\.\d+)?\s*$/.test(value)) return undefined;
  return Number(value.replaceAll(',', ''));
}

/** Pay as a `MonetaryAmount` gives it: a range or one amount, its currency, and the span. */
function payIn(posting: Node) {
  for (const amount of [...listOf(posting['baseSalary']), ...listOf(posting['estimatedSalary'])]) {
    if (!isNode(amount)) continue;
    const value = amount['value'];
    const range = isNode(value) ? value : { value };
    const one = amountOf(range['value']);
    const pay = payOf({
      currency: amount['currency'] ?? posting['salaryCurrency'],
      min: amountOf(range['minValue']) ?? one,
      max: amountOf(range['maxValue']) ?? one,
      per: range['unitText'] ?? amount['unitText'],
    });
    if (pay !== undefined) return pay;
  }
  return undefined;
}

/** The nodes data holds where a posting may be: itself, a list's, a graph's, a page's main one. */
function* nodesIn(value: unknown): Generator<Node> {
  for (const each of listOf(value)) {
    if (!isNode(each)) continue;
    yield each;
    for (const inner of [...listOf(each['@graph']), ...listOf(each['mainEntity'])]) {
      if (isNode(inner)) yield inner;
    }
  }
}

/**
 * A string in JSON, its quotes with it. One that's never closed is taken to the end, so a script cut
 * short is gone through once, and not again from every quote in it.
 */
const STRING = /"[^"\\]*(?:\\[\s\S][^"\\]*)*"?/g;

/**
 * A script with the line breaks and tabs in its strings escaped. JSON doesn't allow them as they
 * are, but many sites put a posting's words in as somebody typed them. An escape is left as it is,
 * and a backslash before a line break goes, as it only says that the line goes on.
 */
const withBreaksEscaped = (script: string) =>
  script.replace(STRING, (words) =>
    words.replace(
      /(\\\P{Cc})|\\?(\p{Cc})/gu,
      (_, escape: string | undefined, control: string) =>
        escape ?? `\\u${control.charCodeAt(0).toString(16).padStart(4, '0')}`,
    ),
  );

/** The data a page's `ld+json` scripts hold, each read on its own; one that isn't JSON, none. */
function* dataIn(scripts: readonly string[]): Generator<Node> {
  for (const script of scripts) {
    let data: unknown;
    try {
      data = JSON.parse(withBreaksEscaped(script));
    } catch {
      continue;
    }
    yield* nodesIn(data);
  }
}

/** The first posting a page's data names with a title; nothing where it names none. */
export function postingIn(scripts: readonly string[]): PostingData | undefined {
  const nodes = [...dataIn(scripts)];
  // A node may name another by its `@id` alone, as a graph's posting names its organization.
  const byId = new Map(
    nodes.flatMap((node) => (typeof node['@id'] === 'string' ? [[node['@id'], node]] : [])),
  );
  const whole = (value: unknown) =>
    isNode(value) && typeof value['@id'] === 'string' && value['name'] === undefined
      ? byId.get(value['@id'])
      : value;
  for (const node of nodes) {
    if (!isA(node, 'JobPosting')) continue;
    const title = wordsOf(node['title']);
    if (title === '') continue;
    const closesAt = momentOf(node['validThrough']);
    return {
      title,
      company: nameOf(whole(listOf(node['hiringOrganization'])[0])),
      place: placesOf(node),
      places: placesIn(node),
      from: fromIn(node),
      ...(closesAt !== undefined && { closesAt }),
      facts: factsOf({
        postedAt: momentOf(node['datePosted']),
        workplace: remote(node) ? 'remote' : undefined,
        pay: payIn(node),
      }),
      description: typeof node['description'] === 'string' ? node['description'].trim() : '',
    };
  }
  return undefined;
}

/**
 * The site's own name, where its data names one: an organization's first, else a web site's;
 * `''` where it names neither.
 */
export function siteNameIn(scripts: readonly string[]): string {
  const nodes = [...dataIn(scripts)];
  for (const type of ['Organization', 'WebSite']) {
    for (const node of nodes) {
      const name = isA(node, type) ? nameOf(node) : '';
      if (name !== '') return name;
    }
  }
  return '';
}
