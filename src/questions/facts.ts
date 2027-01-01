import { z } from 'zod';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import type { Said } from '../bank/entry';
import {
  hasGeneralSums,
  madeGeneral,
  numberOf,
  SUMS_WORDS,
  withoutSizes,
} from '../writing/figures';
import { keptIn, peopleIn, saidByRole } from '../writing/people';

/**
 * What the model heard in a told story (SPEC 4.14, "Check the facts"). Plain, with no lengths or
 * counts, as strict structured outputs want: code holds each fact to the story (`factsHeld`).
 */
export const ModelFacts = z.object({ facts: z.array(z.string()) });
export type ModelFacts = z.infer<typeof ModelFacts>;

const SYSTEM =
  'You read a story a person told about something that happened at work or elsewhere, and list ' +
  'the facts in it that an answer to a job application question could use: what they did, how ' +
  'many, how long, by when, what changed. Each fact is a few words in their own terms, such as ' +
  '"led 4 people" or "2 weeks before launch". Never make a claim stronger than the story: if ' +
  'they helped, they helped, and never led. Never add a number, a name or a result the story ' +
  "doesn't say. Give two to six facts, or none if the story has none.";

/** What's known of a story's words before they're heard. */
export interface Hearing {
  /** What's named that isn't a person: what the profile in use names (`namedOn`). */
  known?: readonly string[];
  /** Who the people in it are, as the person said on the story card. */
  told?: readonly Said[];
}

/**
 * The one request that hears a story's facts, for the person to check (SPEC 4.14), with other
 * people in it said by who they are, never by name, as the person said where they did: the facts
 * it hears say them so too.
 */
export function hearTask(words: string, { known = [], told = [] }: Hearing = {}): Task<ModelFacts> {
  // Its sums of money by how big they are, as a story just told has said nothing otherwise.
  const general = madeGeneral(words);
  const story = saidByRole(general, peopleIn([general], known, told), [...known, ...keptIn(told)]);
  const sums = hasGeneralSums(story) ? ` ${SUMS_WORDS}` : '';
  return {
    name: 'hear a story',
    // A light task: Chrome's built-in AI takes it where it's ready, to save free requests.
    needs: { structured: true, inputTokens: 300 + Math.ceil(story.length / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({
          system: SYSTEM,
          task: `List the facts in the story above.${sums}`,
          pages: [{ source: 'a story the person told', text: story }],
        }),
        name: 'story_facts',
        schema: ModelFacts,
        ...(signal === undefined ? {} : { signal }),
      });
      return {
        value: answer.value,
        model: answer.model,
        ...(answer.usage ? { usage: answer.usage } : {}),
      };
    },
  };
}

/** The most facts the check offers, and the most characters in one. */
const MOST_FACTS = 6;
const LONGEST_FACT = 60;

/** Numbers said in words, as the digits they are, so "four of us" gives a fact's 4. */
const IN_WORDS: Readonly<Record<string, string>> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  dozen: '12',
  thirteen: '13',
  fourteen: '14',
  fifteen: '15',
  sixteen: '16',
  seventeen: '17',
  eighteen: '18',
  nineteen: '19',
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
  sixty: '60',
  seventy: '70',
  eighty: '80',
  ninety: '90',
  hundred: '100',
};
/** What a scale after a number multiplies it by: "£30k" is 30000, and so is "30 thousand". */
const SCALES: Readonly<Record<string, number>> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  bn: 1e9,
  billion: 1e9,
  hundred: 100,
};
/**
 * A number in digits, as its language writes it: thousands grouped by spaces or apostrophes
 * ("200 000", "12'000"), with a decimal part or not, where no word, hyphen or digit runs on from
 * it, nor another group cut off from it, as "3 100-person teams" is two numbers and "1 000
 * 000-strong" never 1000; else grouped by commas or dots, or not.
 */
const DIGITS = String.raw`\d{1,3}(?:[ '’\u00a0\u202f]\d{3})+(?:[.,]\d+)?(?![\d\p{L}-]|[ '’\u00a0\u202f.,]\d)|\d+(?:[.,]\d+)*`;
const NUMBER = new RegExp(
  // A number in words is one only as a whole word, in any language's letters: "tenía" isn't "ten".
  `(${DIGITS}|(?<![\\p{L}\\p{N}])(?:${Object.keys(IN_WORDS).join('|')})(?![\\p{L}\\p{N}]))` +
    '(?:\\s*(thousand|million|billion|hundred|percent|per cent)\\b|(k|m|bn|\\s?%)(?![a-z]))?',
  'giu',
);

/** Each number some words say, as said ("30k", "four"), and what it's worth (`numbersIn`). */
export const figuresIn = (words: string): { said: string; value: string }[] =>
  [...words.matchAll(NUMBER)].map(([whole, said = '', scale = '', short = '']) => ({
    said: whole.trim(),
    value: valueOf(said, scale, short),
  }));

/**
 * The numbers some words say, each as what it's worth: in digits, read as its language writes it
 * (`numberOf`: a chip's "200.000" is a draft's "200,000"), with its scale multiplied in, and a
 * share kept as one ("30%" is "30 per cent", and "12,5 %" is "12.5%"), so a fact's "£30k" is
 * never the story's "£30".
 */
export const numbersIn = (words: string): Set<string> =>
  new Set(figuresIn(words).map(({ value }) => value));

/** What a number `NUMBER` found is worth, its scale multiplied in, a share kept as one. */
function valueOf(said: string, scale: string, short: string): string {
  const word = IN_WORDS[said.toLowerCase()];
  const base = word === undefined ? numberOf(said) : Number(word);
  const by = (scale || short).trim().toLowerCase();
  if (by === '%' || by === 'percent' || by === 'per cent') return `${String(base)}%`;
  return String(base * (SCALES[by] ?? 1));
}

/**
 * Some words with each number they say that isn't `given` put as `marker`, its scale with it
 * ("30k", "40%"). "One" stays, as too common a word to be a claim ("one night").
 */
export const heldBack = (words: string, given: ReadonlySet<string>, marker: string): string =>
  words.replace(NUMBER, (whole: string, said?: string, scale?: string, short?: string) => {
    const value = valueOf(said ?? '', scale ?? '', short ?? '');
    return value === '1' || given.has(value) ? whole : marker;
  });

/**
 * Claims a fact can make stronger than the story did, each with every form of its verb: a fact
 * using one is kept only where the story uses it too (SPEC 4.14: "I helped" never becomes "I led").
 */
export const CLAIMS: readonly RegExp[] = [
  /\b(led|lead|leads|leading|leader)\b/i,
  /\bmanag(e|ed|es|ing|er)\b/i,
  /\b(ran|run|runs|running)\b/i,
  /\bown(ed|s|ing|er|ership)?\b/i,
  /\bhead(ed|s|ing)?\b/i,
  /\bdirect(ed|s|ing|or)?\b/i,
  /\bfound(ed|er|ing)\b/i,
  /\b(built|build|builds|building)\b/i,
  /\bcreat(e|ed|es|ing)\b/i,
  /\blaunch(ed|es|ing)?\b/i,
  /\bdesign(ed|s|ing)?\b/i,
  /\b(drove|drive|drives|driving|driven)\b/i,
  /\b(oversaw|oversee|oversees|overseeing|overseen)\b/i,
  /\bsupervis(e|ed|es|ing|or|ion)\b/i,
  /\bspearhead(ed|s|ing)?\b/i,
  /\bin charge\b/i,
  /\bchampion(ed|s|ing)?\b/i,
  /\barchitect(ed|s|ing)?\b/i,
  /\borchestrat(e|ed|es|ing)\b/i,
  /\bpioneer(ed|s|ing)?\b/i,
  /\b(alone|single-handedly|by myself|sole|solely)\b/i,
];

/**
 * Whether a fact says only what the story does: its numbers (`said`, the story's), and its claims.
 */
export function heldTo(fact: string, story: string, said: ReadonlySet<string>): boolean {
  if ([...numbersIn(fact)].some((number) => !said.has(number))) return false;
  return CLAIMS.every((claim) => !claim.test(fact) || claim.test(story));
}

/**
 * What the check offers of what the model heard: each fact a few words, said once, at most six,
 * and held to the story, with no figure it doesn't give and no claim stronger than it makes. A
 * fact the story never said is never offered, so it can't reach an answer by a tap.
 */
export function factsHeld(facts: readonly string[], words: string): string[] {
  const said = numbersIn(words);
  const seen = new Set<string>();
  return facts
    .map((fact) => fact.trim().replace(/\s+/g, ' '))
    .filter((fact) => {
      const key = fact.toLowerCase();
      if (fact === '' || fact.length > LONGEST_FACT || seen.has(key)) return false;
      // A sum made general, copied as it was sent, is never offered.
      if (hasGeneralSums(fact)) return false;
      seen.add(key);
      // A sum heard by how big it is may be said so ("a five-figure saving"), and only so.
      return heldTo(withoutSizes(fact, words), words, said);
    })
    .slice(0, MOST_FACTS);
}

/**
 * What fillfree heard in a story, for the person to check (SPEC 4.14): the facts from their AI
 * (`ask` runs the request), held to their words, with the people in it as they said.
 * None where the request fails: the step is then left out, as it is with no AI.
 */
export async function hearStory(
  words: string,
  ask: (task: Task<ModelFacts>) => Promise<ModelFacts>,
  hearing: Hearing = {},
): Promise<string[]> {
  const heard = await ask(hearTask(words, hearing)).catch(() => undefined);
  return heard === undefined ? [] : factsHeld(heard.facts, words);
}
