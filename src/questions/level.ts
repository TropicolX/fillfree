/*
 * A question asking their level with a skill (SPEC 4.14's skill check: "level and years as taps"):
 * "What is your level of experience with radar?", "How proficient are you in Icelandic?". The
 * skill it names, read from its wording in code, for the skill check's tap card. A knowledge test
 * ("How would you design a rate limiter?") is a skill check too, but asks what they know, not how
 * well: SPEC 2.4 hands it to them as an assessment, and no skill is read from it here.
 */

/** Where a skill's name ends: the question's end, a mark, or a clause after it. */
const ENDS = String.raw`(?=\s*(?:$|[?,;:(*]|\.(?:\s|$)|\s(?:and|on a scale|from \d|out of)\b))`;

/**
 * Words that name no skill of theirs: the employer and its own things ("our product", "the role",
 * "about our mission"), and a list the form gives ("the following", "each of these", "any of these
 * languages"). Then a pronoun ("us", "it", "them"), but only as the whole of what's named, so "IT
 * security" and "US GAAP" are still skills.
 */
const NOT_A_SKILL = String.raw`(?!(?:our|this|these|those|your|their|about|each|any|all|every|(?:the )?following|the (?:company|role|team|job|position|posting))\b)(?!(?:us|it|them|you|him|her|me)${ENDS})`;

/** The skill's name, never running through someone's: "Northwind's fleet" is theirs. */
const NAME = String.raw`((?:(?!['’]s\b).)+?)`;

/** The words for a level, as "your … with" puts them: "level of experience", "proficiency". */
const LEVEL_NOUNS = String.raw`(?:level of (?:experience|expertise|knowledge|skill|proficiency|familiarity)|proficiency|expertise|familiarity|fluency|skill level|level)`;

/**
 * How a level question names its skill, each a wording of its own, the skill being what each
 * captures. Tried only after the never-guessed questions (`kinds.ts`), as "how familiar are you
 * with…" can name one.
 */
export const LEVEL_ASKED: readonly RegExp[] = [
  // "What is your level of experience with radar?", "Please rate your proficiency in Icelandic".
  new RegExp(
    String.raw`\byour (?:current |overall )?${LEVEL_NOUNS} (?:with|in|using|at)\s+${NOT_A_SKILL}${NAME}${ENDS}`,
    'i',
  ),
  // "How proficient are you in Icelandic?", "How familiar would you say you are with radar?"
  new RegExp(
    String.raw`\bhow (?:proficient|experienced|skilled|fluent|familiar) (?:are you|would you say you are) (?:with|in|using|at)\s+${NOT_A_SKILL}${NAME}${ENDS}`,
    'i',
  ),
  // "How well do you know radar?"
  new RegExp(String.raw`\bhow well do you know\s+${NOT_A_SKILL}${NAME}${ENDS}`, 'i'),
];

/**
 * The skill a question asks their level with, in its own words, where it asks one. Never the
 * employer, where its name is known: "How familiar are you with Northwind?" asks about them, not a
 * skill.
 */
export function levelAsked(question: string, employer?: string): string | undefined {
  const theirs = employer?.trim().toLowerCase();
  for (const wording of LEVEL_ASKED) {
    const named = wording
      .exec(question)?.[1]
      ?.trim()
      .replace(/^the\s+/i, '');
    if (named === undefined || named === '') continue;
    const isTheirs =
      theirs !== undefined && theirs !== '' && `${named.toLowerCase()} `.startsWith(`${theirs} `);
    return isTheirs ? undefined : named;
  }
  return undefined;
}
