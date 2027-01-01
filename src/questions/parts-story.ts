import type { Language } from './language';
import { ASKS } from './parts';
import { LETTER } from './wording';

/*
 * Which parts of a question a story answers one at a time (SPEC 4.14: "Code directs, the AI
 * writes"). "Tell us about a time a plan fell through. What did you do, and how did it end?" is
 * three parts, and the first isn't one for a story: telling it is what answers that. It's left out
 * only where it's plainly that, by what's here, and it stays in any other wording and any other
 * language: a part too many costs a flat sentence, where one too few leaves what they asked
 * unanswered.
 */

/** What only makes telling them to a question: "Can you tell us about a time …?" */
const POLITELY =
  /^(?:can|could|would|will) you (?:please |briefly )?(?=(?:tell|describe|share|give|talk|walk)\b)/i;

/** What comes between telling them to and the story: "us a bit about". */
const SMALL = 'us|me|a|bit|little|more|briefly|in|detail|about|of|with|through';

/** "Your hardest", "the most difficult", "my worst". */
const MOST =
  '(?:your|the) (?:most (?!relevant|recent)\\p{L}+|(?!latest)\\p{L}+est|best|worst|last)';

/** What a story can be of: a time, a problem, a decision. */
const HAPPENED =
  'time|moment|occasion|situation|example|instance|incident|event|experience|project|problem|challenge|obstacle|setback|mistake|failure|conflict|disagreement|decision|achievement|accomplishment|success|crisis';

/** What somebody did, after "you": "built", "have led", "’ve really changed", but not "a boat you used" or "a boss you had". */
const DID =
  "(?: have| had|[’']ve|[’']d)? (?:personally owned|(?:\\p{L}+ly )?(?:(?!(?:used|liked|loved|admired|enjoyed|wanted|needed|expected|earned|attended|completed|received|respected|trusted|owned|lived)(?!\\p{L}))\\p{L}{2,}ed|had(?= to)|built|led|made|ran|took|gave|held|won|lost|wrote|taught|found|set|put|kept|brought|dealt|drove|fought|fell|got|grew|laid|left|overcame|overcome|saw|sold|spent|stood|thought|told|went|did|done|began|broke|chose|caught|cut|felt|heard))";

/** In "a crossing you led", what may come between: anything but what asks, or what no story is of. */
const BETWEEN =
  "(?:,? (?!(?:you|your|what|why|how|few|couple|number|link|links|list|overview|summary|outline|description|explanation|introduction|strengths?|weakness(?:es)?|skills?|qualit(?:y|ies)|qualifications?|values?|hobby|reasons?)(?!\\p{L}))[\\p{L}\\p{N}’'/-]+){0,16}";

/** "An example of your work" is theirs to tell about and no story, and "a project manager" is a person. */
const NOT_THAT = ' (?:of your|managers?|management|levels?|plans?|tools?)(?!\\p{L})';

/** What goes on to ask for more: "including your role", "specifying the tools", "with a focus on". */
const TAKING_IN =
  'including|plus|along with|as well as|with (?:a focus|an emphasis|details)|(?!during|morning|evening)\\p{L}+ing (?:\\p{L}+ ){0,2}(?:your|the|any|what|why|how|which|who)';

/** Said of the past, as what's asked of a story is, and not "How would you fix it?" or "What do you do first?". */
const PAST = `did|was|were|had|happened|went|came|got|made|you${DID}`;

/** What's asked about the job, and not of a story: "Where did you hear about us?", "What made you apply?". */
const ABOUT_US =
  '(?<!(?:tell|with|show|give|walk) )us|our|here|appl(?:y|ied|ying)|(?:this|the) (?:role|job|position|post|vacancy|opening|company|team|opportunity)';

/** What asks for a reason, which nobody can give for a story that isn't told, or for what else they've done. */
const NOT_OF_IT = 'why|(?:have|are) you';

const word = (one: string) => `(?:${one})(?!-?${LETTER})`;
/** ... from its first letter. */
const said = (one: string) => new RegExp(`(?<!${LETTER})${word(one)}`, 'iu');

const STORY = new RegExp(
  `(?:${ASKS.source})(?: ${word(SMALL)})* (?:${[
    `(?:an?|one|${MOST}) (?:(?!${word(`${SMALL}|for|and|who|whose|that|which|your`)})[\\p{L}’'-]+,? ){0,5}${word(HAPPENED)}(?!${NOT_THAT})`,
    `${word(`an?|one|something|${MOST}`)}${BETWEEN} you${word(DID)}`,
    `(?<=about )when you${word(DID)}`,
  ].join('|')})`,
  'iu',
);

/**
 * A comma, but not one that only says more of what it was: in a list ("roles, reporting lines or
 * promotions", and not "your role or the boat"), or before "that you solved", "with no clear owner",
 * "when you were new" or "such as a guide".
 */
const COMMA =
  ',(?! (?:that|such as|like|without|with no|(?:when|where) you (?:were|had))(?!\\p{L})| (?:(?!(?:any|some|your|the|its|what|why|how|when|where|which|who)(?!\\p{L}))[\\p{L}-]+,? ){0,3}or(?!\\p{L}))';

/**
 * What may ask for something more: anything after such a comma, a bracket or a dash, but a length in
 * brackets; and "and", but after "you", in "something clear and useful for them", or where what they
 * did goes on with the story.
 */
const GOES_ON = new RegExp(
  `${COMMA}|[:;–—]|\\s-|\\((?!\\d)|(?<!(?<!${LETTER})you) (?:(?:and|&)(?!${LETTER})(?! you(?!${LETTER})|${word(DID)}|(?<=something \\p{L}+ and) \\p{L}+ for(?!${LETTER}))|${word(TAKING_IN)})`,
  'iu',
);

/** A part that asks for a story and nothing of it yet: "Tell us about a time …", "Describe a project …". */
function asksForStory(asked: string): boolean {
  const part = asked.replace(POLITELY, '');
  const story = STORY.exec(part);
  return story !== null && !GOES_ON.test(part.slice(story.index + story[0].length));
}

/** A part that asks for more of a story: in the past, not about the job or what else they've done, and not only why. */
const asksOfIt = (part: string): boolean =>
  said(PAST).test(part) && !said(ABOUT_US).test(part) && !said(NOT_OF_IT).test(part);

/**
 * The parts a story answers one at a time: all of them but a first that only asks for the story
 * ("Tell us about a time a plan fell through. What did you do, and how did it end?"), as telling it
 * is what answers that. Where nothing after it asks for more of the story, it's all of them.
 */
export function partsOfStory(parts: readonly string[], language: Language = 'en'): string[] {
  const [first = '', ...rest] = parts;
  return language === 'en' && rest.some(asksOfIt) && asksForStory(first) ? rest : [...parts];
}
