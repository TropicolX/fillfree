import type { DegreeLevel } from '../../engine/degrees';
import { againstOf, type FitAgainst } from './against';
import type { ManyWords } from '../many-words';
import { likenessOfEach } from './titles';

/*
 * The number of a job's fit, from how much of each part someone has: the words it asks for, its
 * title, and what it asks in years, a degree and languages. One posting's fit has it with what's
 * behind it (`fit.ts`). Here it's worked out alone, for the many jobs of the job board's table.
 */

/** How much of the number each part is. */
export const SHARE = { terms: 60, title: 25, asks: 15 };
/**
 * How much is left of the number for a job in a language they don't have: nothing else on a
 * profile makes up for it, and no job like that is a strong fit.
 */
export const WITHOUT_LANGUAGE = 0.5;

/**
 * How much of the terms' part a share of their weight earns: each term counts for less than the
 * last, as a resume says much of what a posting asks in other words. Half of them earns about 70%;
 * all of them, all.
 */
const termsEarned = (share: number): number => 1 - (1 - share) ** 1.7;

/** What a job asks beside its title and words, and what someone has of it. */
interface Met {
  /** How many things it asks of years, a degree and languages, and how many they have. */
  asked: number;
  met: number;
  /** Whether they speak every language it asks for. */
  speaks: boolean;
}

/** What each part adds up to, for a job and someone's profile. */
export interface Counted extends Met {
  /** What the words it asks for earn in all, and what those they use do. */
  total: number;
  earned: number;
  /** How alike its title is to the closest of theirs, or none where it says nothing. */
  title: number | undefined;
}

/** How much of each part they have, 0 to 1: of the title and terms only what the job says. */
export const sharesOf = ({ total, earned, title, asked, met }: Counted) => ({
  terms: total === 0 ? undefined : termsEarned(earned / total),
  title,
  asks: asked === 0 ? 1 : met / asked,
});

/** The points someone has, of those there are, and what they come to of 100. */
export function scoreOf(counted: Counted) {
  const { terms, title, asks } = sharesOf(counted);
  // Years, a degree and languages say too little alone.
  if (terms === undefined && title === undefined) return undefined;
  const most =
    (terms === undefined ? 0 : SHARE.terms) + (title === undefined ? 0 : SHARE.title) + SHARE.asks;
  const points = SHARE.terms * (terms ?? 0) + SHARE.title * (title ?? 0) + SHARE.asks * asks;
  const left = counted.speaks ? 1 : WITHOUT_LANGUAGE;
  return { points, score: Math.round((points / most) * left * 100) };
}

/** What a job asks, with its words only counted. */
export interface Asked {
  title: readonly string[];
  /** What the words it asks for earn in all. */
  total: number;
  years?: number;
  degree?: DegreeLevel;
  languages: readonly string[];
}

export interface Scorer {
  /** The profile's words, as those a posting asks for are compared. */
  words: ReadonlySet<string>;
  /** How alike each of many titles is to the closest of theirs: NaN for one that says nothing. */
  titled: (titles: ManyWords) => Float64Array;
  /** What they have of what a job asks beside its title and words. */
  met: (asks: Pick<Asked, 'years' | 'degree' | 'languages'>) => Met;
  /** A job's score, from what it asks and what they have of it. */
  score: (counted: Counted) => number | undefined;
}

/**
 * Scores many jobs against one profile, each as `fitter` would: nothing for a profile with nothing
 * to measure.
 */
export function scorer(from: FitAgainst): Scorer | undefined {
  const against = againstOf(from);
  if (against === undefined) return undefined;
  const { words, compared, years: have = -1, hasDegree, speaks } = against;
  return {
    words,
    titled: (titles) => likenessOfEach(titles, compared),
    met: ({ years, degree, languages }) => {
      const spoken = languages.filter(speaks).length;
      return {
        asked: Number(years !== undefined) + Number(degree !== undefined) + languages.length,
        met:
          Number(years !== undefined && have >= years) +
          Number(degree !== undefined && hasDegree(degree)) +
          spoken,
        speaks: spoken === languages.length,
      };
    },
    score: (counted) => scoreOf(counted)?.score,
  };
}
