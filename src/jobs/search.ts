import { COUNTRY_CODES } from '../bank/standing';
import { plain, plainWords } from '../engine/fit';
import { listedName } from '../feed/names';
import { Workplace, type Pay } from './facts';
import type { ListedJob, Said } from '../job-board/listed';
import { languageNamed, LANGUAGES } from './fit/words';
import type { Job } from './job';
import { companyAsked } from './company-asked';
import {
  ALL_COUNTRIES,
  countriesNamed,
  hasName,
  isIn,
  isInPart,
  isOpenTo,
  isSaid,
  isSomewhere,
  type Placed,
  placesAsked,
  type PlaceAsked,
} from './place-asked';
import { inState } from './place-states';
import { LONGEST, sameTitle } from './same-title';

/*
 * The Jobs page's search (SPEC 4.3): what each field and filter finds, and the page's address
 * it's kept in, so back, a bookmark and a reload keep it.
 */

/** A job's level, as its title says it, or how little experience its posting asks for. */
export const LEVELS = [
  'intern',
  'graduate',
  'junior',
  'mid',
  'senior',
  'lead',
  'director',
] as const;
export type Level = (typeof LEVELS)[number];

/** How far back "Posted" looks, each in days. */
export const POSTED = { day: 1, '3-days': 3, week: 7, month: 30 } as const;
export type Posted = keyof typeof POSTED;

/**
 * Whether its employer could sponsor a visa though its posting doesn't say: it's licensed to, by the
 * register of a country the job is in. Never where the posting says no.
 */
export const couldSponsor = (said: Said | undefined): boolean =>
  said?.visa === undefined && said?.licensed !== undefined;

/** What "Visa and moving" asks of a job, by what the board says of it. */
const MOVES = {
  sponsors: (said) => said?.visa === 'yes',
  could: (said) => said?.visa === 'yes' || couldSponsor(said),
  helps: (said) => said?.relocation === true,
  either: (said) => said?.visa === 'yes' || said?.relocation === true,
  /** All but those that say no: most don't say, and some of them would. */
  'not-ruled-out': (said) => said?.visa !== 'no',
} satisfies Record<string, (said: Said | undefined) => boolean>;
export type Moving = keyof typeof MOVES;
export const MOVING = Object.keys(MOVES) as Moving[];

/** What the person is looking for: everything left out finds every job. */
export interface JobSearch {
  /** Words found in the title or the company. */
  role?: string;
  /** All of the title, whatever its capitals: for each place of one job that's in many. */
  title?: string;
  /**
   * Words found in the place: a country's name finds every job there, and "remote" the jobs that
   * can be done from home.
   */
  where?: string;
  work?: Workplace;
  /** Remote, from this country: where they live, by its code. */
  from?: string;
  /** A job of any of these, one at least. */
  levels?: readonly Level[];
  moving?: Moving;
  /**
   * A job that asks for no language but these: English, always, and those they speak. Kept with the
   * search, so a saved one is the same if their profile changes.
   */
  languages?: readonly string[];
  /** At least this a year, in this currency. */
  pay?: { atLeast: number; currency: string };
  /** Only jobs that show their pay. */
  showsPay?: boolean;
  /** A source, by its name as the rows show it: "Hacker News" is both of its feeds. */
  foundOn?: string;
  posted?: Posted;
}

/** A search as it's looked for: for the jobs at one company alone, where its words name one. */
export interface AskedSearch extends JobSearch {
  /** The company, by its name as it's asked for (`companyAsked`). */
  company?: string;
}

/**
 * Each way a role's words may name a company after "at": what's asked for there, and its name.
 * "Designer at Northwind" may be Northwind's jobs for a designer. Whether there's a company of the
 * name is for whoever has the jobs to say: an engineer at sea is at none.
 */
export const namedAfterAt = (role = ''): Required<Pick<AskedSearch, 'role' | 'company'>>[] =>
  [...role.matchAll(/(?<!\S)at\s/giu)]
    .map(({ index, 0: at }) => ({
      role: role.slice(0, index).trim(),
      company: companyAsked(role.slice(index + at.length)),
    }))
    .filter(({ company }) => company !== '');

/** Whether each word asked for starts a word of the text: "design" finds "Product Designer". */
const starts = (asked: readonly string[], words: readonly string[]) =>
  asked.every((word) => words.some((one) => one.startsWith(word)));

/**
 * The words of a title that say its level, the highest first, as "Senior Director" is a
 * director. No "manager": a berth or fleet manager may manage no one.
 */
const LEVEL_WORDS: readonly (readonly [Exclude<Level, 'mid'>, RegExp])[] = [
  ['intern', /\b(intern|interns|internship|co op|coop|placement|working student)\b/],
  ['director', /\b(director|head of|vp|svp|evp|vice president|chief|cto|ceo|cfo|coo|cpo)\b/],
  // "Staff" is a rank only before a ladder's job: a staff accountant or nurse isn't a lead.
  [
    'lead',
    /\b(lead(?! gen)|principal|distinguished|staff( \w+){0,2} (engineer|developer|scientist|designer|architect|researcher))\b/,
  ],
  ['senior', /\b(senior|sr|snr)\b/],
  // "College" and "university" alone are in the names of towns and employers.
  [
    'graduate',
    /\b(grads?|graduates?|early careers?|early talent|campus|college program|freshers?|20\d\d (start|intake))\b/,
  ],
  // Whoever runs an apprenticeship, or teaches on one, isn't on it.
  [
    'junior',
    /\b(junior|jr|entry level|apprentices?|trainees?|(apprentice|trainee)ships?(?!( (scheme|program(me)?)s?)? (coordinator|manager|advis[eo]r|officer|assessor|recruiter|tutor|trainer))|(engineer|developer|programmer|scientist) (i|1)|associate( \w+){0,3} (engineer|developer|programmer))\b/,
  ],
];

/**
 * Who hires graduates, or runs what they join: "Campus Recruiter", "Early Careers Program Manager".
 * Not a graduate's own job as a manager, or one that says it's hired for on campus.
 */
const HIRES_GRADUATES =
  /\b(recruiters?|sourcer|talent acquisition|(careers?|talent|campus|recruiting|recruitment)( program(me)?)? (manager|partner|coordinator|specialist|advis[eo]r))\b/;

/** "Software Engineer II": a rung past the first, whatever its posting asks for. */
const PAST_FIRST = /\b(engineer|developer|programmer|scientist) (ii|iii|iv|v|[2-5])\b/;

/** What a title says of a job's level: the level, or only that it's past the first rung. */
export type SaidOfLevel = Exclude<Level, 'mid'> | 'past the first';

/** What a title's words say of its job's level: nothing, for most. */
export function saidOfLevel(title: string): SaidOfLevel | undefined {
  const words = plain(title);
  const says = LEVEL_WORDS.find(
    ([level, pattern]) =>
      pattern.test(words) && !(level === 'graduate' && HIRES_GRADUATES.test(words)),
  )?.[0];
  return says ?? (PAST_FIRST.test(words) ? 'past the first' : undefined);
}

/** A rank or an internship, which a list of new graduates' jobs has a few of. */
const NOT_A_GRADUATE: ReadonlySet<Level> = new Set(['intern', 'senior', 'lead', 'director']);

/**
 * A job's level from what its title says, and where that's none, from the fewest years its posting
 * asks for: a year or less is junior, and any more, or nothing said of it, mid-level. One on the New
 * Grad list is a new graduate's, whatever else its title says.
 */
export function levelFrom(
  said: SaidOfLevel | undefined,
  years: number | undefined,
  isOnTheList: boolean,
): Level {
  const level = said === 'past the first' ? 'mid' : said;
  if (isOnTheList && (level === undefined || !NOT_A_GRADUATE.has(level))) return 'graduate';
  return level ?? (years !== undefined && years <= 1 ? 'junior' : 'mid');
}

/** A job's level, by its title and the fewest years its posting asks for. */
export const levelOf = (title: string, years?: number, isOnTheList = false): Level =>
  levelFrom(saidOfLevel(title), years, isOnTheList);

/** How a job is worked: as its source says, or where it doesn't, as its place does. */
export function workingOf(
  { workplace, place }: Pick<Job, 'workplace' | 'place'>,
  words: readonly string[] = plainWords(place),
): Workplace | undefined {
  if (workplace !== undefined) return workplace;
  if (words.includes('remote')) return 'remote';
  return words.includes('hybrid') ? 'hybrid' : undefined;
}

/** Each span pay is given for, as a year's worth of it. */
const IN_A_YEAR: Readonly<Record<Pay['per'], number>> = {
  year: 1,
  month: 12,
  week: 52,
  day: 260,
  hour: 2080,
};

/** Pay as a year's, the top of its range where it has one. */
export const yearly = ({ min, max, per }: Pay): number => (max ?? min ?? 0) * IN_A_YEAR[per];

/** The languages a job's posting asks for but English, where that's known. */
export type LanguagesOf = (job: ListedJob) => readonly string[] | undefined;
/** As the board's file says. One kept here from the feed alone says it in its posting. */
const ONLY_THE_BOARD: LanguagesOf = ({ said }) => said?.languages;

/** Whether what a posting asks for is no language but these, and English, as far as it says. */
const asksOnlyFor = (asked: readonly string[] | undefined, languages: readonly string[]): boolean =>
  asked?.every((each) => languages.includes(languageNamed(each))) !== false;

/** Reads something of a job once, however often it's asked for: the list follows every key pressed. */
function readOnce<Of extends object, Is>(read: (job: Of) => Is): (job: Of) => Is {
  const known = new WeakMap<Of, Is>();
  return (job) => {
    const before = known.get(job);
    if (before !== undefined) return before;
    const made = read(job);
    known.set(job, made);
    return made;
  };
}

/** The words of a job's title and its company's name. */
export const roleWordsOf = readOnce(
  ({ title, company }: Pick<Job, 'title' | 'company'>): readonly string[] =>
    plainWords(`${title} ${company}`),
);

/** What the search reads of where a job is. */
interface PlaceRead {
  words: readonly string[];
  working: Workplace | undefined;
  /**
   * Whether it can be done from home, which the board says too of one that names an office beside
   * "Remote", or is "Home based": a hybrid job may be both.
   */
  remote: boolean;
}
const placeOf = readOnce((job: Placed): PlaceRead => {
  const words = plainWords(job.place);
  const working = workingOf(job, words);
  return { words, working, remote: working === 'remote' || job.said?.remote === true };
});

const levelIn = readOnce((job: ListedJob): Level =>
  levelOf(
    job.title,
    job.said?.years,
    [job, ...job.alsoOn].some(({ source }) => source === 'new-grad'),
  ),
);

/** How long `readAhead` reads before it lets the page draw, in milliseconds. */
const A_WHILE = 8;

/**
 * Reads what a search does of each job before there is one, a little at a time: read all at once
 * for the first key, tens of thousands would hold it up. Stops once `signal` is.
 */
export async function readAhead(jobs: readonly ListedJob[], signal?: AbortSignal): Promise<void> {
  let drawn = performance.now();
  for (const job of jobs) {
    if (signal?.aborted === true) return;
    roleWordsOf(job);
    placeOf(job);
    levelIn(job);
    if (performance.now() - drawn < A_WHILE) continue;
    await new Promise((resolve) => setTimeout(resolve));
    drawn = performance.now();
  }
}

/** Whether a job is in one of the places "Where" names, by its words as they were typed. */
function isThere(
  job: Placed,
  place: readonly string[],
  { countries, parts, towns = [], words }: PlaceAsked,
) {
  if (!words.every((word, at) => isSaid(place, word, words[at + 1]))) return false;
  if (!towns.every((names) => names.some((name) => hasName(place, name)))) return false;
  return (
    countries.length + parts.length === 0 ||
    countries.some((country) => isIn(job, place, country)) ||
    parts.some((part) => isInPart(job, place, part))
  );
}

/** The words a search looks for in a title and its company. */
export const roleWords = ({ role = '' }: JobSearch): string[] => plainWords(role);

type Check<Of = ListedJob> = (job: Of) => boolean;
/**
 * What a search reads of a job, by what it asks. The ones that many jobs say in ways of their own,
 * as each has its place, are asked with that alone: a whole job for each would fill the memory.
 */
export interface Asked {
  role: ListedJob;
  title: ListedJob;
  company: Pick<Job, 'company'>;
  place: Placed;
  level: ListedJob;
  moving: ListedJob;
  languages: ListedJob;
  pay: Pick<Job, 'pay'>;
  foundOn: ListedJob;
  posted: Pick<Job, 'postedAt'>;
}
/** What a search asks of a job: only those it asks for. */
export type Checks = { [Name in keyof Asked]?: Check<Asked[Name]> };

/** What a search asks, its words read once, as of a moment for "Posted". */
export function checksOf(
  search: AskedSearch,
  now: number,
  languagesOf: LanguagesOf = ONLY_THE_BOARD,
): Checks {
  const checks: Checks = {};
  const { title, company, work, from, levels, moving, languages, pay, foundOn, posted } = search;
  const role = roleWords(search);
  if (role.length > 0) checks.role = (job) => starts(role, roleWordsOf(job));
  if (title !== undefined) {
    const asked = sameTitle(title);
    checks.title = (job) => sameTitle(job.title) === asked;
  }
  if (company !== undefined) checks.company = (job) => companyAsked(job.company) === company;

  const places = placesAsked(search.where ?? '').map((asked) => ({
    asked,
    // What the words miss: "Reno, NV" is a job's in "Reno" too.
    isInState: asked.inState && inState(asked.inState),
  }));
  const isInOne = (job: Placed, { words, remote }: PlaceRead) =>
    places.some(
      ({ asked, isInState }) =>
        (!asked.remote || remote) &&
        (isThere(job, words, asked) || isInState?.(job, words) === true),
    );
  if (places.length > 0 || work !== undefined || from !== undefined) {
    checks.place = (job) => {
      const known = placeOf(job);
      if (places.length > 0 && !isInOne(job, known)) return false;
      if (work === 'remote' && !known.remote) return false;
      if (work !== undefined && work !== 'remote' && known.working !== work) return false;
      return from === undefined || isOpenTo(job, from);
    };
  }
  if (levels !== undefined) checks.level = (job) => levels.includes(levelIn(job));
  if (moving !== undefined) checks.moving = ({ said }) => MOVES[moving](said);
  if (languages !== undefined) {
    checks.languages = (job) => asksOnlyFor(languagesOf(job), languages);
  }
  if (pay !== undefined) {
    checks.pay = (job) => job.pay?.currency === pay.currency && yearly(job.pay) >= pay.atLeast;
  } else if (search.showsPay === true) checks.pay = (job) => job.pay !== undefined;
  if (foundOn !== undefined) {
    checks.foundOn = (job) => [job, ...job.alsoOn].some((listed) => listedName(listed) === foundOn);
  }
  if (posted !== undefined) {
    const since = now - POSTED[posted] * 24 * 60 * 60 * 1000;
    checks.posted = ({ postedAt }) => postedAt !== undefined && postedAt >= since;
  }
  return checks;
}

/** What a search finds, as of a moment for "Posted". */
export function finder(search: AskedSearch, now: number, languagesOf?: LanguagesOf): Check {
  const checks = Object.values(checksOf(search, now, languagesOf));
  return (job) => checks.every((isRight) => isRight(job));
}

/**
 * What a search may find, for whoever has one job and not the others: by its words, or at a company
 * they name, after "at" or by themselves, as if there's one.
 */
export function mayFind(search: JobSearch, now: number, languagesOf?: LanguagesOf): Check {
  const whole = { role: '', company: companyAsked(search.role ?? '') };
  const names = [...namedAfterAt(search.role), whole];
  const ways = [search, ...names.map((named) => ({ ...search, ...named }))];
  const checks = ways.map((way) => finder(way, now, languagesOf));
  return (job) => checks.some((isRight) => isRight(job));
}

/** Whether a job is one the search finds, as of a moment for "Posted". */
export const matches = (job: ListedJob, search: JobSearch, now: number): boolean =>
  finder(search, now)(job);

/** Whether anything is asked for: words of only spaces aren't. */
export const isSet = (search: JobSearch): boolean => searchQuery(search).toString() !== '';

/**
 * The countries a search names, by their codes: in "Where", those of a part of the world named there
 * too, and the one it's remote from.
 */
export const countriesAsked = ({ where = '', from }: JobSearch): string[] => [
  ...countriesNamed(placesAsked(where)),
  ...(from === undefined ? [] : [from]),
];

/**
 * Whether a search says where: it's then for the jobs of every country, and otherwise for those in
 * the places someone looks in. "Remote" alone is said of a job, and no place.
 */
export const saysWhere = ({ where = '', from }: JobSearch): boolean =>
  from !== undefined || isSomewhere(placesAsked(where));

/**
 * Whether what a search that says where finds can be in any country: one of its places is a town, or
 * everywhere, and it isn't only for what's open to someone in one country.
 */
export const isInAnyCountry = ({ where = '', from }: JobSearch): boolean =>
  from === undefined && placesAsked(where).some((place) => countriesNamed([place]).length === 0);

/** The same search in every country: one that says nothing of where, but for "Remote". */
export const inEveryCountry = (search: JobSearch): JobSearch => ({
  ...search,
  where: [search.where?.trim() ?? '', ALL_COUNTRIES].filter(Boolean).join(', '),
});

/** An amount as it's said: "$120,000", "£50,000". */
const amount = (atLeast: number, currency: string) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  }).format(atLeast);

/** What the pay filter asks for, in words, as its pill says it: "$120,000+ a year", "Shows pay". */
export const payWords = ({ pay, showsPay }: JobSearch): string | undefined => {
  if (pay !== undefined) return `${amount(pay.atLeast, pay.currency)}+ a year`;
  return showsPay === true ? 'Shows pay' : undefined;
};

/** Languages as a search holds them: English first, then the others in one order, each once. */
export const withEnglish = (languages: Iterable<string>): string[] => {
  const some = new Set([...languages].map(languageNamed));
  return ['English', ...LANGUAGES.filter((each) => each !== 'English' && some.has(each))];
};

/** The languages a search holds, in words: "Only English", "English or Norwegian". */
export function languageWords(languages: readonly string[]): string {
  const others = languages.filter((each) => each !== 'English');
  if (others.length === 0) return 'Only English';
  if (others.length > 2) return `English or ${String(others.length)} others`;
  const last = others.at(-1) ?? '';
  return `${['English', ...others.slice(0, -1)].join(', ')} or ${last}`;
}

/** A positive whole number, as an address writes one; nothing for anything else. */
const amountOf = (text: string | null) => {
  const amount = Number(text);
  return text !== null && /^\d{1,12}$/.test(text) && amount > 0 ? amount : undefined;
};

/** One of a few values, as an address writes it; nothing for any other. */
const oneOf = <T extends string>(values: readonly T[], text: string | null): T | undefined =>
  values.find((value) => value === text);

/** A search from its address (`#/jobs?role=designer&work=remote`), leaving out what can't be read. */
export function searchFrom(query: URLSearchParams): JobSearch {
  const words = (key: string) => {
    // Trimmed again after the cut, which can end on a space, so a search read twice reads the same.
    const said = query.get(key)?.trim().slice(0, LONGEST).trim();
    return said === '' ? undefined : said;
  };
  // Each on its own, and read in one order whatever order they were ticked or written in.
  const asked = query.getAll('level');
  const levels = LEVELS.filter((level) => asked.includes(level));
  const spoken = query.getAll('language').filter((language) => LANGUAGES.includes(language));
  const work = oneOf(Workplace.options, query.get('work'));
  const atLeast = amountOf(query.get('pay'));
  const currency = query.get('currency')?.toUpperCase();
  const search: JobSearch = {
    role: words('role'),
    title: words('title'),
    where: words('where'),
    work,
    from: work === 'remote' ? oneOf(COUNTRY_CODES, query.get('from')) : undefined,
    levels: levels.length > 0 ? levels : undefined,
    moving: oneOf(MOVING, query.get('moving')),
    languages: spoken.length > 0 ? withEnglish(spoken) : undefined,
    pay:
      atLeast !== undefined && currency !== undefined && /^[A-Z]{3}$/.test(currency)
        ? { atLeast, currency }
        : undefined,
    showsPay: query.get('shows-pay') === 'yes' || undefined,
    foundOn: words('found-on'),
    posted: oneOf(Object.keys(POSTED) as Posted[], query.get('posted')),
  };
  return Object.fromEntries(Object.entries(search).filter(([, value]) => value !== undefined));
}

/** A search as its address writes it, in a fixed order, leaving out what isn't asked for. */
export function searchQuery(search: JobSearch): URLSearchParams {
  const query = new URLSearchParams();
  const put = (key: string, value: string | undefined) => {
    if (value !== undefined && value.trim() !== '') query.set(key, value);
  };
  put('role', search.role);
  put('title', search.title);
  put('where', search.where);
  put('work', search.work);
  put('from', search.from);
  for (const level of LEVELS) if (search.levels?.includes(level)) query.append('level', level);
  put('moving', search.moving);
  for (const language of search.languages ?? []) query.append('language', language);
  put('pay', search.pay === undefined ? undefined : String(search.pay.atLeast));
  put('currency', search.pay?.currency);
  put('shows-pay', search.showsPay === true ? 'yes' : undefined);
  put('found-on', search.foundOn);
  put('posted', search.posted);
  return query;
}

/** How many jobs one in a list stands for, by its place there: more where it's one of each kind. */
type StandsFor = (at: number) => number;
const ITSELF: StandsFor = () => 1;

/** How often each value comes among the jobs, the commonest first, then by name. */
function commonest<Of>(
  jobs: readonly Of[],
  valuesOf: (job: Of) => Iterable<string>,
  standsFor: StandsFor,
): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const [at, job] of jobs.entries()) {
    for (const value of valuesOf(job)) counts.set(value, (counts.get(value) ?? 0) + standsFor(at));
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((one, other) => other.count - one.count || one.value.localeCompare(other.value));
}

/** The sources the jobs were found on, by name, with how many jobs each has, the commonest first. */
export const sourcesAmong = (jobs: readonly Job[], standsFor = ITSELF) =>
  commonest(jobs, (job) => new Set([job, ...job.alsoOn].map(listedName)), standsFor);

/** The currencies the jobs that show pay are paid in, the commonest first. */
export const currenciesAmong = (jobs: readonly Pick<Job, 'pay'>[], standsFor = ITSELF): string[] =>
  commonest(jobs, ({ pay }) => (pay === undefined ? [] : [pay.currency]), standsFor).map(
    ({ value }) => value,
  );

/** How many jobs ask for the same languages but English, or for none. */
export interface AskFor {
  asked?: readonly string[];
  count: number;
}

/** How many of these jobs ask for no language but some; nothing where none asks for one. */
export function askingOnlyFor(
  jobs: readonly AskFor[],
  languages: readonly string[],
): number | undefined {
  if (!jobs.some(({ asked }) => asked !== undefined)) return undefined;
  return jobs.reduce(
    (sum, { asked, count }) => sum + (asksOnlyFor(asked, languages) ? count : 0),
    0,
  );
}

/**
 * How many jobs each choice of "Visa and moving" finds; nothing where the board says nothing of
 * either, as it doesn't with no country's jobs from it.
 */
export function movingAmong(
  jobs: readonly ListedJob[],
  standsFor = ITSELF,
): Record<Moving, number> | undefined {
  const says = ({ said }: ListedJob) =>
    said?.visa !== undefined || said?.relocation !== undefined || said?.licensed !== undefined;
  if (!jobs.some(says)) return;
  const count = (moving: Moving) =>
    jobs.reduce((sum, { said }, at) => sum + (MOVES[moving](said) ? standsFor(at) : 0), 0);
  return Object.fromEntries(MOVING.map((moving) => [moving, count(moving)])) as Record<
    Moving,
    number
  >;
}
