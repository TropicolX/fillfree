import { z } from 'zod';
import type { AnswerCategory, BankEntryInput } from './entry';
import { writtenIn } from '../lib/written-in';

/**
 * The questions fillfree asks once, on onboarding's "answer once" (SPEC 4.1, step 5), so it never
 * guesses them (2.4) and code can answer a form's with no model (2.3). Each is picked from a few
 * choices. A form asks in its own words, so the form engine reads the choice; the words are for the
 * person: what fillfree asked, and what they said.
 */

/** A country by its ISO 3166 code, as the browser names it: "NG" is Nigeria. */
export const CountryCode = z.string().regex(/^[A-Z]{2}$/);

/** An amount of money: whole, or with pence or cents, two decimals at most ("25.50" an hour). */
const Amount = z
  .number()
  .nonnegative()
  .refine((amount) => Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6, {
    error: 'An amount has two decimals at most.',
  });

/** A salary they'd take: a range in a currency, for a period. */
export const SalaryRange = z
  .object({
    currency: z.string().regex(/^[A-Z]{3}$/),
    min: Amount,
    max: Amount,
    per: z.enum(['year', 'month', 'hour']),
  })
  .refine(({ min, max }) => max >= min, { error: 'The top of the range is below its bottom.' });
export type SalaryRange = z.infer<typeof SalaryRange>;

/**
 * The broad groups "answer once" asks ethnicity in, any number of them: Asian, Black or African,
 * Hispanic or Latino, Indigenous, Middle Eastern or North African, Pacific Islander, White.
 */
export const ETHNIC_GROUPS = [
  'asian',
  'black',
  'hispanic',
  'indigenous',
  'mena',
  'pacific',
  'white',
] as const;
export const EthnicGroup = z.enum(ETHNIC_GROUPS);
export type EthnicGroup = z.infer<typeof EthnicGroup>;

/** Each group's words, as its pill offers it and the saved list shows it. */
export const GROUP_WORDS: Readonly<Record<EthnicGroup, string>> = {
  asian: 'Asian',
  black: 'Black or African',
  hispanic: 'Hispanic or Latino',
  indigenous: 'Indigenous',
  mena: 'Middle Eastern or North African',
  pacific: 'Pacific Islander',
  white: 'White',
};

export const Standing = z.discriminatedUnion('topic', [
  // A country they can already work in, and whether they'll need sponsorship there later.
  // "sponsor", only with sponsorship, is an older answer: it's still read, and means they'd need
  // sponsorship there, but it's no longer offered, since the answer for everywhere else says it.
  z.object({
    topic: z.literal('work'),
    country: CountryCode,
    choice: z.enum(['yes', 'later', 'sponsor']),
  }),
  // Every country they haven't named as one they can work in: they'd need sponsorship there, or
  // a form's question about one is theirs to answer.
  z.object({ topic: z.literal('elsewhere'), choice: z.enum(['sponsor', 'ask']) }),
  z.object({ topic: z.literal('moving'), choice: z.enum(['yes', 'no']) }),
  z
    .object({
      topic: z.literal('start'),
      choice: z.enum(['now', 'two-weeks', 'month', 'date']),
      date: z.iso.date().nullable().default(null),
    })
    .refine(({ choice, date }) => (choice === 'date') === (date !== null), {
      error: 'A start date comes with "pick a date", and only with it.',
    }),
  z
    .object({
      topic: z.literal('salary'),
      choice: z.enum(['per-job', 'range']),
      range: SalaryRange.nullable().default(null),
    })
    .refine(({ choice, range }) => (choice === 'range') === (range !== null), {
      error: 'A range comes with "set a range", and only with it.',
    }),
  z.object({
    topic: z.literal('gender'),
    choice: z.enum(['woman', 'man', 'non-binary', 'not-say']),
  }),
  // The groups that describe them, one or more, or "prefer not to say". A form whose own groups
  // are finer than these asks them in its own.
  z
    .object({
      topic: z.literal('ethnicity'),
      choice: z.enum(['groups', 'not-say']),
      groups: z.array(EthnicGroup).min(1).optional(),
    })
    .refine(({ choice, groups }) => (choice === 'groups') === (groups !== undefined), {
      error: 'Groups come with "groups", and only with it.',
    })
    .refine(({ groups = [] }) => new Set(groups).size === groups.length, {
      error: 'A group is picked once.',
    }),
  z.object({ topic: z.literal('disability'), choice: z.enum(['yes', 'no', 'not-say']) }),
  z.object({ topic: z.literal('veteran'), choice: z.enum(['yes', 'no', 'not-say']) }),
  z.object({
    topic: z.literal('orientation'),
    choice: z.enum([
      'straight',
      'gay',
      'lesbian',
      'bisexual',
      'queer',
      'asexual',
      'pansexual',
      'not-say',
    ]),
  }),
  z.object({ topic: z.literal('transgender'), choice: z.enum(['yes', 'no', 'not-say']) }),
  z.object({
    topic: z.literal('religion'),
    choice: z.enum([
      'none',
      'christian',
      'muslim',
      'hindu',
      'jewish',
      'buddhist',
      'sikh',
      'not-say',
    ]),
  }),
  z.object({ topic: z.literal('pronouns'), choice: z.enum(['she', 'he', 'they', 'not-say']) }),
]);
export type Standing = z.infer<typeof Standing>;
export type StandingTopic = Standing['topic'];

type ChoiceOf<T extends StandingTopic> = Extract<Standing, { topic: T }>['choice'];

/**
 * The words of each choice, as the card offers it and the saved list shows it. Ethnicity's groups
 * are said by the groups picked (`GROUP_WORDS`).
 */
export const CHOICES: { [T in StandingTopic]: Record<Exclude<ChoiceOf<T>, 'groups'>, string> } = {
  work: {
    yes: 'No sponsorship needed',
    later: 'I’ll need sponsorship later',
    sponsor: 'Only with sponsorship',
  },
  elsewhere: { sponsor: 'I’d need sponsorship', ask: 'Ask me each time' },
  moving: { yes: 'Open to it', no: 'No' },
  start: {
    now: 'Right away',
    'two-weeks': 'In two weeks',
    month: 'In a month',
    date: 'Pick a date',
  },
  salary: { 'per-job': 'Decide per job', range: 'Set a range' },
  gender: {
    woman: 'Woman',
    man: 'Man',
    'non-binary': 'Non-binary',
    'not-say': 'Prefer not to say',
  },
  ethnicity: { 'not-say': 'Prefer not to say' },
  disability: { yes: 'Yes', no: 'No', 'not-say': 'Prefer not to say' },
  veteran: { yes: 'Yes', no: 'No', 'not-say': 'Prefer not to say' },
  orientation: {
    straight: 'Straight',
    gay: 'Gay',
    lesbian: 'Lesbian',
    bisexual: 'Bisexual',
    queer: 'Queer',
    asexual: 'Asexual',
    pansexual: 'Pansexual',
    'not-say': 'Prefer not to say',
  },
  transgender: { yes: 'Yes', no: 'No', 'not-say': 'Prefer not to say' },
  religion: {
    none: 'No religion',
    christian: 'Christian',
    muslim: 'Muslim',
    hindu: 'Hindu',
    jewish: 'Jewish',
    buddhist: 'Buddhist',
    sikh: 'Sikh',
    'not-say': 'Prefer not to say',
  },
  pronouns: { she: 'She/her', he: 'He/him', they: 'They/them', 'not-say': 'Prefer not to say' },
};

const QUESTIONS: Record<StandingTopic, { label: string; question: string }> = {
  work: { label: 'Work in {country}', question: 'Can you work in {country}?' },
  elsewhere: { label: 'Everywhere else', question: 'Can you work in any other country?' },
  moving: { label: 'Moving for a job', question: 'Would you move for a job?' },
  start: { label: 'Start date', question: 'When could you start?' },
  salary: { label: 'Salary', question: 'What salary are you after?' },
  gender: { label: 'Gender', question: 'How do you describe your gender?' },
  ethnicity: { label: 'Ethnicity', question: 'Which of these describe you?' },
  disability: { label: 'Disability', question: 'Do you have a disability?' },
  veteran: { label: 'Veteran status', question: 'Are you a veteran?' },
  orientation: {
    label: 'Sexual orientation',
    question: 'How do you describe your sexual orientation?',
  },
  transgender: { label: 'Transgender', question: 'Are you transgender?' },
  religion: { label: 'Religion', question: 'What is your religion or belief?' },
  pronouns: { label: 'Pronouns', question: 'What are your pronouns?' },
};

const CATEGORY: Record<StandingTopic, AnswerCategory> = {
  work: 'work-authorization',
  elsewhere: 'visa-sponsorship',
  moving: 'relocation',
  start: 'start-date',
  salary: 'salary',
  gender: 'demographics',
  ethnicity: 'demographics',
  disability: 'disability',
  veteran: 'veteran-status',
  orientation: 'demographics',
  transgender: 'demographics',
  religion: 'demographics',
  pronouns: 'demographics',
};

/** The countries whose names take "the" in a sentence: "work in the United Kingdom". */
const WITH_THE = new Set(
  'AE BS CF CK DO FK FO GB GM KM KY MH MV NL PH SB SC TC US VG VI'.split(' '),
);

/**
 * Where a work answer can name more than one country: the EU and the EEA together, whose citizens
 * can work in all 30 without sponsorship (SPEC 4.1, step 5). Its code is the browser's for the
 * European Union; its members are the 27 EU countries, then Iceland, Liechtenstein and Norway.
 */
export const REGIONS: Readonly<
  Partial<Record<string, { name: string; fullName: string; members: readonly string[] }>>
> = {
  EU: {
    name: 'EU and EEA',
    // In the list of countries, where "Europe" should find it too.
    fullName: 'European Union and EEA',
    members:
      'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO'.split(
        ' ',
      ),
  },
};

/** A region as the list of countries offers it: "European Union and EEA (30 countries)". */
export const regionLabel = (region: { fullName: string; members: readonly string[] }): string =>
  `${region.fullName} (${String(region.members.length)} countries)`;

/** What else people write for a region, besides its names and its label in the list. */
const REGION_WORDS: Readonly<Partial<Record<string, readonly string[]>>> = {
  EU: ['eu', 'eea', 'eu/eea', 'european union', 'european economic area'],
};

/**
 * A region's code from words a person writes for it ("EU and EEA", "European Union", or the list's
 * own "European Union and EEA (30 countries)"), or nothing.
 */
export function regionCodeOf(name: string): string | undefined {
  const plain = name.trim().toLowerCase().replace(/^the /, '');
  return Object.entries(REGIONS).find(
    ([code, region]) =>
      region !== undefined &&
      [region.name, region.fullName, regionLabel(region), ...(REGION_WORDS[code] ?? [])].some(
        (words) => words.toLowerCase() === plain,
      ),
  )?.[0];
}

/**
 * A country's name in English as the browser gives it, with "the" where a sentence needs one:
 * "Nigeria", "the United Kingdom", "the EU and EEA".
 */
export const countryName = (code: string): string => named(code, 'long');

/** The same, as short as it's said, where there's little room: "the UK", "the US", "Bosnia". */
export const shortCountryName = (code: string): string => named(code, 'short');

function named(code: string, style: 'long' | 'short'): string {
  const region = REGIONS[code];
  if (region !== undefined) return `the ${region.name}`;
  const name = new Intl.DisplayNames('en', { type: 'region', style }).of(code) ?? code;
  return WITH_THE.has(code) ? `the ${name}` : name;
}

/** A country's name as plain as it can be compared: no accents, no case, no "the" before it. */
const plainName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’‘]/g, "'")
    .trim()
    .toLowerCase()
    .replace(/^the /, '');

/**
 * What resumes write for a country besides the browser's long names for it, each short form the
 * resume reader takes for a country among them: the browser's short name for the US is "US", its
 * code, so it's never in the browser's list.
 */
const OTHER_NAMES: Readonly<Record<string, string>> = {
  uk: 'GB',
  'u.k.': 'GB',
  britain: 'GB',
  'great britain': 'GB',
  england: 'GB',
  scotland: 'GB',
  wales: 'GB',
  'northern ireland': 'GB',
  us: 'US',
  'u.s.': 'US',
  usa: 'US',
  'u.s.a.': 'US',
  'united states of america': 'US',
  uae: 'AE',
  'czech republic': 'CZ',
  turkey: 'TR',
  'ivory coast': 'CI',
  holland: 'NL',
};

/**
 * Regions the browser names that no one applies to work in: unions and groups, the unknown and
 * test regions, and places that are parts of other countries or of none.
 */
const NOT_COUNTRIES = new Set('AC AQ CP DG EA EU EZ IC QO TA UM UN XA XB ZZ'.split(' '));

/**
 * Every country the browser names, by its current code. The browser still names old codes, DD as
 * "Germany" and CS as "Serbia", and they come first in the alphabet, so a code the browser's own
 * locale data rewrites to another is left out: Germany is DE.
 */
export const COUNTRY_CODES: readonly string[] = (() => {
  const names = new Intl.DisplayNames('en', { type: 'region' });
  const codes: string[] = [];
  for (let first = 65; first <= 90; first++) {
    for (let second = 65; second <= 90; second++) {
      const code = String.fromCharCode(first, second);
      if (names.of(code) === code || NOT_COUNTRIES.has(code)) continue;
      if (new Intl.Locale(`und-${code}`).region === code) codes.push(code);
    }
  }
  return codes;
})();

/** Every country's name in English as the browser gives it, long and short, to its code. */
const CODES: ReadonlyMap<string, string> = (() => {
  const codes = new Map<string, string>();
  for (const style of ['long', 'short'] as const) {
    const names = new Intl.DisplayNames('en', { type: 'region', style });
    for (const code of COUNTRY_CODES) {
      const name = names.of(code);
      if (name !== undefined && name !== code && !codes.has(plainName(name))) {
        codes.set(plainName(name), code);
      }
    }
  }
  return codes;
})();

/**
 * A country's code from its name as a resume or a person writes it ("Nigeria", "the UK", "USA",
 * "Côte d'Ivoire"), or nothing when it names no country.
 */
export function countryCodeOf(name: string): string | undefined {
  const plain = plainName(name);
  return Object.hasOwn(OTHER_NAMES, plain) ? OTHER_NAMES[plain] : CODES.get(plain);
}

/**
 * Short names a sentence writes in capitals, read only so: "us" is a word, "US" a country. The EU
 * and the EEA are the region, by its code.
 */
const CAPITALS: readonly (readonly [RegExp, string])[] = [
  [/\bU\.?S\.?(?:A\.?)?(?![A-Za-z])/, 'US'],
  [/\bU\.?K\.?(?![A-Za-z])/, 'GB'],
  [/\bUAE\b/, 'AE'],
  [/\b(?:EU|EEA)\b/, 'EU'],
];

/** Every full name a sentence can use for a country or a region, longest first. */
const FULL_NAMES: readonly (readonly [string, string])[] = (() => {
  const named: [string, string][] = [
    ...CODES,
    ...Object.entries(OTHER_NAMES).filter(([name]) => name.length > 4),
    ['european union', 'EU'],
    ['european economic area', 'EU'],
  ];
  return named.sort((one, other) => other[0].length - one[0].length);
})();

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The countries, or the region, a sentence names, by their codes: "authorized to work in the
 * United States" names the US. A longer name wins over one inside it, so "South Sudan" isn't also
 * Sudan; a name after "new" is a place of its own ("New Mexico", "New England"), unless it's the
 * country's own name ("New Zealand"); and a short name counts only in capitals.
 */
export function countriesIn(sentence: string): string[] {
  const found = new Set<string>();
  for (const [pattern, code] of CAPITALS) if (pattern.test(sentence)) found.add(code);
  let text = plainName(sentence).replace(/['’]/g, "'");
  for (const [name, code] of FULL_NAMES) {
    // Only a name the text has can be found there, and a pattern for each of some 250 names is
    // slow to build: the first sentence read took 55 ms, and four times that on a slower machine.
    if (!text.includes(name)) continue;
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, 'gu');
    text = text.replace(pattern, (match, at: number) => {
      // "New" right before, or with a compass word between: "New South Wales".
      const afterNew = /(?:^|\s)new\s(?:(?:north|south|east|west)(?:ern)?\s)?$/;
      if (!name.startsWith('new ') && afterNew.test(text.slice(0, at))) return match;
      found.add(code);
      return ' '.repeat(match.length);
    });
  }
  return [...found];
}

/** What fillfree asks about a topic: the card's label and its question, for work in `country`. */
export function questionOf(
  topic: StandingTopic,
  country = '',
): { label: string; question: string } {
  const { label, question } = QUESTIONS[topic];
  if (topic !== 'work') return { label, question };
  const name = countryName(country);
  return { label: label.replace('{country}', name), question: question.replace('{country}', name) };
}

const PER = { year: 'a year', month: 'a month', hour: 'an hour' } as const;

/**
 * What they said, in words: the choice, the date or range it came with, or the groups picked, in
 * the order they're offered ("Black or African, White"). A start date is written in the browser's
 * language, as every other day fillfree writes is ("From March 3, 2031" in US English), unless
 * `locale` says otherwise.
 */
export function answerWords(standing: Standing, locale = writtenIn()): string {
  if (standing.topic === 'start' && standing.date !== null) {
    const date = new Date(`${standing.date}T00:00:00Z`);
    const day = new Intl.DateTimeFormat(locale, {
      dateStyle: 'long',
      timeZone: 'UTC',
    });
    return `From ${day.format(date)}`;
  }
  if (standing.topic === 'salary' && standing.range !== null) {
    const { currency, min, max, per } = standing.range;
    // A whole amount stays whole ("£45,000"); one with pence shows both digits ("£25.50").
    const money = (amount: number) =>
      new Intl.NumberFormat('en-GB', {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
        maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      }).format(amount);
    return `${money(min)} to ${money(max)} ${PER[per]}`;
  }
  if (standing.topic === 'ethnicity' && standing.groups !== undefined) {
    const { groups } = standing;
    return ETHNIC_GROUPS.filter((group) => groups.includes(group))
      .map((group) => GROUP_WORDS[group])
      .join(', ');
  }
  return (CHOICES[standing.topic] as Record<string, string>)[standing.choice] ?? standing.choice;
}

/** Which question an answer is to: one answer each, and one a country for work. */
export const standingKey = (standing: Standing): string =>
  standing.topic === 'work' ? `work:${standing.country}` : standing.topic;

/**
 * What a standing answer keeps on the answers shelf: the question as fillfree asked it, the answer
 * in words, the choice. It's true about the person, so it's offered under every profile.
 */
export function standingEntry(standing: Standing): Extract<BankEntryInput, { shelf: 'answers' }> {
  return {
    shelf: 'answers',
    profileId: null,
    category: CATEGORY[standing.topic],
    question: questionOf(standing.topic, standing.topic === 'work' ? standing.country : '')
      .question,
    words: answerWords(standing),
    taps: [standing.choice],
    standing,
  };
}
