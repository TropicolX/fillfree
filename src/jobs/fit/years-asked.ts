import type { Said } from './asks';

/*
 * The years of experience a posting's line asks for. Postings say years of much else: how old
 * someone has to be, how long the company has been there, a degree, a contract.
 */

/** A number of years written as a word, as postings write the smaller ones. */
const NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};
const NUMBER = String.raw`\d{1,2}|${Object.keys(NUMBERS).join('|')}`;
const YEARS = new RegExp(
  String.raw`\b(${NUMBER})\s?\+?\s?(?:(?:-|–|to)\s?(?:${NUMBER})\s?)?\+?\s?(?=(years?)\b)`,
  'gi',
);

/** What comes before a number of years that aren't of experience, up to it. */
const OF_ELSE_BEFORE = [
  // How old: "Age: 18 to 30 years", "aged six weeks to three years". Not what's asked beside that:
  // "of legal age and have 2 years at sea", "2 years in aged care".
  /(?<!\bof[\s-])\bage[ds]?\b(?:[\s:–-]+(?:at least|between(?: \d{1,2} and)?|from|group|is|limit|minimum|must be|of|over|range|under|[a-z\d]+ (?:weeks?|months?) to)\b)*[\s:–-]*$/i,
  // Within what time, how often or for how long: "in the last 3 years", "every 5 years"
  /\b(?:after|each|every|first|lasts?|limited to|next|older than|(?:in|most|over|the|with-?in|your) (?:past|previous|recent)|period of|up to|with-?in)\s+(?:\(\d*\)?\s*)?$/i,
  // How long the company has been there, unless it's said of the applicant, or of nobody
  /\bfor\s+(?:almost|more than|nearly|over)\s+$(?<!(?:\b(?:applicants?|candidates?|must|someone|you)|^\W*(?:experience|have|having|held))\b[^.;]{0,60})/i,
  /\bin (?:business|operation) for\s+$/i,
  // How long the company has done it: "We have 30 years of experience in shipping"
  /\b(?:we|our\s+(?:company|crew|firm|team))(?:['’]ve|\s+(?:brings?|has|have))\s+(?:(?:almost|more than|nearly|over)\s+)?$/i,
];

/**
 * Unless it's work in it, or experience of it: "2 years of university teaching". In "4 year degree
 * or equivalent experience" that's only beside it.
 */
const NOT_ITS_EXPERIENCE = String.raw`(?!\s+(?:administrat\w*|admissions|coach\w*|leadership|lectur\w*|manage\w*|recruit\w*|research\w*|teach\w*)\b(?!\s+(?:certificate|courses?|coursework|degree|diploma)\b))(?!(?:(?!\b(?:and|or|plus|with)\b)[^.;,)\d]){0,40}\bexperience)`;

/** What comes after one, from "years" on. */
const OF_ELSE_AFTER = [
  // How old: "18 years of age", "21 years or older", "the 5-12 year age group"
  /^years?[\s-]+(?:of[\s-]+age|age|old|(?:and|or)\s+older)\b/i,
  // How long since: "founded 10 years ago"
  /^years?\s+ago\b/i,
  // A course: "4 year college degree", "two years of study"
  new RegExp(
    String.raw`^years?['’]?(?:\s*\([^)]{0,40}\))?\s+(?:of\s+)?(?:formal\s+)?(?:apprenticeship|college|degree|education|high school|higher education|post[- ]?secondary|schooling|student teaching|study|university)\b${NOT_ITS_EXPERIENCE}`,
    'i',
  ),
  // How long a job is, or a paper lasts: "one year position", "3 year substitute licence"
  new RegExp(
    String.raw`^year\s+(?:contract|diploma|fixed[- ]term|only|position|program(?:me)?|sub|substitute|temp|temporary)\b${NOT_ITS_EXPERIENCE}`,
    'i',
  ),
];

/**
 * As many years as few jobs ask for, and as people are old and companies have been there. These
 * have to be said to be of experience, or to be asked for.
 */
const SO_MANY = 16;
/** "With over 40 years of experience, Northwind is": the company's own, unless "you" have them. */
const THE_COMPANYS =
  /(?:\b(?:almost|combined|more than|nearly|over)|^\W*with)\s+$(?<!\b(?:applicants?|candidates?|must|someone|you)\b(?:(?!\b(?:company|crew|firm|team)\b(?!\s+(?:lead\w*|manager|member|player)\b))[^.;]){0,60})/i;
/** Asked for all the same, in so many words: "Over 20 years of experience required". */
const REQUIRED_BEFORE = /\brequir\w*[^.;,]{0,20}$/i;
const REQUIRED_AFTER = /^years?\b[^.;,]{0,60}\b(?:needed|required)\b/i;
/** "Must be at least 18 years" is how old, whatever the line goes on to say. */
const MUST_BE =
  /(?<!\bexperience\s+)\bmust be\s+(?:(?:a|at least|min\.?|minimum|of|over)\s+){0,3}$/i;
const OF_EXPERIENCE =
  /^years?\b(?!,|\s+to\b)(?:(?!\b(?:have|having|no|with|years?)\b)[^.;\d]){0,70}\bexperience/i;
const EXPERIENCE_OF = /(?<!\b(?:no|without)\s(?:[a-z]+\s){0,2})\bexperience\b[^.;]{0,20}$/i;
/** "Minimum 20 years in electrical engineering", "must have 20 years", or a line's own start. */
const ASKED =
  /(?:^\W*|\b(?:at least|min\.?|minimum)(?:\s+of)?\s+|\b(?:requires?|must\s+have|you(?:['’]ve|\s+have))\s+)$/i;
const DOING = /^years?\s+(?:as|in|of|[a-z]+ing)\b/i;

/** Whether years so said, between these words, are of experience it asks for. */
function areAsked(years: number, before: string, after: string): boolean {
  if (OF_ELSE_BEFORE.some((says) => says.test(before))) return false;
  if (OF_ELSE_AFTER.some((says) => says.test(after))) return false;
  if (years < SO_MANY) return true;
  return (
    !MUST_BE.test(before) &&
    (!THE_COMPANYS.test(before) || REQUIRED_BEFORE.test(before) || REQUIRED_AFTER.test(after)) &&
    (OF_EXPERIENCE.test(after) ||
      EXPERIENCE_OF.test(before) ||
      (ASKED.test(before) && DOING.test(after)))
  );
}

/** How much of a line is looked at on each side of a number of years: more than any of these take. */
const NEAR = 100;

/** Each number of years of experience a line asks for: a range's low end. */
export const yearsSaid = (line: string): Said<number>[] =>
  [...line.matchAll(YEARS)].flatMap((match) => {
    const [said, count = '', word = ''] = match;
    const [from, to] = [match.index, match.index + said.length];
    const says = NUMBERS[count.toLowerCase()] ?? Number(count);
    return areAsked(says, line.slice(Math.max(0, from - NEAR), from), line.slice(to, to + NEAR))
      ? [{ says, from, to: to + word.length }]
      : [];
  });
