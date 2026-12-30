import { countryCodeOf } from '../../bank/standing';
import { countryOfState, namesState } from '../../bank/states';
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
  /** Where its logo is, as an address, where it says. */
  logo?: string;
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

/** The three-letter codes that addresses give countries by, each with its two-letter one. */
const LONG_CODES = new Map(
  [
    'ARE AE,ARG AR,AUS AU,AUT AT,BEL BE,BGR BG,BRA BR,CAN CA,CHE CH,CHL CL,CHN CN,COL CO,CZE CZ',
    'DEU DE,DNK DK,EGY EG,ESP ES,EST EE,FIN FI,FRA FR,GBR GB,GRC GR,HRV HR,HUN HU,IDN ID,IND IN',
    'IRL IE,ISR IL,ITA IT,JPN JP,KOR KR,LTU LT,LUX LU,LVA LV,MAR MA,MEX MX,MYS MY,NLD NL,NOR NO',
    'NZL NZ,PHL PH,POL PL,PRT PT,ROU RO,SAU SA,SGP SG,SRB RS,SVK SK,SVN SI,SWE SE,THA TH,TUN TN',
    'TUR TR,UKR UA,USA US,VNM VN,ZAF ZA',
  ].flatMap((some) => some.split(',').map((pair) => [pair.slice(0, 3), pair.slice(4)] as const)),
);

/** What some systems put where there's nothing to say, in the languages seen. */
const UNSAID = new Set([
  'none',
  'un specified',
  'unspecified',
  'not specified',
  'non spécifié',
  'nie specyficzny',
  'n/a',
  'null',
  'undefined',
]);

/** Whether a name says anything: not only marks or numbers, nor what stands for none. */
const isSaid = (name: string): boolean => /\p{L}/u.test(name) && !UNSAID.has(name.toLowerCase());

/** A country as an address has it: a name, or a two-letter code. The first, where it's a list. */
function countryIn(value: unknown): string {
  const said = listOf(value).map(nameOf).find(isSaid) ?? '';
  return LONG_CODES.get(said) ?? said;
}

/** A country's name, from how an address has it: a code is read as its name in English. */
function countryOf(value: unknown): string {
  const said = countryIn(value);
  if (!/^[a-z]{2}$/i.test(said)) return said;
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(said.toUpperCase()) ?? said;
  } catch {
    return said;
  }
}

/** The parts of a town or a region as an address has it: "Leith, Scotland" is two. */
const partsOf = (value: unknown): string[] =>
  listOf(value)
    .flatMap((each) => wordsOf(each).split(','))
    .map((part) => part.trim())
    .filter(isSaid);

/** A whole name that's a state's or a region's code: "NSW", "DE-BY". */
const CODE = /^\p{Lu}{1,3}(?:-[\p{Lu}\d]{1,3})?$/u;
/**
 * What's in capitals wherever it stands in a name: a country's code that people write, a part of the
 * world, and a postcode or the first half of one ("SW1A 1AA", "K5P 2T6", "1012 AB", "EC1").
 */
const IN_CAPITALS =
  /(?<![\p{L}\p{M}\p{N}'’])(?:UAE|UK|USA?|APAC|EMEA|LATAM|DACH|CABA|CDMX|PACA|[a-z]{1,2}\d[a-z\d]?(?: ?\d[a-z][a-z\d])?|\d{4} ?(?!(?:de|el|la|le|st) )[a-z]{2})(?![\p{L}\p{M}\p{N}'’])/giu;
/** Two letters set apart by marks at the end, as any country's regions are: "MILANO (MI)". */
const SET_APART = /(?<=\(|\/| - )\p{L}{2}(?=\)|\/|$)/gu;
/**
 * Where a known state's code can stand: last but for its country, before a number, or beside a mark,
 * as in "AUSTIN TX USA", "NSW 2000" and "TX - AUSTIN". Elsewhere it can be a word, as "LA" is.
 */
const STATE =
  /(?<=^|[ (/-])\p{L}{2,3}(?=\)|\/|$| - | \(| (?:Australia|Canada|USA?)$| [a-z]?\d)|(?<=^USA?-)\p{L}{2}(?=-)/giu;
/**
 * Words in the middle of a name that never are: "City of London", "Aix-en-Provence". Some end a
 * country's: "Korea, Republic of", "Iran (Islamic Republic of)".
 */
const JOINING =
  /(?<= )(?:(?:Am|An|And|De|Der|Of|Sur|The|Upon)(?= )|(?:Of|The)(?=\)|$))|(?<=[ -])D(?=['’])|(?<=-)(?:Aux?|D[eu]|Des|En|L[ae]|L[eè]s|On|Sous|Sur|The|Upon)(?=-)/g;
/** A word's start after what's joined to it: "L'Aquila", but "King's Lynn" and "Xi'an". */
const JOINED = /(?<=(?<![\p{L}\p{M}])(?:\p{L}|Dell|Sant)['’])\p{L}/gu;
/** A name all in capitals, as it's otherwise written: "NEW YORK" is "New York". */
const uncapped = (name: string): string =>
  CODE.test(name) || name !== name.toUpperCase()
    ? name
    : name
        .toLowerCase()
        .replace(/(?<![\p{L}\p{M}\p{N}'’])\p{L}/gu, (letter) => letter.toUpperCase())
        .replace(JOINED, (letter) => letter.toUpperCase())
        .replace(JOINING, (word) => word.toLowerCase())
        .replace(IN_CAPITALS, (code) => code.toUpperCase())
        .replace(SET_APART, (code) => code.toUpperCase())
        .replace(STATE, (word) => (namesState(word.toUpperCase()) ? word.toUpperCase() : word))
        // The mark a small "İ" keeps, which isn't written.
        .replaceAll('i\u0307', 'i')
        .normalize('NFC');

/** The countries of the United Kingdom, which say more than its own name does. */
const IN_THE_UK = /^(?:england|scotland|wales|northern ireland)$/i;
/** A name to tell whether two are the same: "Föhr" is "Fohr", and "USA" the "United States". */
const plain = (name: string): string =>
  (IN_THE_UK.test(name) ? undefined : countryCodeOf(name)) ??
  name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * A place in words, part by part: "PELLWORTH, KENT, UK" is "Pellworth, Kent, UK". Without what says
 * nothing, or what the part before it said: a number stays, as it can be a street's.
 */
const inWords = (place: string): string =>
  place
    .split(/\s*,\s*/)
    .filter((part) => part !== '' && !UNSAID.has(part.toLowerCase()))
    .filter((part, at, all) => plain(part) !== plain(all[at - 1] ?? ''))
    .map(uncapped)
    .join(', ');

/** A place as a `Place` gives it: its town, region and country, each once, else its name. */
function placeOf(value: unknown): string {
  if (!isNode(value)) return inWords(wordsOf(value));
  const address = value['address'];
  if (!isNode(address)) return inWords([wordsOf(address), nameOf(value)].find(isSaid) ?? '');
  const country = uncapped(countryOf(address['addressCountry']));
  const parts = [...partsOf(address['addressLocality']), ...partsOf(address['addressRegion'])]
    .map(uncapped)
    // Nor its country's name or code again: "Blekinge County,SE" in Sweden.
    .filter((part) => ![plain(part), part.toUpperCase()].includes(plain(country)));
  const all = [...parts, ...(country === '' ? [] : [country])];
  const keys = all.map(plain);
  const each = all.filter((_, at) => keys.indexOf(keys[at] ?? '') === at);
  return each.length > 0 ? each.join(', ') : inWords(nameOf(value));
}

/** The places a posting names, each once. */
function placesIn(posting: Node): PostingData['places'] {
  const places = listOf(posting['jobLocation']).map((place) => {
    const address = isNode(place) && isNode(place['address']) ? place['address'] : {};
    return { words: placeOf(place), country: countryIn(address['addressCountry']) };
  });
  return [
    ...new Map(places.filter(({ words }) => isSaid(words)).map((one) => [one.words, one])).values(),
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
            words: inWords(nameOf(place)),
            country: isA(place, 'State') ? countryOfItsState(nameOf(place)) : '',
          }
        : { words: inWords(countryOf(place)), country: countryIn(place) },
    )
    .filter(({ words }) => isSaid(words));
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

/** Where a picture is: its address by itself, or as its node has it. */
const pictureAt = (picture: unknown): string =>
  wordsOf(isNode(picture) ? (picture['url'] ?? picture['contentUrl']) : picture);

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
    const organization = whole(listOf(node['hiringOrganization'])[0]);
    const company = nameOf(organization);
    const [picture] = isNode(organization) ? listOf(organization['logo']) : [];
    const logo = pictureAt(picture) || pictureAt(whole(picture));
    const closesAt = momentOf(node['validThrough']);
    return {
      title,
      company: UNSAID.has(company.toLowerCase()) ? '' : company,
      ...(logo !== '' && { logo }),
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
