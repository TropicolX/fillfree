import type { DegreeLevel } from '../../engine/degrees';
import { type Against, againstOf, type FitAgainst, type TheirTitle } from './against';
import { keyOf, tellingWords, type PostingAsks, type Term, wordsOf } from './asks';
import { type Asked, scoreOf, SHARE, sharesOf, WITHOUT_LANGUAGE } from './score';
import { countedTerms, earnedInAll, shareOf } from './shares';

/*
 * A job's fit against a profile: a number from 0 to 100, what fits, what it asks for that the
 * profile doesn't show, and its words the profile doesn't use. Worked out on the device from
 * what the posting asks (`asksOf`) and the profile alone, so a job and a profile always give the
 * same fit.
 */

/** Something the profile has that the job asks for. */
export type FitPoint =
  /** One of their roles, or their headline or what they want next, has the job's title. */
  | ({ kind: 'title' } & TheirTitle)
  /** Key terms of the posting the profile has, the heaviest first, three at most. */
  | { kind: 'terms'; terms: readonly string[] }
  | { kind: 'years'; have: number; asked: number }
  | { kind: 'degree'; asked: DegreeLevel }
  | { kind: 'language'; language: string };

/** Something the job asks for that the profile doesn't show. */
export type Gap =
  /** `have` is the years their roles add up to, where their dates say. */
  | { kind: 'years'; asked: number; have?: number }
  | { kind: 'degree'; asked: DegreeLevel }
  | { kind: 'language'; language: string };

/**
 * What holds a fit back most, of the three things it weighs: the one that cost it the most points
 * (DESIGN 7, "A thing's head").
 */
export type Held =
  /** Their roles, headline and what they want next have none of its title, or only `part` of it. */
  | { kind: 'title'; part: boolean }
  /** Key terms it asks for that the profile doesn't use, or uses only some words of. */
  | { kind: 'terms' }
  /** What it asks in years, a degree or languages: the first the profile doesn't show. */
  | { kind: 'asks'; gap: Gap };

export interface JobFit {
  /** 0 to 100. */
  score: number;
  /** What holds it back most; none at 100. */
  held?: Held;
  /** Three at most, the strongest first. */
  fits: readonly FitPoint[];
  /** Three at most. */
  gaps: readonly Gap[];
  /** Key terms the posting asks for that the profile doesn't use, the heaviest first. */
  words: readonly string[];
}

/** A score at or over this is a strong fit, on the highlighter. */
export const STRONG_FIT = 70;
/** A score under this is a weak fit, muted in a list's row. */
export const WEAK_FIT = 50;
const MOST_POINTS = 3;
const MOST_WORDS = 8;

/** What holds a fit back, from the part that cost it the most points. */
function heldBy(
  part: 'terms' | 'title' | 'asks',
  hasPart: boolean,
  gap: Gap | undefined,
): Held | undefined {
  if (part === 'title') return { kind: 'title', part: hasPart };
  if (part === 'terms') return { kind: 'terms' };
  return gap === undefined ? undefined : { kind: 'asks', gap };
}

/** What someone has of the words a job asks for. */
interface WordsHad {
  /** What those they use earn (`shareOf`), of what they all do. */
  earned: number;
  /** The key terms they have, and those they don't, as they're shown, the heaviest first. */
  matched: readonly string[];
  missing: readonly string[];
}

/** A job's fit, from what it asks and what someone's profile has of it. */
function fitOf(
  { titles, titleIn, years, hasDegree, speaks }: Against,
  asks: Asked,
  { earned, matched, missing }: WordsHad,
): JobFit | undefined {
  const fits: FitPoint[] = [];
  const gaps: Gap[] = [];

  // The title: how alike it is to the closest of theirs.
  const inEach = titleIn(asks.title);
  const title =
    asks.title.length === 0 ? undefined : Math.max(0, ...inEach.map(({ like }) => like));
  const hasPart = inEach.some(({ has }) => has > 0);
  const whole =
    titles[inEach.findIndex(({ like, has }) => like === 1 && has === asks.title.length)];
  if (whole !== undefined) fits.push({ kind: 'title', ...whole });

  if (matched.length > 0) fits.push({ kind: 'terms', terms: matched.slice(0, MOST_POINTS) });

  // What it asks in years, degree and languages.
  let asked = 0;
  let met = 0;
  if (asks.years !== undefined) {
    asked += 1;
    if (years !== undefined && years >= asks.years) {
      met += 1;
      fits.push({ kind: 'years', have: years, asked: asks.years });
    } else {
      gaps.push({
        kind: 'years',
        asked: asks.years,
        ...(years !== undefined && { have: years }),
      });
    }
  }
  const { degree } = asks;
  if (degree !== undefined) {
    asked += 1;
    if (hasDegree(degree)) {
      met += 1;
      fits.push({ kind: 'degree', asked: degree });
    } else {
      gaps.push({ kind: 'degree', asked: degree });
    }
  }
  const lacking: Gap[] = [];
  for (const language of asks.languages) {
    asked += 1;
    if (speaks(language)) {
      met += 1;
      fits.push({ kind: 'language', language });
    } else {
      lacking.push({ kind: 'language', language });
    }
  }
  // First, as it costs the most.
  gaps.unshift(...lacking);

  const [language] = lacking;
  const counted = {
    ...{ total: asks.total, earned, title, asked, met },
    speaks: language === undefined,
  };
  const scored = scoreOf(counted);
  if (scored === undefined) return undefined;
  const { points, score } = scored;
  const left = language === undefined ? 1 : WITHOUT_LANGUAGE;
  const shares = sharesOf(counted);
  const known = (['terms', 'title', 'asks'] as const)
    .map((part) => ({ part, most: SHARE[part], share: shares[part] }))
    .filter(({ share }) => share !== undefined);
  // The part that cost it the most points; the first of them where two cost it the same.
  const cost = ({ most, share = 0 }: (typeof known)[number]) => most * (1 - share);
  const costliest = known.reduce((most, part) => (cost(part) > cost(most) ? part : most));
  // What speaking all it asks for would give back, the half that's gone and the languages' own
  // share, against what making up that part would, without them.
  const held =
    language !== undefined &&
    points * (1 - left) + (SHARE.asks * lacking.length) / asked >= cost(costliest) * left
      ? heldBy('asks', hasPart, language)
      : score === 100
        ? undefined
        : heldBy(costliest.part, hasPart, gaps[0]);
  return {
    score,
    ...(held !== undefined && { held }),
    fits: fits.slice(0, MOST_POINTS),
    gaps: gaps.slice(0, MOST_POINTS),
    words: missing.slice(0, MOST_WORDS),
  };
}

/**
 * A fit for each posting's asks against one profile, compiled once for many jobs. Nothing for a
 * profile with nothing to measure, nor for a posting with neither key terms nor a title to
 * measure: what it asks in years, degree and languages alone says too little.
 */
export function fitter(from: FitAgainst) {
  const against = againstOf(from);
  if (against === undefined) return undefined;
  const { phrases: has } = against;
  /** Whether they say a term as it's said, and how many of its telling words they use anywhere. */
  const readOf = (key: string) => {
    const words = tellingWords(key);
    return {
      words: words.length,
      found: words.filter((word) => has.has(word)).length,
      whole: has.has(key),
    };
  };
  // Worked out once a term, as thousands of jobs ask for the same ones.
  const reads = new Map<string, ReturnType<typeof readOf>>();
  const read = ({ key }: Term) => {
    const known = reads.get(key) ?? readOf(key);
    reads.set(key, known);
    return known;
  };

  return (asks: PostingAsks): JobFit | undefined => {
    // The key terms, by weight: those it asks for, where it says what it asks. A term's weight is
    // shared evenly over its words, and each they use anywhere earns its share.
    const matched = asks.terms.filter((term) => read(term).whole).map(({ shown }) => shown);
    const missing: string[] = [];
    let total = 0;
    let earned = 0;
    for (const term of countedTerms(asks.terms)) {
      const { words, found } = read(term);
      const share = shareOf(term, words);
      total += share * words;
      earned += share * found;
      if (found / words < 0.5) missing.push(term.shown);
    }
    return fitOf(against, { ...asks, total }, { earned, matched, missing });
  };
}

export interface TableFitter {
  /** The profile's words, as the index of words has them. */
  words: ReadonlySet<string>;
  /** A job's fit, from what it asks and what each of those words that it asks for earns of it. */
  fit: (asks: Asked, shares: ReadonlyMap<string, number>) => JobFit | undefined;
}

/**
 * The same for the jobs of the job board's table, which has what a job's words earn by the word and
 * not its key terms. So the ones they have are skills and certifications of theirs, as they wrote
 * them, and which it asks for that they don't have isn't known.
 */
export function tableFitter(from: FitAgainst): TableFitter | undefined {
  const against = againstOf(from);
  if (against === undefined) return undefined;
  const { skills, certifications } = from.profile;
  const named = [...skills, ...certifications].map(({ name }) => ({
    name,
    words: tellingWords(keyOf(wordsOf(name))),
  }));
  const fit = (asks: Asked, shares: ReadonlyMap<string, number>) => {
    const byWords = new Map<string, { name: string; weight: number }>();
    for (const { name, words } of named) {
      const its = words.map((word) => shares.get(word) ?? 0);
      const [share = 0] = its;
      const key = words.join(' ');
      // A term's words all earn the same, where "route maps" and "tide planning" aren't "route planning".
      if (share === 0 || its.some((one) => one !== share) || byWords.has(key)) continue;
      byWords.set(key, { name, weight: share * words.length });
    }
    const matched = [...byWords.values()]
      .toSorted((one, other) => other.weight - one.weight)
      .map(({ name }) => name);
    return fitOf(against, asks, { earned: earnedInAll(shares), matched, missing: [] });
  };
  return { words: against.words, fit };
}
