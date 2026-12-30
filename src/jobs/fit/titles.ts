import { type ManyWords, manyWords } from '../many-words';
import { titleWords } from './asks';
import { fieldOf, isSentence, isSoftware, kindOf, workOf } from './title-words';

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
/**
 * The main words of many titles, read once for all the times those are measured against a profile:
 * finding them takes longer than all the rest of a job's fit. One that says only a level, such as
 * "Senior", has none.
 */
export const manyTitles = (titles: readonly string[]): ManyWords => manyWords(titles, titleWords);

/** What someone's titles are compared by. */
export interface TheirTitles {
  /** The main words of the title of each of their roles. */
  roles: readonly (readonly string[])[];
  /** Those of what they say of themselves and of what they want next (`titlesIn`). */
  said: readonly (readonly string[])[];
  /** Every kind of work they do (`kindOf`), for a title that says none, such as "Backend". */
  kinds: number;
  /** Their skills, as a title's words are compared: one of one word can be one of those. */
  skills: ReadonlySet<string>;
}

/**
 * One of someone's titles, by the words that are anything to any of theirs (`likenessOfEach`), each
 * by its number: 0 is any other word.
 */
interface Compared {
  /** How alike each word is to the nearest in it of what the work is in. */
  like: Float64Array;
  /** For each word, one more than its place among those of it that say what the work is in. */
  at: Uint8Array;
  /** The kind of work it says. */
  kind: number;
  /** How many of its words say what the work is in, and which of those are software. */
  count: number;
  software: number;
  /** All its words, where they say it themselves. */
  said: readonly number[] | undefined;
  /** Whether that's a sentence, and not a title or little more. */
  isSentence: boolean;
}

/** Every kind of work that some titles say, by the main words of each. */
export const kindsOf = (titles: readonly (readonly string[])[]): number =>
  titles.reduce((all, words) => all | kindOf(words), 0);

/** How alike each title is to the closest of someone's, 0 to 1: NaN for one with no main words. */
export function likenessOfEach(
  { words, counts, places }: ManyWords,
  { roles, said, kinds: every, skills }: TheirTitles,
): Float64Array {
  const kinds = Uint16Array.from(words, workOf);
  // Of all the words there are, few are anything to someone's titles: each of those gets a number.
  const theirs = new Set([...roles, ...said].flat());
  const near = [''];
  const numbers = Uint16Array.from(words, (word) =>
    theirs.has(word) || skills.has(word) || isSoftware(word) ? near.push(word) - 1 : 0,
  );
  const numberOf = new Map(near.map((word, number) => [word, number]));
  const isSkill = near.map((word) => workOf(word) === 0 && skills.has(word));
  const software = near.map(isSoftware);

  const compare = (title: readonly string[], isSaid: boolean): Compared => {
    // One that says its kind of work alone is in that.
    const field = fieldOf(title);
    const its = [...new Set(field.length > 0 ? field : title)];
    const isAny = its.some(isSoftware);
    return {
      like: Float64Array.from(near, (word, number) => {
        if (its.includes(word)) return 1;
        if (isAny && software[number] === true) return BOTH_SOFTWARE;
        return isSkill[number] === true ? A_SKILL : 0;
      }),
      at: Uint8Array.from(near, (word) => its.indexOf(word) + 1),
      kind: kindOf(title),
      count: its.length,
      software: its.reduce((all, word, at) => (isSoftware(word) ? all | (1 << at) : all), 0),
      said: isSaid ? title.map((word) => numberOf.get(word) ?? -1) : undefined,
      isSentence: isSaid && isSentence(title),
    };
  };
  const compared = [
    ...roles.map((title) => compare(title, false)),
    ...said.map((title) => compare(title, true)),
  ];
  const anyKind = compared.reduce((all, { kind }) => all | kind, 0);

  const alike = new Float64Array(counts.length);
  let from = 0;
  for (let title = 0; title < counts.length; title += 1) {
    const to = from + (counts[title] ?? 0);
    let isAlike = 0;
    let its = 0;
    for (let at = from; at < to; at += 1) {
      const word = places[at] ?? 0;
      const kind = kinds[word] ?? 0;
      isAlike |= (numbers[word] ?? 0) | (kind & anyKind);
      // The last that says one, as `kindOf` has it.
      if (kind > 0) its = kind;
    }
    if (isAlike === 0) {
      alike[title] = from === to ? NaN : 0;
      from = to;
      continue;
    }
    const all: number[] = [];
    /** Those of them that say what it's in. */
    const field: number[] = [];
    for (let at = from; at < to; at += 1) {
      const word = places[at] ?? 0;
      const number = numbers[word] ?? 0;
      all.push(number);
      if (its === 0 || kinds[word] !== its) field.push(number);
    }
    // One that says its kind of work alone is in that.
    const says = field.length > 0 ? field : all;
    const hasSoftware = says.some((number) => software[number]);
    const hasSkill = says.some((number) => isSkill[number]);
    let most = 0;
    for (const one of compared) {
      // One that says no kind of work, such as "Backend", is of the kinds that they do.
      const isSameKind =
        (its & (one.kind === 0 ? every : one.kind)) > 0 || (its === 0 && one.kind === 0);
      // "Product manager at a startup" is a product manager. One word of it, such as "product",
      // could be anything there.
      const canBeIn = all.length > 1 && field.length > 0 && (isSameKind || one.isSentence);
      if (canBeIn && one.said !== undefined && isIn(one.said, all)) {
        most = 1;
        break;
      }
      if (one.isSentence) continue;
      let sum = 0;
      let shared = 0;
      for (const number of says) {
        sum += one.like[number] ?? 0;
        const place = one.at[number] ?? 0;
        if (place > 0) shared |= 1 << (place - 1);
      }
      for (let at = 0; at < one.count; at += 1) {
        if ((shared & (1 << at)) > 0) sum += 1;
        else if (hasSoftware && (one.software & (1 << at)) > 0) sum += BOTH_SOFTWARE;
        else if (hasSkill) sum += A_SKILL;
      }
      const share = sum / (says.length + one.count);
      const like = isSameKind ? Math.max(share, its > 0 ? KIND_ALONE : 0) : share * OTHER_KIND;
      if (like > most) most = like;
    }
    alike[title] = most;
    from = to;
  }
  return alike;
}

/** Whether a title's words are in what someone says, one after another. */
const isIn = (said: readonly number[], title: readonly number[]): boolean =>
  said.some((_, start) => title.every((word, at) => said[start + at] === word));
