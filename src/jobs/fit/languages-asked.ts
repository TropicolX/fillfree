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

/** What's said of a language someone needn't have. */
const LIKED = new RegExp(
  `\\b(?:${[
    'plus|bonus|asset|merit|meritorious|advantage(?:s|ous)?|benefit|beneficial|useful|helpful',
    'preferred|preferabl[ey]|preference|ideally|desir(?:ed|able)|appreciated|valued|welcome',
    'optional|(?:nice|good) to have|would be (?:great|good|nice)',
    "(?:not|\\w+n[’']t) (?:\\w+ )?(?:be )?(?:an? )?(?:\\w+ )?(?:required?|requirement|necessary|needed|need|essential|mandatory|must)",
  ].join('|')})\\b`,
  'i',
);

const NAMES = LANGUAGES.join('|');
const NAMED = new RegExp(`\\b(?:${NAMES})\\b`, 'g');
const ONE = `(?:(?:in|fluent|native) )?(?:${NAMES})\\b`;
/** What stands for any of them, last in a list: "or another European language". */
const ANY = '(?:an?|another|any|other|any other|additional)(?: [\\w-]+)? languages?\\b';
const JOINED = '(?:,? (?:and/or|or|and|&) |\\s?/\\s?)';
/** One, or a list of them: "French, German or Italian", "English/Spanish". */
const LIST = new RegExp(`${ONE}(?:(?:, |${JOINED})${ONE})*(?:${JOINED}${ANY})?`, 'g');
/** Whether a list has more than commas in it: those alone can be two clauses, "German, French a plus". */
const isJoined = (list: string): boolean => /[&/]|\b(?:and|or)\b/.test(list);
/** Words before some names given as examples: any of them will do, or none. */
const SUCH_AS = /\b(?:e\.g|such as|including|particularly|especially|one of)\b[^;]*$/i;
/** A bracket after "another language", say, with some of them in it. */
const LANGUAGE_IN_BRACKETS = /\blanguages? \([^()]*$/i;
/**
 * Where one clause of a line ends, its lists and what's in its brackets left out: not at a comma or
 * a dash before no more than what it says of the clause, as in "German, a plus".
 */
const ENDS =
  /[;!?•|]|\.(?=\s|$)|(?:,|\s[-–—])\s+(?!(?:an? )?(?:\w+ )?(?:plus|asset|bonus|advantage|nice to have|optional|not required)\b)|\s(?:but|while|whereas)\s/g;

const blank = (text: string) => '_'.repeat(text.length);

/** The stretch of a text around a place in it, between the breaks before and after. */
function clauseAt(text: string, at: number): string {
  let from = 0;
  for (const { index, 0: mark } of text.matchAll(ENDS)) {
    if (index >= at) return text.slice(from, index);
    from = index + mark.length;
  }
  return text.slice(from);
}

/** Whether one of a list will do: it says "or", or has a slash and English isn't one of them. */
const anyWillDo = (list: string): boolean =>
  /\bor\b/.test(list) || (list.includes('/') && !/\bEnglish\b/.test(list));

/** Whether the clause a place is in says it's only liked. */
const liked = (text: string, at: number): boolean =>
  LIKED.test(
    clauseAt(
      text.replace(LIST, (list) => (isJoined(list) ? blank(list) : list)),
      at,
    ),
  );

/** Whether a language named at a place in a text is needed, `before` being what leads up to it. */
function needed(text: string, at: number, before: string): boolean {
  const lists = [...text.matchAll(LIST)];
  const list = lists.find(({ index, 0: said }) => index <= at && at < index + said.length)?.[0];
  const joined = list !== undefined && isJoined(list);
  if (joined && anyWillDo(list)) return false;
  const lead = before + text.slice(0, at);
  const several = (text.match(NAMED)?.length ?? 0) > 1;
  if (several && SUCH_AS.test(lead)) return false;
  if (several && !joined && LANGUAGE_IN_BRACKETS.test(lead)) return false;
  return !liked(text, at);
}

/** A few words in brackets that say it of what's before them: "(a plus)", "(nice to have)". */
const saysLiked = (bracket: string): boolean =>
  bracket.split(/\s+/).length <= 4 &&
  LIKED.test(bracket) &&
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
  const outside = line.replace(/\([^()]*\)/g, (each) => (saysLiked(each) ? each : blank(each)));
  const said = new Map<string, Said<string>>();
  for (const { index, 0: name } of line.matchAll(NAMED)) {
    const says = languageNamed(name);
    if (!said.has(says)) said.set(says, { says, from: index, to: index + name.length });
  }
  return [...said.values()].filter(({ says, from: at }) => {
    if (says === 'English') return false;
    const inside = brackets.find(({ index, 0: all }) => index < at && at < index + all.length);
    if (inside === undefined) return needed(outside, at, '');
    const { index, 0: all } = inside;
    const its = needed(all.slice(1, -1), at - index - 1, line.slice(0, index + 1));
    return its && !liked(outside, index);
  });
}
