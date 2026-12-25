import type { ProfileTopic } from './classify';

/**
 * Whether a question asks for a profile field, or only has its words in it. "Your city" and "the
 * city you live in" ask for the city; "this role is open to people near Austin or Salt Lake City"
 * has the word and asks something else, and so does "which city would you like to work in?".
 */

/**
 * Words a profile field can come soon after when it's asked for: "your", "which", "please list".
 * "Your" in other languages too, as an email, a LinkedIn or a portfolio is called that in many.
 */
const ASKERS =
  'your|what|which|where|when|please|' +
  'seu|sua|tu|su|votre|ton|ihre?[mn]?|deine?[mn]?|din|ditt|uw|je|jouw|tuo|suo';

/** How many words can stand between one of those, or the question's start, and the field's own. */
const MOST_BETWEEN = 5;

const SPACE = '[^a-z0-9]';
const WORD = String.raw`[a-z0-9][a-z0-9’'-]*`;
const JUST_BEFORE = String.raw`(?:^|\b(?:${ASKERS})\b)${SPACE}*(?:${WORD}${SPACE}+){0,${MOST_BETWEEN}}`;

/** A field's wording, matched only where a question asks for it: near its start, or an asking word. */
export const askedFor = (wording: RegExp): RegExp => new RegExp(JUST_BEFORE + wording.source);

/** Where someone lives, and what they studied: each can also be asked about as a choice. */
const PLACES: ReadonlySet<ProfileTopic> = new Set(['location', 'city', 'region', 'country']);
const STUDIES: ReadonlySet<ProfileTopic> = new Set(['field-of-study', 'degree', 'school']);

/** What they'd like, or have applied for, which no resume says: "discipline of interest". */
const WANTED =
  /\binterest(s|ed|ing)?\b|\bprefer(s|red|ence|ences)?\b|\bdesired\b|\b(first|second) choice\b|\bwould you (most |ideally |rather )*(like|want|love|choose)\b|\byou(['’]d| would) (most |ideally |rather )*(like|love|prefer|choose)\b|\byou want\b|\byou((['’]re| are)? applying| apply| applied) (for|to)\b/;

/** A date or a mark that goes with a degree, or a place's licence: not the degree nor the place. */
const OF_A_STUDY =
  /\bwhen (are|did|do|have|is|was|were|will)\b|\b(what|which) (year|month|date)\b|\b(grades?|gpa|class|classification)\b/;
const OF_A_PLACE = /\blicen[sc]/;

/**
 * Whether a question with a profile field's words asks for something else about it. Not read from
 * an aside, which says how to answer: "Degree (a master's is preferred)" asks for the degree.
 */
export function asksElse(topic: ProfileTopic, asked: string): boolean {
  const words = asked.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
  return (
    (PLACES.has(topic) && (WANTED.test(words) || OF_A_PLACE.test(words))) ||
    (STUDIES.has(topic) && (WANTED.test(words) || OF_A_STUDY.test(words)))
  );
}
