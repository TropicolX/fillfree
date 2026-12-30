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

/**
 * How much of what a job asks someone is taken to have before any of it is read, by how alike its
 * title is to theirs: what they have of the postings that say plenty.
 */
const EXPECTED = { least: 0.05, alike: 0.25 };
/**
 * How much of a posting's words that counts for, in what words earn (`shares.ts`): some six asked
 * for. A posting says about three times it, and one that says a word or two is told by it.
 */
const EXPECTED_FOR = 300;

/** How much of the terms' part someone has, 0 to 1. */
function termsHad({ total, earned, title = 0 }: Counted): number {
  const expected = EXPECTED.least + EXPECTED.alike * title;
  return termsEarned((earned + EXPECTED_FOR * expected) / (total + EXPECTED_FOR));
}

/**
 * The points someone has, of 100, and what's left of them without a language it needs. A part the
 * job says nothing of earns nothing, as nothing shows that it's theirs.
 */
export function scoreOf(counted: Counted) {
  const { total, title, asked, met, speaks } = counted;
  // Years, a degree and languages say too little alone.
  if (total === 0 && title === undefined) return undefined;
  const points =
    SHARE.terms * termsHad(counted) +
    SHARE.title * (title ?? 0) +
    SHARE.asks * (asked === 0 ? 1 : met / asked);
  return { points, score: Math.round(points * (speaks ? 1 : WITHOUT_LANGUAGE)) };
}

/**
 * The points each part costs a fit for what they don't have of it, and those it costs that the job
 * says `little`: too few words to tell by, or a title with none. Where it does, what its words cost
 * is only what having them all would add.
 */
export function costsOf(counted: Counted) {
  const { total, earned, title, asked, met } = counted;
  const saysLittle = total < EXPECTED_FOR;
  const most = saysLittle ? termsHad({ ...counted, earned: total }) : 1;
  const had = saysLittle ? termsHad(counted) : termsEarned(earned / total);
  return {
    terms: SHARE.terms * (most - had),
    title: SHARE.title * (1 - (title ?? 1)),
    asks: asked === 0 ? 0 : SHARE.asks * (1 - met / asked),
    little: SHARE.terms * (1 - most) + (title === undefined ? SHARE.title : 0),
  };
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

/** Whether a job asks for any years: "0 to 2 years" asks for none, so there's nothing to meet. */
export const asksForYears = (years: number | undefined): years is number =>
  years !== undefined && years > 0;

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
        asked: Number(asksForYears(years)) + Number(degree !== undefined) + languages.length,
        met:
          Number(asksForYears(years) && have >= years) +
          Number(degree !== undefined && hasDegree(degree)) +
          spoken,
        speaks: spoken === languages.length,
      };
    },
    score: (counted) => scoreOf(counted)?.score,
  };
}
