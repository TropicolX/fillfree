import type { Said } from './asks';
import { languageNamed, LANGUAGES } from './words';

/*
 * The languages a line of a posting needs someone to speak. Many a line names one it would only
 * like ("Fluent English; German is a strong plus"), or some of which one will do ("fluent in
 * French or German"), so each is read with the words of its own clause.
 */

/** Words for how well a language is spoken, without which a line's "German" is any German thing. */
const FLUENT =
  /\b(fluen(t|cy)|native|bilingual|proficien(t|cy)|business[- ]level|professional working|speak|speaking|written and spoken|spoken and written)\b/i;

/** The end of what's said of something: nothing after it but the end of a line, or of a clause. */
const LAST = '(?=\\s*(?:$|[.,;!)]))';
/**
 * What a language can be to someone, as a word for it that others use too: "a strong plus", and not
 * "German plus English"; "an asset", and not "asset management".
 */
const THING = '(?:plus|asset|bonus|merit|advantage|benefit)';
const A_PLUS = [
  `(?:(?:an?|of) (?:[\\w-]+ )?|(?:is|are) )${THING}(?! [a-z]*(?:manage|class|scheme|claim))`,
  `${THING}${LAST}`,
  'pluses|bonus points',
].join('|');
const GOOD = '(?:beneficial|useful|helpful|appreciated|valued|welcome)';
/** The same as one word before the end: "French - preferred", and not "preferred experience". */
const WANTED = '(?:preferred|desired|desirable)';
/** What's said of something liked, after its verb: "a plus", "highly valued", "nice". */
const SAID_LIKED = `(?:(?:an?|of) (?:[\\w-]+ )?${THING}|(?:[\\w-]+ )?(?:${GOOD}|${WANTED}|optional|nice|great|good|required))\\b`;
/** The same of one thing alone: "is a plus", "would be nice". */
const IS_LIKED = `(?:is|would be|will be|can be)(?: (?:considered|seen as|regarded as))? ${SAID_LIKED}`;
/**
 * Someone is said to speak a language before it, in the same part of a sentence: "fluent German".
 * Not where speaking it is the thing itself: "fluency in German", "the ability to speak German".
 */
const AFTER_FLUENT = `(?<=\\b(?:${[
  '(?<!\\b[Bb]eing )(?:[Ff]luent|[Pp]roficient)',
  '[Nn]ative',
  '(?<!\\b(?:[Aa]bility|[Bb]eing able) to )[Ss]peak',
].join('|')})\\b[^.;,]*)`;

/** What's said of a language someone needn't have. */
const LIKED = new RegExp(
  `\\b(?:${[
    A_PLUS,
    'meritorious|advantages|advantageous',
    `(?:is|are|be|highly|very|also|most) ${GOOD}|${GOOD}${LAST}`,
    'preferred|preferabl[ey]|preference|ideally|desir(?:ed|able)',
    '(?<!not )optional|(?:nice|good)[- ]to[- ]have|would be (?:great|good|nice)',
    "(?:not(?! (?:only|just))|\\w+n[’']t) (?:\\w+ )?(?:be )?(?:an? )?(?:\\w+ )?(?:required?|requirement|necessary|needed|need|essential|mandatory|must)",
  ].join('|')})\\b`,
  'i',
);
/**
 * A sentence that opens by saying it of all that follows: "Ideally, you speak German", "Plus:
 * German". Not "Plus, you speak German", which says "also".
 */
const OPENS_LIKED =
  /(?:^|[.;!?•|]\s)\s*(?:ideally|preferably|desirable|preferred|optional|(?:nice|good) to have|(?!plus,)(?:a )?(?:plus|bonus))\s*[,:][^.;!?•|]*$/i;

const NAMES = LANGUAGES.join('|');
const NAMED = new RegExp(`\\b(?:${NAMES})\\b`, 'g');
const ONE = `(?:(?:in|fluent|native) )?(?:${NAMES})\\b`;
/** What stands for any of them, last in a list: "or another European language". */
const ANY = '(?:an?|another|any|other|any other|additional)(?: [\\w-]+)? languages?\\b';
const ANOTHER = new RegExp(ANY);
const OTHERS = '(?:any |other |additional |further )+(?:[\\w-]+ )?languages';
const JOINED = '(?:,? (?:and/or|or|and|&) |\\s?/\\s?)';
/** The last of a list has nothing said of it alone: "fluent German and French is a plus" is two. */
const NOT_ALONE = `(?! ${IS_LIKED})`;
/**
 * One, or a list of them: "French, German or Italian", "English/Spanish". A comma starts something
 * else past its "and", and before one where there's a single name so far: "German and English,
 * French is a plus", "German, and French is a plus".
 */
const LIST = new RegExp(
  `${ONE}(?:(?:, ${ONE})+(?:${JOINED}${ONE}${NOT_ALONE})*|(?:(?!, and )${JOINED}${ONE}${NOT_ALONE})*)(?:${JOINED}${ANY}(?! (?:is|are|would|will)\\b))?`,
  'g',
);
/** The same with "or", whatever's in the brackets after each: "German (C1) or French (C1)". */
const CHOICE = new RegExp(
  `${ONE}(?: _+)?(?:, ${ONE}(?: _+)?)*,? (?:and/)?or (?:${ONE}|${ANY})`,
  'g',
);
/** Whether a list has more than commas in it: those alone can be two clauses, "German, French a plus". */
const isJoined = (list: string): boolean => /[&/]|\b(?:and|or)\b/.test(list);
/** Words before some names given as examples: any of them will do, or none. */
const SUCH_AS =
  /\b(?:e\.g|such as|including|particularly|especially|(?:(?:one|two|three)(?: or more)?|any|either|some) of|(?:one|another|additional|other|second|third) (?:[\w-]+ )?language(?=:))\b[^;]*$/i;
/** A bracket after "another language", say, with some of them in it. */
const LANGUAGE_IN_BRACKETS = /\blanguages? \([^()]*$/i;
/** A word for how much, all that can stand before what's said: in "experience not required" it isn't. */
const HOW_MUCH = '(?:(?:[a-z]+ly|very|also|most|much|though|although|while|is|are) )?';
/** What a comma or a dash can come before and still say it of the clause: "German, a plus". */
const SAYS_OF_IT = [
  `(?:[\\w-]+ )?${THING}${LAST}`,
  `${HOW_MUCH}(?:${A_PLUS}|(?:nice[- ]to[- ]have|optional|not required)\\b)`,
  `${HOW_MUCH}(?:${WANTED}|${GOOD})(?:${LAST}|(?= but\\b))`,
  `(?:that|this|it)(?:['’]s| is| would be) ${SAID_LIKED}`,
].join('|');
/**
 * Where one clause of a line ends, its lists and what's in its brackets left out. Not at a comma or
 * a dash before no more than what it says of the clause, unless that begins with a language of its
 * own: "German, French a plus" is two.
 */
const ENDS = new RegExp(
  [
    '[;!?•|]',
    '\\.(?=\\s|$)',
    `(?:,|\\s[-–—])\\s+(?!(?!(?:${NAMES})\\b)(?:${SAYS_OF_IT}))`,
    '\\s(?:but|while|whereas)\\s',
    '\\sand (?=(?:preferably|ideally)\\b)',
    // Past what's said of one, "and" goes on to another: "German is a must and English a plus".
    '(?<=\\b(?:required|requirement|essential|mandatory|necessary|needed|must|plus|asset|bonus|advantage|have|nice|optional|welcome|useful|helpful|beneficial|valued|appreciated|preferred|desired|desirable)) and\\s',
    // Or to something else with its own "is": "fluent German and experience in sales is a plus".
    `${AFTER_FLUENT} and (?=(?:[\\w-]+ ){1,6}${IS_LIKED}|${OTHERS} are ${SAID_LIKED})`,
  ].join('|'),
  'g',
);

const blank = (text: string) => '_'.repeat(text.length);

/** The stretch of a text around a place in it, between the breaks before and after. */
function clauseAt(text: string, at: number): { from: number; words: string } {
  let from = 0;
  for (const { index, 0: mark } of text.matchAll(ENDS)) {
    if (index >= at) return { from, words: text.slice(from, index) };
    from = index + mark.length;
  }
  return { from, words: text.slice(from) };
}

/**
 * Whether one of a list will do: it says "or", or has a slash and English isn't one of them. Two
 * names of one language are no choice: "Mandarin/Chinese".
 */
function anyWillDo(list: string): boolean {
  const names = new Set((list.match(NAMED) ?? []).map(languageNamed));
  if (names.size === 1 && !ANOTHER.test(list)) return false;
  return /\bor\b/.test(list) || (list.includes('/') && !names.has('English'));
}

/** The start of a sentence, or of one part of it. */
const STARTS = /(?:^|[.;!?•|]\s)\s*(?:(?:[Kk]nowledge|[Cc]ommand) of )?$/;
/**
 * A text with its lists blank, whose own commas end no clause: those with an "and" in them, and one
 * that a sentence starts with, "Spanish, French a plus", as nothing is said before its first name.
 */
const listsBlank = (text: string): string =>
  text.replace(LIST, (list, at: number) =>
    isJoined(list) || STARTS.test(text.slice(0, at)) ? blank(list) : list,
  );

/** Whether the clause a place is in says it's only liked. */
const liked = (text: string, at: number): boolean =>
  OPENS_LIKED.test(text.slice(0, at)) || LIKED.test(clauseAt(listsBlank(text), at).words);

/** Whether a language named at a place in a text is needed, `before` being what leads up to it. */
function needed(text: string, at: number, before: string): boolean {
  const lists = [...text.matchAll(LIST)];
  const list = lists.find(({ index, 0: said }) => index <= at && at < index + said.length)?.[0];
  const joined = list !== undefined && isJoined(list);
  if (joined && anyWillDo(list)) return false;
  const isChoice = [...text.matchAll(CHOICE)].some(
    ({ index, 0: said }) => index <= at && at < index + said.length && anyWillDo(said),
  );
  if (isChoice) return false;
  const lead = before + text.slice(0, at);
  const several = (text.match(NAMED)?.length ?? 0) > 1;
  // Not where how well they're spoken comes between: "strong skills such as fluent German".
  const examples = SUCH_AS.exec(lead)?.[0];
  if (several && examples !== undefined && !FLUENT.test(examples)) return false;
  if (several && !joined && LANGUAGE_IN_BRACKETS.test(lead)) return false;
  return !liked(text, at);
}

/** A bracket that opens with what it says, and not with something of its own it says it of. */
const OF_IT = new RegExp(
  `^\\(\\s*(?:${SAYS_OF_IT}|(?:is|are|would|will|not|isn['’]t)\\s|(?:ideally|preferably)\\s*\\))`,
  'i',
);
/** A few words in brackets that say it of what's before them: "(a plus)", "(nice to have)". */
const saysLiked = (bracket: string): boolean =>
  bracket.split(/\s+/).length <= 4 &&
  LIKED.test(bracket) &&
  OF_IT.test(bracket) &&
  !FLUENT.test(bracket) &&
  bracket.match(NAMED) === null;

/**
 * Each language a line needs someone to speak, but English, which anyone reading fillfree does. The
 * first time it's named says whether it's needed: after that it can be a market's or a team's.
 */
export function languagesSaid(line: string): Said<string>[] {
  if (!FLUENT.test(line)) return [];
  // What's in a bracket is read by itself, and the words around it without it.
  const brackets = [...line.matchAll(/\([^()]*\)/g)];
  const outside = line.replace(/\([^()]*\)/g, blank);
  // One that says "a plus" says it of what's named last before it, in its own clause.
  const onlyLiked = brackets.flatMap(({ index, 0: all }) => {
    if (!saysLiked(all)) return [];
    const { from } = clauseAt(listsBlank(outside), index);
    // The last list with an "and" in it, or the last name of one with commas alone.
    const names = [...outside.slice(0, index).matchAll(NAMED)].at(-1);
    const list = [...outside.slice(0, index).matchAll(LIST)].at(-1);
    const before = list !== undefined && isJoined(list[0]) ? list : names;
    return before === undefined || before.index < from ? [] : [before];
  });
  const said = new Map<string, Said<string>>();
  for (const { index, 0: name } of line.matchAll(NAMED)) {
    const says = languageNamed(name);
    if (!said.has(says)) said.set(says, { says, from: index, to: index + name.length });
  }
  return [...said.values()].filter(({ says, from: at }) => {
    if (says === 'English') return false;
    if (onlyLiked.some(({ index, 0: list }) => index <= at && at < index + list.length))
      return false;
    const inside = brackets.find(({ index, 0: all }) => index < at && at < index + all.length);
    if (inside === undefined) return needed(outside, at, '');
    const { index, 0: all } = inside;
    const its = needed(all.slice(1, -1), at - index - 1, line.slice(0, index + 1));
    return its && !liked(outside, index);
  });
}
