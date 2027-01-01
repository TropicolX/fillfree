import { any, curled } from '../../writing/made-up-words';
import { numbersIn } from '../facts';
import type { AskStep, Choice, ModelPrepared } from './prepare';

/*
 * What a card takes of the steps their AI suggested (SPEC 4.14): short enough to read at a glance,
 * told as somebody would tell it, and with nothing in them that the person would have to look up.
 */

/** The most steps, the most to tap in each kind of step, and the fewest worth showing. */
const MOST_STEPS = 2;
const MOST_CHOICES = 6;
const MOST_SCENES = 3;
const FEWEST = 2;
/** The most characters of a prompt and of a choice's words, and the most words of a scene. */
const LONGEST_PROMPT = 160;
const LONGEST_NAME = 120;
const LONGEST_SCENE = 60;

/** A line as the card shows it: on one line, with curly apostrophes and no full stop hanging on. */
const lineOf = (words: string): string => words.trim().replace(/\s+/g, ' ').replace(/'/g, '’');
const nameOf = (words: string): string =>
  lineOf(words)
    .replace(/^[-–•*]\s*/u, '')
    .replace(/(?<!\.)\.$/u, '');

/**
 * How to tap, which the card says itself: "Tap all that fits.", "Pick the closest match." Each is a
 * sentence of its own, so "How did Northwind Inc. choose…" is left whole.
 */
const HOW_TO_TAP = /(?:(?<=[.?!])\s+(?:Tap|Pick|Choose|Select)\b[^.?!]*(?:[.!]+|$))+$/u;
const promptOf = (words: string): string => lineOf(words).replace(HOW_TO_TAP, '');

/** As compared: small letters and digits alone, and the marks that tell "C++" and "C#" from "C". */
const plain = (words: string): string =>
  words
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();

/** An address, a tag or words in brackets to fill in: nothing anybody says of their work. */
const NOT_SAID = /https?:|www\.|@\w|[[\]{}<>]/u;

/**
 * The card adds its own way out to each step, so none comes from their AI. Only where nothing else
 * is said after it: "other teams see it first" is an answer.
 */
const WAY_OUT =
  /^(?:none of (?:these|the above)\b|(?:something else|other|not applicable|n\/?a|skip(?: this)?)(?=\s*(?:[^\p{L}\p{N}\s-]|-\s|$)))/iu;

/** What's on a poster and in no mouth: a virtue, a benefit, or "why, not just what". */
const ON_A_POSTER = any(
  'timely|well-defined|well-structured|seamless(?:ly)?|robust|scalab\\p{L}+|best practices?|high-quality',
  'ensur(?:e|es|ed|ing)|foster(?:s|ed|ing)?|leverag\\p{L}+|streamlin\\p{L}+|proactive(?:ly)?|effective(?:ly)?',
  'clear communication|open communication|continuous improvement|a culture of|not (?:just|only)',
);

/**
 * A number nobody said: the person would have to look it up before they could say it's so. One
 * digit alone is counted on a hand, as "4 of us", and "5%" or "2.5" isn't.
 */
const countsUp = (words: string, known: ReadonlySet<string>): boolean =>
  [...numbersIn(words)].some((number) => !/^\d$/.test(number) && !known.has(number));

/** One choice as the card shows it, or none where it isn't one to offer. */
function choiceHeld(
  { name, scene }: { name: string; scene: string },
  known: ReadonlySet<string>,
): Choice | undefined {
  const words = nameOf(name);
  const told = lineOf(scene);
  const all = `${words} ${told}`;
  if (words === '' || words.length > LONGEST_NAME || WAY_OUT.test(words)) return undefined;
  if (told.split(' ').length > LONGEST_SCENE) return undefined;
  if (NOT_SAID.test(all) || countsUp(all, known) || ON_A_POSTER.test(curled(all))) return undefined;
  return told === '' ? { name: words } : { name: words, scene: told };
}

/**
 * The steps a card asks, of those their AI suggested: two at most, each with two choices or more
 * once what can't be offered is gone. `known` is what they've said already, whose numbers a choice
 * may have.
 */
export function stepsHeld(steps: ModelPrepared['steps'], known: string): AskStep[] {
  const numbers = numbersIn(known);
  return steps
    .slice(0, MOST_STEPS)
    .map(({ prompt, many, choices }): AskStep => {
      const seen = new Set<string>();
      const held = choices
        .map((choice) => choiceHeld(choice, numbers))
        .filter((choice) => choice !== undefined)
        .filter(({ name }) => {
          const key = plain(name);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      // Counted over what's shown: one that's cut has no say in how the step is tapped.
      const shown = held.slice(0, MOST_CHOICES);
      const scenes = shown.filter(({ scene }) => scene !== undefined).length;
      const isScenes = scenes * 2 > shown.length;
      return {
        prompt: promptOf(prompt),
        // A scene is read whole before it's said to be true, and tapped alone.
        many: many && scenes === 0,
        choices: isScenes ? shown.slice(0, MOST_SCENES) : shown,
      };
    })
    .filter(
      ({ prompt, choices }) =>
        prompt !== '' &&
        prompt.length <= LONGEST_PROMPT &&
        !NOT_SAID.test(prompt) &&
        choices.length >= FEWEST,
    );
}
