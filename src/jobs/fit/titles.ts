import { type ManyWords, manyWords } from '../many-words';
import { titleWords } from './asks';
import { isSoftware, workOf } from './title-words';

/*
 * How alike the titles of jobs are to someone's (DESIGN 7, "How alike two titles are"), 0 to 1. The
 * kind of work alone says little: a developer of flats and a developer of software share a word.
 */

/** How alike two words are that both say software of some sort, as "web" and "full-stack" do. */
const BOTH_SOFTWARE = 0.7;
/** How alike what a job is in is to someone's title, where it's a skill of theirs. */
const A_SKILL = 0.6;
/** How much what the work is in counts for, where it's another kind of work. */
const OTHER_KIND = 0.4;
/** How alike two titles are that only the kind of work is the same in. */
const KIND_ALONE = 0.2;
/** Past this many main words it's a sentence: only a title that's said in it is alike. */
const LONGEST_TITLE = 4;

/**
 * The main words of many titles, read once for all the times those are measured against a profile:
 * finding them takes longer than all the rest of a job's fit. One that says only a level, such as
 * "Senior", has none.
 */
export const manyTitles = (titles: readonly string[]): ManyWords => manyWords(titles, titleWords);

/** What someone's titles are compared by. */
export interface TheirTitles {
  /** The main words of each. */
  titles: readonly (readonly string[])[];
  /** Every kind of work they do (`workOf`), for a title that says none, such as "Backend". */
  kinds: number;
  /** Their skills, as a title's words are compared: one of one word can be one of those. */
  skills: ReadonlySet<string>;
}

/** One of someone's titles against the words of many. */
interface Compared {
  /** How alike each word is to the nearest in it of what the work is in. */
  like: Float64Array;
  /** For each word, one more than its place among those of it that say what the work is in. */
  at: Uint8Array;
  /** The kinds of work it says. */
  kinds: number;
  /** How many of its words say what the work is in, and which of those are software. */
  count: number;
  software: number;
  /** All its words by their places among the many, where it's a sentence. */
  sentence: readonly number[] | undefined;
}

/** The kinds of work that a title's words say, or many titles' do. */
export const kindsIn = (words: readonly string[]): number =>
  words.reduce((all, word) => all | workOf(word), 0);

/** How alike each title is to the closest of someone's, 0 to 1: NaN for one with no main words. */
export function likenessOfEach(
  { words, counts, places }: ManyWords,
  { titles, kinds: every, skills }: TheirTitles,
): Float64Array {
  const kinds = Uint16Array.from(words, workOf);
  const isSkill = Uint8Array.from(words, (word, at) => Number(kinds[at] === 0 && skills.has(word)));
  const software = Uint8Array.from(words, (word) => Number(isSoftware(word)));
  const known = new Map(words.map((word, at) => [word, at]));

  const compared = titles.map((title): Compared => {
    const its = [...new Set(title.filter((word) => workOf(word) === 0))];
    const isAny = its.some(isSoftware);
    return {
      like: Float64Array.from(words, (word, at) => {
        if (its.includes(word)) return 1;
        if (isAny && software[at] === 1) return BOTH_SOFTWARE;
        return isSkill[at] === 1 ? A_SKILL : 0;
      }),
      at: Uint8Array.from(words, (word) => its.indexOf(word) + 1),
      kinds: kindsIn(title),
      count: its.length,
      software: its.reduce((all, word, at) => (isSoftware(word) ? all | (1 << at) : all), 0),
      sentence:
        title.length > LONGEST_TITLE ? title.map((word) => known.get(word) ?? -1) : undefined,
    };
  });
  /** Whether a word is anything to any of them, as most are nothing to all. */
  const isAnything = Uint8Array.from(words, (_, at) =>
    Number(compared.some((one) => (one.like[at] ?? 0) > 0 || ((kinds[at] ?? 0) & one.kinds) > 0)),
  );

  const alike = new Float64Array(counts.length);
  let from = 0;
  for (let title = 0; title < counts.length; title += 1) {
    const to = from + (counts[title] ?? 0);
    let isAlike = 0;
    let its = 0;
    let count = 0;
    let hasSoftware = 0;
    let hasSkill = 0;
    for (let at = from; at < to; at += 1) {
      const word = places[at] ?? 0;
      const kind = kinds[word] ?? 0;
      isAlike |= isAnything[word] ?? 0;
      its |= kind;
      count += Number(kind === 0);
      hasSoftware |= software[word] ?? 0;
      hasSkill |= isSkill[word] ?? 0;
    }
    let most = from === to ? NaN : 0;
    for (const one of isAlike === 1 ? compared : []) {
      if (one.sentence !== undefined) {
        // One word of it, such as "product", could be anything there.
        if (to - from > 1 && count > 0 && isIn(one.sentence, places, from, to)) most = 1;
        continue;
      }
      // One that says no kind of work, such as "Backend", is of the kinds that they do.
      const isSameKind =
        (its & (one.kinds === 0 ? every : one.kinds)) > 0 || (its === 0 && one.kinds === 0);
      let field = 0;
      if (count > 0) {
        let sum = 0;
        let shared = 0;
        for (let at = from; at < to; at += 1) {
          const word = places[at] ?? 0;
          sum += one.like[word] ?? 0;
          const place = one.at[word] ?? 0;
          if (place > 0) shared |= 1 << (place - 1);
        }
        for (let at = 0; at < one.count; at += 1) {
          if ((shared & (1 << at)) > 0) sum += 1;
          else if (hasSoftware === 1 && (one.software & (1 << at)) > 0) sum += BOTH_SOFTWARE;
          else if (hasSkill === 1) sum += A_SKILL;
        }
        field = sum / (count + one.count);
      }
      const like = isSameKind ? Math.max(field, its > 0 ? KIND_ALONE : 0) : field * OTHER_KIND;
      if (like > most) most = like;
    }
    alike[title] = most;
    from = to;
  }
  return alike;
}

/** Whether a title's words are said in a sentence, one after another. */
function isIn(
  sentence: readonly number[],
  places: ManyWords['places'],
  from: number,
  to: number,
): boolean {
  return sentence.some((_, start) => {
    for (let at = from; at < to; at += 1) {
      if (sentence[start + at - from] !== places[at]) return false;
    }
    return true;
  });
}
