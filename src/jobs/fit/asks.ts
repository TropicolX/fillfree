import type { PostingPart } from '../../boards/description';
import { degreeLevel, type DegreeLevel } from '../../engine/degrees';
import { languageOf } from './language';
import { languagesSaid } from './languages-asked';
import {
  fieldOf,
  isSentence,
  mainWords,
  SHORT_ASSISTANT,
  TO_SOMEONE,
  withDoer,
} from './title-words';
import {
  CUT_AT,
  isAdverb,
  isTimeSpan,
  LANGUAGES,
  placeWords,
  saysLittle,
  SMALL_WORDS,
} from './words';

/*
 * What a posting asks of whoever applies, read in code from its words: its key terms,
 * the title's words, and the years, degree and languages it asks for. Read from the posting alone,
 * so a job always asks the same, whatever else the feed holds.
 */

/** A word or short phrase a posting uses for a skill, a tool, a field or a qualification. */
export interface Term {
  /** Its words as they're compared: folded and stemmed (`keyOf`), one space apart. */
  key: string;
  /** Its words as the posting first writes them. */
  shown: string;
  /** How much it counts: where it's said, how often, and how many words it has. */
  weight: number;
  /** Whether the posting says it where it asks or calls it a bonus, rather than only elsewhere. */
  asked: boolean;
}

export interface PostingAsks {
  /** The title's main words, as terms are compared, less its level and what follows a comma. */
  title: readonly string[];
  /** The heaviest first, at most `MOST_TERMS`. */
  terms: readonly Term[];
  /** The fewest years it asks for, where it says. */
  years?: number;
  /** The least degree it asks for, where it asks for one and takes nothing in its place. */
  degree?: DegreeLevel;
  /** The languages it asks for but English, by their English names: the one it's in first. */
  languages: readonly string[];
}

/** The most terms kept for a posting. */
export const MOST_TERMS = 30;

/** How a part of a posting counts: what it asks, a bonus, what the job is, or none of those. */
type Kind = 'asks' | 'bonus' | 'role' | 'other';
const WEIGHT: Record<Kind, number> = { asks: 2, role: 1, bonus: 0.5, other: 0 };

/** Headings over what a posting asks for, as they're written folded ("You'll bring" too). */
const ASKS =
  /\b(requirements?|qualifications?|what you('?ll| will)? (need|bring|have)|you (have|bring|are|might|should|will need)|who you are|about you|your (expertise|experience|background|profile|skills)|we('?d| would) love|looking for|ideal candidate|must haves?|minimum|basic|skills|what it takes|to be successful|competenc)/;
/** What headings call what a posting would like but doesn't need. */
const LIKED =
  'nice[ -]to[ -]haves?|bonus|preferred|pluses|plus|desirable|good to have|extra credit|ideally';
/** Headings over what a posting would like but doesn't need. */
const BONUS = new RegExp(`\\b(?:${LIKED}|not required)\\b`);
/** Headings over what isn't the job: the company, its pay and benefits, its legal notices. */
const OTHER =
  /\b(about (us|the company|the team)|who we are(?! (looking|seeking|hiring))|our (mission|values|culture|commitment|story)|benefits?|perks?|we offer|take care|compensation|pay|salary|equal|inclusion|belonging|diversity|accommodations?|location|how to apply|interview|privacy|eeo|life at|why (join|work)|disclosure|notices?|referral)\b/;
/** A heading on pay, whose "basic" and "bonus" are no one's skills. */
const PAY = /\b(salary|wages?|pay|compensation|commission|incentives?)\b/;
/** Headings over the company, which some postings put over the job too, as the only one. */
const COMPANY = /\b(about (us|the company)|who we are)\b/;

/**
 * A line where a posting's notices start, by a notice's own wording: nothing after it in its part
 * is the job's. Never a word alone that a job can ask for ("personal data", "disabilities").
 */
const NOTICE =
  /(equal (employment )?opportunity employer|\b(a|any|provide|provided|providing|request) reasonable accommodation|personal (data|information) contained|(applicant|candidate|our) privacy (notice|policy)|application limits|pay (range|transparency)|salary range|base (pay|salary)|^originally posted on |#li-|e-?verify)/i;
/** The most words a line has and still says what's asked, not the company's story. */
const LONGEST_LINE = 40;

/** A line of what a job gives rather than asks, wherever it is: leave, insurance, a stipend. */
const GIVES =
  /\b(pto|paid time off|parental leave|401\(?k|dental|vision (insurance|coverage)|health insurance|life insurance|pension|stipend|fertility|wellness|perks)\b/i;

/** A line that marks itself a bonus, whatever part it's in: "Nice to have: ...". */
const BONUS_LINE = /^\s*(nice to have|bonus|preferred|a plus)\b/i;
/** A line that would like something rather than ask it: "MBA preferred", "Spanish is a plus". */
const WOULD_LIKE = /\b(preferred|a plus|nice to have|bonus|ideally|desirable)\b/i;

/** Text whose letters need no folding but their case, as most is: read in a way a third quicker. */
const PLAIN = /^[\s!-~]*$/;

/** Words, folded: no accents or case, a possessive's "'s" off, "C++", "Node.js" and "CI/CD" kept. */
export function wordsOf(text: string): string[] {
  const words = PLAIN.test(text)
    ? text.toLowerCase().match(/[a-z\d]+(?:[.\-/'][a-z\d]+)*[+#]*/g)
    : text
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .match(/[\p{L}\p{N}]+(?:[.\-‐‑/'’][\p{L}\p{N}]+)*[+#]*/gu);
  return (words ?? []).map((word) => word.replace(/['’]s$/, ''));
}

/** A word as terms are compared: "policies" is "policy", "systems" "system", "sales" "sale". */
export const stem = (word: string): string => {
  if (word.length <= 3 || /[^\p{L}]/u.test(word)) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  return /[^su]s$/.test(word) && !word.endsWith('is') ? word.slice(0, -1) : word;
};

const HYPHEN = /[-‐‑]/;

/** Words as terms are compared, one space apart, a hyphen's parts apart too ("route-planning"). */
export const keyOf = (words: readonly string[]): string =>
  words
    .flatMap((word) => (HYPHEN.test(word) ? word.split(HYPHEN) : word))
    .map(stem)
    .join(' ');

/**
 * The words of a term's key that say something: a small one between hyphens is in any profile's
 * sentences, so "quay to quay" is told by "quay" alone.
 */
export function tellingWords(key: string): string[] {
  const words = key.split(' ');
  const telling = words.filter((word) => !SMALL_WORDS.has(word));
  return telling.length > 0 ? telling : words;
}

/** A heading's part that opens with a word for needing it, or for only liking it. */
const NEEDED_PART = /^\W*(?:required|minimum|basic|essential|mandatory|must[ -]haves?)\b/;
const LIKED_PART = new RegExp(
  `^\\W*(?:what(?:['’]s| is| would be) )?(?:any |some |an? )?(?:${LIKED})\\b`,
);
/** What makes a part of a heading no more than liked, wherever it's said in it. */
const SOFT = new RegExp(
  `\\b(?:${LIKED}|desired|additional|optional|extra|good to know|even better|stand out|advantage(?:ous)?|beneficial|helpful|useful)\\b`,
);
/** What names what's asked for without a word for asking: "Experience and preferred skills". */
const NAMED = /\b(?:experience|education|knowledge)\b/;

/**
 * Whether a heading with a word for liking is over what's needed too, read by the parts it joins:
 * "Required and Preferred Skills", "Qualifications / nice to haves". What's said first goes for the
 * rest, so "Preferred skills and qualifications" is only liked, and so is all of one that says not:
 * "Desirable (not essential)".
 */
function isOverBoth(heading: string): boolean {
  if (/\bnot\b/.test(heading) || PAY.test(heading)) return false;
  const [first = '', ...rest] = heading.split(/[,/&+]|\band\b|\bor\b/);
  if (rest.length === 0) return false;
  if (NEEDED_PART.test(first) || rest.some((part) => NEEDED_PART.test(part))) return true;
  const asked = (ASKS.test(first) || NAMED.test(first)) && !SOFT.test(first);
  return asked && rest.some((part) => LIKED_PART.test(part));
}

/** How a part counts, by the heading nearest its words, and whether it's all the posting has. */
function kindOf(headings: readonly string[], alone: boolean): Kind {
  const heading = (headings.at(-1) ?? '').replaceAll('’', "'");
  const words = wordsOf(heading);
  const nearest = words.join(' ');
  if (nearest === '') return 'role';
  // A part for one country, as benefits and notices are given country by country.
  if (words.every((word) => placeWords(wordsOf).has(word))) return 'other';
  if (BONUS.test(nearest)) return isOverBoth(heading.toLowerCase()) ? 'asks' : 'bonus';
  if (OTHER.test(nearest)) return alone && COMPANY.test(nearest) ? 'role' : 'other';
  return ASKS.test(nearest) ? 'asks' : 'role';
}

/** A line of a posting that says what the job is, how it counts, and where it is. */
export interface PostingLine {
  line: string;
  kind: Kind;
  /** Its part's place in the posting, and its own in the part. */
  part: number;
  at: number;
  /** Whether its part's heading isn't the posting's own (`PostingPart`). */
  flat?: true;
}

/** A posting's lines that say what the job is, in its order. */
export function linesOf(parts: readonly PostingPart[]): PostingLine[] {
  return parts.flatMap(({ headings, lines, flat }, part) => {
    const kind = kindOf(headings, parts.length === 1);
    if (kind === 'other') return [];
    const ends = lines.findIndex((line) => NOTICE.test(line));
    return (ends === -1 ? lines : lines.slice(0, ends))
      .map((line, at) => ({
        line,
        kind: BONUS_LINE.test(line) ? ('bonus' as const) : kind,
        part,
        at,
        ...(flat && { flat }),
      }))
      .filter(({ line }) => line.split(/\s+/).length <= LONGEST_LINE && !GIVES.test(line));
  });
}

/**
 * The lines that say what it asks: those under what it asks, else all that aren't a bonus. What a
 * board lists beside a posting doesn't say where the posting's own words ask.
 */
export function askingLines(lines: readonly PostingLine[]): PostingLine[] {
  const asking = lines.filter(({ kind }) => kind === 'asks');
  const isSaid = asking.some(({ flat }) => flat !== true);
  return isSaid ? asking : lines.filter(({ kind }) => kind !== 'bonus');
}

/** Those that say what it asks in years and a degree: less any that would only like it. */
export const sayingLines = (lines: readonly PostingLine[]): PostingLine[] =>
  askingLines(lines).filter(({ line }) => !WOULD_LIKE.test(line));

/** Something a line says, and where in it. */
export interface Said<T> {
  says: T;
  from: number;
  to: number;
}

const saidAt = <T>(says: T, match: RegExpExecArray): Said<T> => ({
  says,
  from: match.index,
  to: match.index + match[0].length,
});

/** Where a line's phrases break: punctuation, and a dash, slash or ampersand between spaces. */
export const BREAKS = /[,;:()[\]!?"“”•|]|\.(?:\s|$)|\s[-–—/&]\s|\s[–—]|[–—]\s/;

/** The phrases of a line, as written, cut at punctuation and at `cut`'s words: three words at most. */
function phrasesOf(line: string, cut: (word: string) => boolean): string[] {
  const phrases: string[] = [];
  for (const piece of line.split(new RegExp(BREAKS, 'g'))) {
    let run: string[] = [];
    const end = () => {
      if (run.length > 0 && run.length <= 3) phrases.push(run.join(' '));
      run = [];
    };
    for (const word of piece.split(/\s+/).filter(Boolean)) {
      const [folded] = wordsOf(word);
      if (folded === undefined || cut(folded)) end();
      else run.push(word.replace(/^[^\p{L}\p{N}.]+|['’]s\b.*$|[^\p{L}\p{N}+#]+$/gu, ''));
    }
    end();
  }
  return phrases;
}

/** A number of years written as a word, as postings write the smaller ones. */
const NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};
const YEARS =
  /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s*\+?\s*(?:(?:-|–|to)\s*\d{1,2}\s*)?\+?\s*years?\b(?!\s+old)/gi;

/** Each number of years a line says: a range's low end. */
export const yearsSaid = (line: string): Said<number>[] =>
  [...line.matchAll(YEARS)].map((match) => {
    const [, count = ''] = match;
    return saidAt(NUMBERS[count.toLowerCase()] ?? Number(count), match);
  });

/** The fewest years lines ask for: the most of several asked. */
function yearsIn(lines: readonly string[]): number | undefined {
  const asked = lines.flatMap((line) => yearsSaid(line).map(({ says }) => says));
  return asked.length === 0 ? undefined : Math.max(...asked);
}

/**
 * A degree named in a line, with a "degree" after it taken in: its name with "'s", "of" or
 * "degree" ("Master’s degree", "Associate of Arts"), a bachelor's or master's before a field
 * ("Bachelor in Finance"), or any before another degree ("Associate or Bachelor’s"), so "master
 * your craft" and an associate planner aren't one; or its letters where a field, another degree
 * or "degree" follows ("BS in Physics", "BS/MS", "B.S., M.S."), so "MS Office" isn't a master's.
 */
const NAMED_DEGREE =
  /\b((?:associate|bachelor|master)(?:['’]?s(?:\s+degree)?|\s+of|\s+degree)|(?:bachelor|master)(?=\s+in\b)|(?:associate|bachelor|master)(?=\s+or\s+(?:an?\s+)?(?:associate|bachelor|master|ph\.?\s?d|doctorate))|ph\.?\s?d(?:\s+degree)?|doctorate|mba|(?:b\.?\s?sc?|m\.?\s?sc?|b\.?a|m\.?a)(?=\.?\s*(?:\/|in\b|or\b|degree|,\s*(?:[bm]\.?\s?(?:sc?|a)|ph\.?\s?d)\b)))/gi;
/** A degree no name says the level of, read as a bachelor's where the line names none. */
const ANY_DEGREE = /\bdegree\b/i;
const LEVELS: readonly DegreeLevel[] = ['associate', 'bachelor', 'master', 'doctorate'];

/** A line where another way than a degree will do, or that asks for one not finished. */
const ANOTHER_WAY =
  /\b(equivalent|or similar|or relevant|enrolled|pursuing|studying|working towards?)\b/i;

/** Each degree a line asks for, none where another way will do ("or equivalent"). */
export function degreesSaid(line: string): Said<DegreeLevel>[] {
  if (ANOTHER_WAY.test(line)) return [];
  const named = [...line.matchAll(NAMED_DEGREE)];
  if (named.length > 0) {
    return named.flatMap((match) => {
      const level = degreeLevel(match[0]);
      return level === undefined ? [] : [saidAt(level, match)];
    });
  }
  const any = ANY_DEGREE.exec(line);
  return any === null ? [] : [saidAt('bachelor', any)];
}

/** The least degree lines ask for. */
const degreeIn = (lines: readonly string[]): DegreeLevel | undefined =>
  lines
    .flatMap((line) => degreesSaid(line).map(({ says }) => says))
    .sort((a, b) => LEVELS.indexOf(a) - LEVELS.indexOf(b))[0];

/** The languages lines ask someone to speak, each once. */
const languagesIn = (lines: readonly PostingLine[]): string[] => [
  ...new Set(lines.flatMap(({ line }) => languagesSaid(line).map(({ says }) => says))),
];

/** What parts a title's words. */
const TITLE_PARTS = /[,(|]|\s[-–—]\s/;
/** Said of who can apply, as German titles must: "m/w/d". */
const ANY_GENDER = /^[dfhikmvwx](?:\/[dfhikmvwx])+$/;

/** A title's words in its parts, those of each with a hyphen's or a slash's apart. */
const wordsInParts = (title: string): string[][] =>
  title
    .split(TITLE_PARTS)
    .map((part) =>
      mainWords(
        wordsOf(part)
          .filter((word) => !ANY_GENDER.test(word))
          .flatMap((word) => (/[-‐‑/]/.test(word) ? word.split(/[-‐‑/]/) : word))
          .map(stem),
      ),
    )
    .filter((words) => words.length > 0);

/** Whether a title's words say what the work is in, and not its kind alone. */
const saysWhatIn = (words: readonly string[]): boolean => fieldOf(words).length > 0;

/**
 * The main words of a title, or of what can be one: those before a comma, a dash or a bracket, and
 * where they say only the kind of work, those that say what in ("Developer, Route Maps").
 */
function wordsInTitle(title: string): readonly string[] {
  const [main = [], ...others] = wordsInParts(title);
  const more = saysWhatIn(withDoer(main)) ? [] : (others.find(saysWhatIn) ?? []);
  return withDoer([...main, ...more]);
}

/** A title's main words. One that's only a "PA" is an assistant: a state is no job. */
export function titleWords(title: string): readonly string[] {
  const words = wordsInTitle(title);
  const isShort = words.length > 0 && words.every((word) => SHORT_ASSISTANT.has(word));
  return isShort ? ['assistant'] : words;
}

/** The most of what someone says that's read for titles: an answer can go on for pages. */
const LONGEST_SAID = 2000;
/**
 * What ends a sentence, as no title goes on over it: a line's end, or a full stop but one that only
 * cuts a word short ("Asst. Manager").
 */
const SENTENCE_ENDS =
  /\n|[!?]\s|(?<!(?<![\p{L}\p{M}\p{N}])(?:assoc|asst|co|dept|dir|dr|eng|exec|gen|intl|jr|mgr|no|prof|reg|sr|st|vs|\p{L}))\.\s/giu;
/**
 * What parts the things someone says of themselves in a list: any mark but those within a word. A
 * dash parts a title's own words as well (`TITLE_PARTS`).
 */
const LISTED = /\s[/+]\s|[^\p{L}\p{M}\p{N}\s./+#&'’\-‐‑–—]/gu;
/**
 * What can part one title from the next in one of those: an "and", an "or", and a "to", but after
 * someone who's "to" another ("Engineer to manager" and "From assistant to manager", not "Assistant
 * to the manager").
 */
const TITLES_PART = new RegExp(
  String.raw`&|(?<![\p{L}\p{M}\p{N}])(?:and|or)(?![\p{L}\p{M}\p{N}])|(?:(?<!\b(?:${[...TO_SOMEONE].join('|')})\s*)|(?<=\bfrom\s.*))\sto\s`,
  'giu',
);
/** What says where they work, or how, after what they are: "Night nurse with ten years at sea". */
const AFTER_IT = /\s(?=(?:at|based|for|in|on|that|to|where|who|with)\s)/giu;

/** What's said, whole and as far as each word that can go on to where or how. */
const asFarAs = (said: string): string[] => [
  said,
  ...[...said.matchAll(AFTER_IT)].map(({ index }) => said.slice(0, index)),
];

/**
 * The stretches of one thing they say that can be a title: from its start, or from an "and", as far
 * as the next, as where they work or how, or as its end.
 */
function stretches(one: string): string[] {
  const marks = [...one.matchAll(TITLES_PART)].map(({ index }) => index);
  return [0, ...marks].flatMap((start) => [
    ...asFarAs(one.slice(start)),
    ...marks.map((end) => one.slice(start, end)),
  ]);
}

/**
 * The titles in a sentence, each by its main words: all of it, and from each thing it lists on, as a
 * title can have a comma in it ("Diver • Manager, Rope Safety"); then each title in each of those
 * things ("Diver and Health and Safety Manager at a harbour").
 */
function titlesInOne(sentence: string): (readonly string[])[] {
  const from = [0, ...[...sentence.matchAll(LISTED)].map(({ index }) => index)];
  const things = sentence.split(LISTED);
  const each = things.flatMap(stretches).flatMap(wordsInParts);
  // What it starts with is a title, after any bullet. "PA" later on is as often where they live.
  const start = things.find((thing) => wordsOf(thing).length > 0) ?? '';
  const [first = ''] = start.split(TITLES_PART);
  return [
    ...from.flatMap((at) => asFarAs(sentence.slice(at)).map(wordsInTitle)),
    ...each.map(withDoer),
    ...asFarAs(first).map(titleWords),
  ];
}

/**
 * The titles in what someone says of themselves, or wants next, each once: less any that go on for a
 * sentence and are all in a longer one.
 */
export function titlesIn(said: string): (readonly string[])[] {
  const all = said
    .slice(0, LONGEST_SAID)
    .split(SENTENCE_ENDS)
    .flatMap(titlesInOne)
    .filter((words) => words.length > 0);
  const titles = [...new Map(all.map((words) => [` ${words.join(' ')} `, words]))];
  const sentences = titles.flatMap(([key, words]) => (isSentence(words) ? [key] : []));
  return titles.flatMap(([key, words]) =>
    isSentence(words) && sentences.some((other) => other !== key && other.includes(key))
      ? []
      : [words],
  );
}

/**
 * What a posting asks, from its parts and the job's title, company and place. Nothing where the
 * posting has no words of its own.
 */
export function asksOf(
  job: { title: string; company: string; place: string },
  parts: readonly PostingPart[],
): PostingAsks | undefined {
  const lines = linesOf(parts);
  if (lines.length === 0) return undefined;
  const places = placeWords(wordsOf);
  const own = new Set([...wordsOf(job.company), ...wordsOf(job.place)]);
  const title = titleWords(job.title);
  const named = new Set(LANGUAGES.map((name) => name.toLowerCase()));
  const cut = (word: string) =>
    CUT_AT.has(word) ||
    CUT_AT.has(word.replace(/(?<=\p{L}{3})[+#]+$/u, '')) ||
    places.has(word) ||
    own.has(word) ||
    // A language, or some with a slash between them ("English/Spanish").
    word.split('/').every((part) => named.has(part)) ||
    /^[\d.,%$€£+/-]+$/.test(word) ||
    isTimeSpan(word) ||
    isAdverb(word) ||
    /['’]/.test(word) ||
    (word.length === 1 && !/[+#]$/.test(word));
  const terms = new Map<string, Term>();
  for (const { line, kind } of lines) {
    for (const phrase of phrasesOf(line, cut)) {
      const words = wordsOf(phrase);
      if (saysLittle(words)) continue;
      const key = keyOf(words);
      const weight = WEIGHT[kind] * (1 + 0.5 * (words.length - 1));
      const asked = kind === 'asks' || kind === 'bonus';
      const known = terms.get(key);
      if (known === undefined) terms.set(key, { key, shown: phrase, weight, asked });
      else terms.set(key, { ...known, weight: known.weight + weight, asked: known.asked || asked });
    }
  }
  const said = sayingLines(lines).map(({ line }) => line);
  const years = yearsIn(said);
  const degree = degreeIn(said);
  const writtenIn = languageOf(parts.flatMap((part) => part.lines).join('\n'));
  return {
    title,
    terms: [...terms.values()].sort((a, b) => b.weight - a.weight).slice(0, MOST_TERMS),
    ...(years !== undefined && { years }),
    ...(degree !== undefined && { degree }),
    languages: [
      ...new Set([
        ...(writtenIn === undefined ? [] : [writtenIn]),
        ...languagesIn(askingLines(lines)),
      ]),
    ],
  };
}
