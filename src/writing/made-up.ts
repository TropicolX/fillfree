import { figuresIn, numbersIn } from '../questions/facts';
import { withoutPointingBack, withoutSizes } from './figures';
import { claimsOf } from './claims';
import { namesBeyond } from './given';
import type { Language } from '../questions/language';
import { shareOf, stemOf } from './kept';
import {
  ALONGSIDE,
  any,
  anyJoined,
  curled,
  DONE,
  DOING,
  HE_OR_SHE,
  NEXT_DONE,
  NO_DOING,
  NOT_IN_THE_STORY,
  NOT_ALL_WELL,
  PEOPLE,
  RESULTS,
  SAME_TIME,
  SOMEONE_DOES,
  THOUGHTS,
  TIME,
  USED,
  WITH_SOMEONE,
  type Group,
} from './made-up-words';
import { sentencesOf } from './tell-tales';

/*
 * What a draft says happened that they never gave (SPEC 2.4, 4.14: "Only from them"). Their AI may
 * add a reason, a feeling or an opinion, and those are marked for them to read; what happened,
 * where, who with, how long it took and how it ended is theirs alone, and code holds a draft to it.
 *
 * Code can't know that a sentence is so. It knows what an AI adds: someone else, a call or an email,
 * a late night, a check, praise at the end. A draft with a word of one is held to what they gave
 * having a word of it too. An answer in another language is held to its numbers and its names.
 */

export type MadeUpKind =
  | 'a number'
  | 'a name'
  | 'a person'
  | 'he or she'
  | 'something done'
  | 'a length of time'
  | 'a result'
  | 'a bigger part'
  | 'a better ending'
  | 'their product';

export interface MadeUp {
  what: MadeUpKind;
  /** The words that say it, as the draft does. */
  words: string;
}

export interface Given {
  /** What they tapped, typed or said for this answer, all of it. */
  told: string;
  /** How it ended, as they gave it, where the draft tells a story. */
  ending?: string;
  /** The question, for who it says is in the story: "a difficult customer". */
  asked?: string;
  /** What else is known: their resume, the question, the job. It accounts for names and numbers. */
  known?: string;
  /** The company applied to. */
  company?: string;
  /** Their words with their sums of money as they told them, which a draft may say by size. */
  sums?: string;
  /** Whether the draft is in English. */
  isEnglish?: boolean;
}

/** Two of something, with no number in it. */
const TWO = any('twice|both|second|couple|pair|another');

const HOURS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve'.split('|');

/** What can follow an hour and never a count: "at 3 we had customers", "à 3 heures". */
const NO_THING = String.raw`(?:[ap]\.?m|ish|h|heures|uhr|o’?clock|all|some|no|in|on|at|by|to|till|until|from|before|after|and|or|but|so|then|when|while|as|because|if|for|with|every|most|each|an?|the|that|this|my|our|his|her|their|last|next|i|we|they|he|she|it|is|was|were)(?!\p{L})`;

/** What ends as a plural does, and is none: "at 3 nobody was left". */
const NO_PLURAL = String.raw`(?:was|is|has|does|this|us|always|sometimes)(?!\p{L})`;

/** A word between a number and what it counts: "3 new starters", "3 on-site engineers". */
const OF_WHICH = String.raw`(?!${NO_THING}(?!-\p{L}))`;

/** A clock's minutes, and the end of a range, which can be hours worked: "9 to 5 weekdays". */
const NO_COUNT = String.raw`(?<![:.]\p{N}{2}|\p{N}(?: ?[ap]\.?m)?(?:[-–]| to |-to-)\p{N}{1,2})`;

/** What makes a number plainly a count: "3 crews", "3 new starters", "a 3-day course", "3%". */
const OF_THINGS = String.raw`${NO_COUNT}(?:[%+]|-(?!(?:ish|to|till|until|o’?clock)(?!\p{L}))\p{L}|(?!${NO_THING})\p{L}| ${OF_WHICH}(?:${OF_WHICH}[\p{L}’-]+ ){0,2}(?:people|men|women|children|staff|(?!${NO_PLURAL})[\p{L}’-]*[^s\P{L}]s)(?!\p{L}))`;

/** What a number after it says which of: "a Level 3 Diploma", "Technician 2". It's no time either. */
const WHICH = String.raw`(?<!(?<!\p{L})(?:level|class|band|grade|tier|year|stage|phase|step|part|figure|type|engineer|technician|operator|analyst|specialist) )`;

/**
 * The times of day a text says whose number is known only as how many of something: "3am", of
 * someone who led 3 crews. Said in any way that isn't plainly a count, it can have been a time. One
 * whose number isn't known at all is a number made up already, but for a 1, which is never one.
 */
const timesOfDayBeyond = (text: string, known: string, numbers: ReadonlySet<string>): string[] =>
  [...text.matchAll(/(?<![\p{N}.:])0?(\p{N}{1,2})(?:[:.]\p{N}{2})? ?[ap]\.?m(?!\p{L})/giu)]
    .filter(([, hour = '']) => {
      const word = HOURS[Number(hour) - 1] ?? hour;
      const late = `${hour === '12' ? '00' : String(Number(hour) + 12)}[:.]\\p{N}{2}`;
      const number = String.raw`(?<![\p{L}\p{N}\p{Sc}.,:])${WHICH}(?:0?${hour}(?!\p{N}|,\p{N}|\.(?:\p{N}(?!\p{N})|[6-9]\p{N}))|${word}(?!\p{L})|${late})`;
      const mentions = (after = '') =>
        [...known.matchAll(new RegExp(number + after, 'giu'))].length;
      return (hour === '1' || numbers.has(hour)) && mentions() === mentions(OF_THINGS);
    })
    .map(([said]) => said);

/** What a draft says that nothing they gave accounts for, each kind of thing once. */
export function madeUpIn(answer: string, given: Given): MadeUp[] {
  const { known = '', asked = '', company = '', isEnglish = true, sums = '' } = given;
  const text = curled(answer);
  const told = curled(given.told).replace(SO_I_DID, ' $2 $1');
  const all = [told, curled(known), curled(company)].join('\n');
  const numbers = numbersIn(all);
  // Said some other way: "twice", "both of them", "a second table".
  if (TWO.test(all)) numbers.add('2');
  const found: MadeUp[] = [
    // "One" is too common a word to be a claim ("one night").
    ...figuresIn(withoutPointingBack(withoutSizes(text, sums)))
      .filter(({ value }) => value !== '1' && !numbers.has(value))
      .map(({ said }) => ({ what: 'a number' as const, words: said })),
    ...namesBeyond(text, all).map((words) => ({ what: 'a name' as const, words })),
  ];
  if (!isEnglish) return found;
  for (const words of timesOfDayBeyond(text, all, numbers)) found.push({ what: 'a number', words });
  const happened = text.replace(THOUGHTS, ' ');
  // An opinion claims nothing, unless it's of what they did: "I believe I led it well".
  const claimed = text.replace(THOUGHTS, (thought) => DOES_THEMSELVES.exec(thought)?.[0] ?? ' ');
  const did = told.replace(NOT_DONE, ' ');
  const hold = (what: MadeUpKind, words: string, groups: readonly Group[], question = '') => {
    for (const [said, from = said, named = said] of groups) {
      const one = said.exec(words)?.[0];
      if (one === undefined || named.test(question)) continue;
      if (!from.test(what === 'something done' ? did : told)) found.push({ what, words: one });
    }
  };
  // The company's own people are nobody in the story: "how I’d treat your customers".
  hold(
    'a person',
    happened.replace(/(?<!\p{L})your (?:\p{L}+ )?\p{L}+/giu, ' '),
    PEOPLE,
    curled(asked).replace(NOT_IN_THE_STORY, ' '),
  );
  hold('he or she', text, HE_OR_SHE);
  hold('something done', claimed, DONE);
  hold('a length of time', happened, timesIn(happened));
  hold('a result', happened, RESULTS);
  for (const { words } of sentencesOf(claimed)) {
    for (const claim of claimsOf(words, told)) found.push({ what: 'a bigger part', words: claim });
  }
  for (const words of toldAsMine(text, told)) found.push({ what: 'a bigger part', words });
  const better = betterEnding(text, curled(given.ending ?? ''));
  if (better !== undefined) found.push({ what: 'a better ending', words: better });
  const used = usedTheirs(text, told, company);
  if (used !== undefined) found.push({ what: 'their product', words: used });
  return found;
}

/** Them again, inside what they thought, and what they did: "I believe I led it well". */
const DOES_THEMSELVES = /(?<=\p{L}.* )(?:I|we)(?!\p{L}).*/isu;

/** What somebody else didn't do and they then did: "my manager didn’t ring the office, so I did". */
const SO_I_DID =
  /(?<!\p{L})(?:(?:did|had|could|would)(?:n’t| not)|never|forgot to) ((?:(?! (?:and|but|so|because|as|when|while|then) )[^.,!?;])+)(?:,? (?:so|but)|\. So) (?:then )?(I|we) (?:did(?= (?:and|but|because|it|that|so|myself|ourselves|straight|right|as (?:soon|well)|when|once|after|before|in(?! the end)|on|at(?! least)|by|for|with|the (?:next|same|following))(?!\p{L})| (?:then|later|instead|eventually|in the end)(?= (?:and|but|so|because|that|on|in|at|when|as|after|once)(?!\p{L})|[.,;!?]|$)|[.,;!?]|$)|had to(?=[.,;!?]|$))/gimu;

/** What they say didn't happen, but not where it only says when or how: "I didn’t ring until later". */
const NOT_DONE =
  /(?<!\p{L})(?:(?:did|could)(?:n’t| not)|never) (?!(?:just|only|have(?! time to)) )(?:(?:manage|get|know how|have time) to )?(?:\p{L}+ly |even )?\p{L}+(?![^.!?]* (?:until|till?|at first|(?:straight|right) away|immediately|first (?:try|go|time)|before(?= ?(?:[.,;!?]|$)))(?!\p{L}))/giu;

/** What a unit of time can come from: "every month" from "a monthly review". */
const saysUnit = (unit: string): string[] => [
  `${unit}s?`,
  ...(unit === 'day' ? ['daily'] : unit === 'year' ? ['annual(?:ly)?', 'yearly'] : [`${unit}ly`]),
];

/** Where the next one to do something comes in: "I", or anyone else. */
const NEXT_ONE = new RegExp(
  String.raw`(?<!\p{L})(?=(?:I|[Ii]t(?= (?:was|is|had|got)))(?![\p{L}-]))|(?=${SOMEONE_DOES.source})`,
  'u',
);

/** A verb that's the same after "to" as in the past, after a "to": "asked me to clear up and put salt down". */
const STILL_ASKED = String.raw`(?<= to [^,;.]*)(?:\p{L}+ly |also |just )?(?:put|read|feed|set|cut)(?!\p{L})`;

/** What somebody asked for, needed or let them do, up to what was then done: it's no doing of theirs. */
const ASKED = new RegExp(
  String.raw`(?<!\p{L})(?:(?:ask|tell|told|want|need)\p{L}*|(?:let|help\p{L}*|got|had|made) (?:me|us)(?!\p{L})|(?:(?:left|leav\p{L}*) (?:it|that) (?:up |down )?to|(?!(?:with|alongside|beside|to|join\p{L}*) )\p{L}+) (?:me|us) (?:how )?to(?! (?:the|an?|my|our|their|his|her|work)(?!\p{L}))(?!\p{L})|said to(?!\p{L}))(?:(?! (?:and|but|then|so) (?:then )?(?!${STILL_ASKED})${NEXT_DONE}(?!\p{L}))[^,;.])*`,
  'giu',
);

/** "I" as many type it, but not "i.e.". */
const SMALL_I = /(?<![\p{L}\p{N}.’-])i(?![\p{L}\p{N}-]|\.\p{L})/gu;

/** Done with them: "my mate fixed it with me". */
const WITH_ME = /(?<!\p{L})(?:with|alongside) (?:me|us)(?!\p{L})/u;

/** Where the same one's next doing starts, but not in "cleared and fixed it". */
const NEXT_CLAUSE = new RegExp(
  String.raw`(?<!^ \p{L}+),? (?:and|but|so|then) (?:then )?(?=${NEXT_DONE}(?!\p{L}))`,
  'u',
);

/** What was still to be done to it, or was: "it was dirty and had to be cleaned". */
const DONE_TO_IT = /^(?:\p{L}+ly |also |just )?(?:had (?:to be|been)|got \p{L}+ed)(?!\p{L})/u;

/** The words said of "I", of "we" and of anyone else, each by its stem: up to the next one doing something. */
function saidOf(told: string): Record<'mine' | 'ours' | 'theirs', Set<string>> {
  const mine = new Set<string>();
  const ours = new Set<string>();
  const theirs = new Set<string>();
  const someone = new RegExp(`^(?:${SOMEONE_DOES.source})`, 'u');
  for (const { words } of sentencesOf(told.replace(SMALL_I, 'I').replace(WITH_SOMEONE, 'we'))) {
    let before: string | undefined;
    for (const [at, part] of words.split(NEXT_ONE).entries()) {
      // Only the first part can start with nobody, as every other starts where somebody does.
      const [starts = at === 0 ? undefined : ''] =
        /^(?:I|[Ii]t)(?!\p{L})/u.exec(part) ?? someone.exec(part) ?? [];
      const isIt = starts?.toLowerCase() === 'it';
      // "She saw it was wet and fixed it": what comes after how it was is hers again.
      const who = isIt ? before : starts;
      if (who === undefined) continue;
      before = who;
      const rest = isIt
        ? [
            '',
            ...part
              .split(NEXT_CLAUSE)
              .slice(1)
              .filter((doing) => !DONE_TO_IT.test(doing)),
          ].join(' and ')
        : part.slice(who.length);
      const isOurs = who.toLowerCase() === 'we';
      // "We asked them to stay" is still something they did together: the asking.
      const asking = (asked: string) => (isOurs ? (/^\p{L}+/u.exec(asked)?.[0] ?? ' ') : ' ');
      const doings = (who === 'I' ? rest : rest.replace(ASKED, asking)).split(NEXT_CLAUSE);
      for (const doing of doings) {
        // "My mate fixed it with me" is shared too, but not what they did next.
        const said = who === 'I' ? mine : isOurs || WITH_ME.test(doing) ? ours : theirs;
        // "I didn’t fix it" is no doing of theirs.
        const really = who === 'I' ? doing.replace(NOT_DONE, ' ') : doing;
        for (const word of really.match(/\p{L}+/gu) ?? []) said.add(stemOf(word));
      }
    }
  }
  return { mine, ours, theirs };
}

/**
 * What they did with others, or others did, told as theirs: "I tested it" of "we tested it". Said
 * as shared ("my manager and I tested it"), it's no bigger than that, but is than "they tested it".
 */
function toldAsMine(text: string, told: string): string[] {
  const { mine, ours, theirs } = saidOf(told);
  const read = text.replace(WITH_SOMEONE, 'we and I');
  const done = [...read.matchAll(DOING)].filter(({ 0: words, 1: verb = '', index }) => {
    // "I decided to ship it" says who shipped it.
    const [, to, doing = to ?? verb] = SET_ABOUT.test(verb)
      ? (THEN_DOING.exec(read.slice(index + words.length)) ?? [])
      : [];
    const next = NO_DOING_STEMS.has(stemOf(doing)) ? verb : doing;
    const isSaid = [mine, ours, theirs].some((said) => said.has(stemOf(verb)));
    const stem = stemOf(isSaid ? verb : next);
    if (mine.has(stem)) return false;
    const [along = '', someone] = ALONGSIDE.exec(read.slice(index + words.length)) ?? [];
    const partner = someone?.split(' ').at(-1);
    const [, thing] = THING_WITH.exec(along) ?? [];
    // "We agreed it with the client" is who it was agreed with, not who shared the work.
    const isShared =
      read.slice(0, index).endsWith('we and ') ||
      (partner !== undefined &&
        !toldWith(told, stem, partner) &&
        (thing === undefined || !withThem(partner, thing).test(told)));
    return ours.has(stem) ? !isShared : theirs.has(stem);
  });
  return [...new Set(done.map(([words]) => words))];
}

/**
 * What's said before a doing, and says it was them who did it: "I decided to ship it", "I started
 * testing". Having tried, offered or helped to says nothing of who did it in the end.
 */
const SET_ABOUT = /^(?:decided|chose|opted|managed|pushed|started|began)$/u;
const THEN_DOING =
  /^ (?:to (?:(?!(?:(?:re|ap|sup|com|multi)ply|rely|fly|rally|tally) )\p{L}+ly )?(\p{L}+)|(?:\p{L}+ly )?(?!(?:\p{L}*thing|during|morning|evening)(?!\p{L}))(\p{L}+ing))(?!\p{L})/u;

/**
 * What's no doing in any of its forms, as "I started to worry" makes them do no more than "I was
 * worried"; and the plain ones of a past the stories have as another word, "I kept" for "I decided
 * to keep", which aren't held to what others did when they're said by themselves either.
 */
const NO_DOING_STEMS = new Set(
  [
    ...NO_DOING.split('|').filter((word) => /^\p{L}+$/u.test(word)),
    ...['being', 'going', 'doing', 'sit', 'stand', 'wonder'],
    ...['find', 'keep', 'take', 'make', 'give', 'bring', 'hold', 'tell', 'speak', 'run'],
  ].map(stemOf),
);

/** What it was that's "with" somebody: "the mix-up with the customer" */
const THING_WITH = /^.* ([\p{L}’-]+) (?:with|alongside) /u;

/** In "talked about the ramp with my mate" they're who it was talked about with, and it's no thing of theirs. */
const NOT_TALKED_OF = String.raw`(?<!(?<!\p{L})(?:talk|sp[eo]ak|spoke|discuss|chat|plan|check|review|work|went|walk)\p{L}* (?:(?:about|through|over|on|at) )?(?:(?:the|an?|my|our|this|that) (?:[\p{L}’-]+ ){0,2})?)`;

/** Somebody as they told them, after a "with", or after some `thing` with one. */
const withThem = (partner: string, thing?: string): RegExp =>
  any(
    String.raw`${thing === undefined ? '' : `${NOT_TALKED_OF}${escaped(thing)} `}(?:with|alongside) (?:\p{L}+ ){0,3}${escaped(partner)}`,
  );

/** Whether they told that same doing as "with" somebody: "we agreed it with the client". */
const toldWith = (told: string, stem: string, partner: string): boolean =>
  sentencesOf(told.replace(SMALL_I, 'I'))
    .flatMap(({ words }) => words.split(NEXT_ONE))
    .some(
      (part) =>
        withThem(partner).test(part) &&
        (part.match(/\p{L}+/gu) ?? []).some((word) => stemOf(word) === stem),
    );

/** Each length of time a text says, with what accounts for it: its own unit, one or many. */
const timesIn = (text: string): Group[] =>
  [...new Set([...text.matchAll(TIME)].map(([unit]) => unit.toLowerCase()))].map((unit) => [
    any(unit),
    SAME_TIME.find((same) => same.test(unit)) ?? anyJoined(...saysUnit(unit.replace(/s$/u, ''))),
  ]);

/**
 * The last of a draft where their story ended with something not right and the draft doesn't say
 * so: its last two sentences, as an ending is often told in two, where they have neither a word for
 * it nor most of the ending's own.
 */
function betterEnding(text: string, ending: string): string | undefined {
  if (!NOT_ALL_WELL.test(ending)) return undefined;
  const last = sentencesOf(text)
    .slice(-2)
    .map(({ words }) => words)
    .join(' ');
  return NOT_ALL_WELL.test(last) || shareOf(ending, last) > 0.5 ? undefined : last;
}

/** Where a draft says they've used, bought or followed what the company makes, and they never did. */
function usedTheirs(text: string, told: string, company: string): string | undefined {
  const theirs = company === '' ? /your \p{L}+/iu : any(escaped(company), String.raw`your \p{L}+`);
  const saying = (words: string) =>
    [...words.matchAll(USED)].find(([, after = '']) =>
      // Right after it: "I used salt, which your posting asks for" is no claim of theirs.
      theirs.test((/^(?: [\p{L}\p{N}’&-]+){0,4}/u.exec(after) ?? [''])[0]),
    )?.[0];
  return saying(told) === undefined ? saying(text) : undefined;
}

const escaped = (words: string) => curled(words).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The word that opens a German sentence, before its noun: "Der Regen", "Am Abend", "Mein Chef". */
const GERMAN_OPENS =
  /^(?:D(?:er|ie|as|en|em|es)|(?:Ein|Kein|Mein|Unser|Eur|Euer|Dies|Jed|Jen|Sein|Ihr|Viel|Wenig|All|Beid|Mehrer|Manch|Ander|Letzt|Nächst|Welch|Solch|Erst|Zweit|Neu|Gut|Groß|Klein)(?:e[mnrs]?|ige[mnrs]?)?|Zwei|Drei|Vier|Fünf|Sechs|Sieben|Acht|Neun|Zehn|Etwas|Um|Gegen|Trotz|Unter|Über|Durch|Seit|Während|Bis|Ab|Pro|Laut|Statt|Hinter|Neben|Zwischen|Innerhalb|Außerhalb|Wenn|Weil|Als|Dass|Ob|Da|Damit|Bevor|Nachdem|Obwohl|Sobald|Solange|Falls|Und|Aber|Oder|Denn|Doch|Nur|Auch|Sogar|Im|Ins|Am|Ans|In|An|Auf|Aus|Bei|Beim|Mit|Nach|Vor|Von|Vom|Zu|Zum|Zur|Für|Ohne|Wegen) /u;

/**
 * Whether something that looks made up can be told for it in the answer's language. German writes
 * every noun as a name is written, so only a name of two words is known for one; and where they
 * told it in another language, "two" of "deux" can't be told from one made up, so only a figure can.
 */
export const isSureIn = (
  language: Language,
  { what, words }: MadeUp,
  isTheirs: boolean,
): boolean => {
  if (what === 'a name') return language !== 'de' || words.replace(GERMAN_OPENS, '').includes(' ');
  return what !== 'a number' || isTheirs || /\d/u.test(words);
};
