import { degreeLevel, type DegreeLevel } from '../../engine/degrees';
import { yearsWith } from '../../engine/years';
import type { Profile } from '../../profiles/profile';
import { keyOf, tellingWords, wordsOf, type PostingAsks, type Term } from './asks';
import { languageOf } from './language';
import { languagesSpoken } from './spoken';
import { languageNamed } from './words';

/*
 * A job's fit against a profile: a number from 0 to 100, what fits, what it asks for that the
 * profile doesn't show, and its words the profile doesn't use. Worked out on the device from
 * what the posting asks (`asksOf`) and the profile alone, so a job and a profile always give the
 * same fit.
 */

/** Something the profile has that the job asks for. */
export type FitPoint =
  /** One of their roles, or their headline or what they want next, has the job's title. */
  | { kind: 'title'; title: string; from: 'role' | 'headline' | 'wants' }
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

/** What a fit is measured against: the profile in use, what they want next, and today. */
export interface FitAgainst {
  profile: Profile;
  /** Their answer to what they want next, where they gave one. */
  wants?: string;
  now: Date;
}

/** A score at or over this is a strong fit, on the highlighter. */
export const STRONG_FIT = 70;
/** A score under this is a weak fit, muted in a list's row. */
export const WEAK_FIT = 50;
const MOST_POINTS = 3;
const MOST_WORDS = 8;
/** How much of the number each part is. */
const SHARE = { terms: 60, title: 25, asks: 15 };
/**
 * How much is left of the number for a job in a language they don't have: nothing else on a
 * profile makes up for it, and no job like that is a strong fit.
 */
const WITHOUT_LANGUAGE = 0.5;
/**
 * How much of the terms' part a share of their weight earns: each term counts for less than the
 * last, as a resume says much of what a posting asks in other words. Half of them earns about 70%;
 * all of them, all.
 */
const termsEarned = (share: number): number => 1 - (1 - share) ** 1.7;

/** How finely a term's weight is shared: into whole numbers, so any order adds up to the same. */
const SHARES = 24;

const DEGREES: readonly DegreeLevel[] = ['associate', 'bachelor', 'master', 'doctorate'];

/** What holds a fit back, from the part that cost it the most points. */
function heldBy(
  part: 'terms' | 'title' | 'asks',
  titleShare: number | undefined,
  gap: Gap | undefined,
): Held | undefined {
  if (part === 'title') return { kind: 'title', part: (titleShare ?? 0) > 0 };
  if (part === 'terms') return { kind: 'terms' };
  return gap === undefined ? undefined : { kind: 'asks', gap };
}

/** The most words a term's key has: three a phrase, hyphens apart. */
const LONGEST_KEY = 6;

/** A profile's words, as terms are compared, as every run of words a term's key could be. */
function phrasesIn(texts: readonly string[]): Set<string> {
  const found = new Set<string>();
  for (const text of texts) {
    const words = keyOf(wordsOf(text)).split(' ');
    for (let at = 0; at < words.length; at += 1) {
      for (let length = 1; length <= LONGEST_KEY && at + length <= words.length; length += 1) {
        found.add(words.slice(at, at + length).join(' '));
      }
    }
  }
  return found;
}

/** Whether a profile says anything a fit can be measured on: a role, a skill, a summary. */
const hasSubstance = ({ experience, skills, summary, headline }: Profile): boolean =>
  experience.length > 0 || skills.length > 0 || summary !== '' || headline !== '';

/** Everything a profile says in words of its own. */
const textsOf = (profile: Profile): string[] => [
  profile.headline,
  profile.summary,
  ...profile.experience.flatMap((role) => [role.title, role.summary, ...role.highlights]),
  ...profile.skills.map((skill) => skill.name),
  ...profile.projects.flatMap((project) => [project.name, project.summary, ...project.highlights]),
  ...profile.certifications.map((certification) => certification.name),
  ...profile.education.flatMap((school) => [school.degree, school.field, ...school.highlights]),
];

/** The languages someone could work in, by their profile: listed there, or written in it. */
export const languagesOf = (profile: Profile): ReadonlySet<string> =>
  languagesSpoken(profile, languageOf(textsOf(profile).join('\n')));

/**
 * A fit for each posting's asks against one profile, compiled once for many jobs. Nothing for a
 * profile with nothing to measure, nor for a posting with neither key terms nor a title to
 * measure: what it asks in years, degree and languages alone says too little.
 */
export function fitter({ profile, wants, now }: FitAgainst) {
  if (!hasSubstance(profile)) return undefined;
  const has = phrasesIn(textsOf(profile));
  const titles = [
    ...profile.experience.map((role) => ({ title: role.title, from: 'role' as const })),
    { title: profile.headline, from: 'headline' as const },
    { title: wants ?? '', from: 'wants' as const },
  ].filter(({ title }) => title !== '');
  const titleSets = titles.map(({ title }) => new Set(keyOf(wordsOf(title)).split(' ')));
  const years = yearsWith(profile, { of: 'all-work' }, now);
  const degrees = profile.education
    .map((school) => degreeLevel(school.degree))
    .filter((level) => level !== undefined)
    .map((level) => DEGREES.indexOf(level));
  const languages = languagesOf(profile);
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
    const fits: FitPoint[] = [];
    const gaps: Gap[] = [];

    // The title: how many of its main words the closest of their titles has.
    const shared = titleSets.map(
      (words) => asks.title.filter((word) => words.has(word)).length / asks.title.length,
    );
    const titleShare = asks.title.length === 0 ? undefined : Math.max(0, ...shared);
    const whole = titles[shared.findIndex((share) => share === 1)];
    if (whole !== undefined) fits.push({ kind: 'title', ...whole });

    // The key terms, by weight: those it asks for, where it says what it asks. A term's weight is
    // shared evenly over its words, and each they use anywhere earns its share.
    const anyAsked = asks.terms.some((term) => term.asked);
    const matched: string[] = [];
    const missing: string[] = [];
    let total = 0;
    let credited = 0;
    for (const term of asks.terms) {
      const { words, found, whole } = read(term);
      if (whole) matched.push(term.shown);
      if (anyAsked && !term.asked) continue;
      const share = Math.round((term.weight * SHARES) / words);
      total += share * words;
      credited += share * found;
      if (found / words < 0.5) missing.push(term.shown);
    }
    const termShare = total === 0 ? undefined : termsEarned(credited / total);
    if (termShare === undefined && titleShare === undefined) return undefined;
    if (matched.length > 0) fits.push({ kind: 'terms', terms: matched.slice(0, 3) });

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
      if (degrees.some((level) => level >= DEGREES.indexOf(degree))) {
        met += 1;
        fits.push({ kind: 'degree', asked: degree });
      } else {
        gaps.push({ kind: 'degree', asked: degree });
      }
    }
    const lacking: Gap[] = [];
    for (const language of asks.languages) {
      asked += 1;
      if (languages.has(languageNamed(language))) {
        met += 1;
        fits.push({ kind: 'language', language });
      } else {
        lacking.push({ kind: 'language', language });
      }
    }
    // First, as it costs the most.
    gaps.unshift(...lacking);

    const parts = [
      { part: 'terms', most: SHARE.terms, share: termShare },
      { part: 'title', most: SHARE.title, share: titleShare },
      { part: 'asks', most: SHARE.asks, share: asked === 0 ? 1 : met / asked },
    ] as const;
    const known = parts.filter((part) => part.share !== undefined);
    const out = known.reduce((sum, { most }) => sum + most, 0);
    const earned = known.reduce((sum, { most, share = 0 }) => sum + most * share, 0);
    const [language] = lacking;
    const left = language === undefined ? 1 : WITHOUT_LANGUAGE;
    const score = Math.round((earned / out) * left * 100);
    // The part that cost it the most points; the first of them where two cost it the same.
    const cost = ({ most, share = 0 }: (typeof known)[number]) => most * (1 - share);
    const costliest = known.reduce((most, part) => (cost(part) > cost(most) ? part : most));
    // What speaking all it asks for would give back, the half that's gone and the languages' own
    // share, against what making up that part would, without them.
    const held =
      language !== undefined &&
      earned * (1 - left) + (SHARE.asks * lacking.length) / asked >= cost(costliest) * left
        ? heldBy('asks', titleShare, language)
        : score === 100
          ? undefined
          : heldBy(costliest.part, titleShare, gaps[0]);
    return {
      score,
      ...(held !== undefined && { held }),
      fits: fits.slice(0, MOST_POINTS),
      gaps: gaps.slice(0, MOST_POINTS),
      words: missing.slice(0, MOST_WORDS),
    };
  };
}
