import { curled, HE_OR_SHE } from '../made-up-words';

/*
 * Somebody they never called he or she (SPEC 2.4: never invent facts about them, nor about anyone
 * else): their AI, told a student went wrong, writes "I asked her". A story's in the past, where
 * "they" takes nearly every verb as it stands, so code says it again rather than turn down an
 * answer that's right in everything else.
 */

const WORD = String.raw`[\p{L}][\p{L}’'-]*`;

/** What may come between "she" and what she does. */
const HOW = String.raw`(?:\p{L}+ly|always|never|often|still|just|also|only|then|sometimes|soon)`;

/** A verb after "she", as "they" has it. */
const VERBS: Readonly<Record<string, string>> = {
  was: 'were',
  'wasn’t': 'weren’t',
  is: 'are',
  'isn’t': 'aren’t',
  has: 'have',
  'hasn’t': 'haven’t',
  does: 'do',
  'doesn’t': 'don’t',
};

/** The next verb of the same one, with nobody else come in between: "she was new and wasn’t sure". */
const NEXT_VERB =
  /^((?: (?!(?:and|but|or|so|that|which|who|if|when|where|because|said|was|were|is|are|had|has)(?!\p{L}))[\p{L}’'-]+){0,5},? (?:and|but|or) (?:(?:then|also|just|still|really) )?)(was|wasn’t|is|isn’t|has|hasn’t|does|doesn’t)(?!\p{L})/iu;

/** After "she’s", what makes it "has" and not "is": "she’s done it", "she’s already told them". */
const HAS =
  /^\s+(?:(?:just|already|never|always|only|also) )?(?:\p{L}{2,}ed|been|done|got|gone|had|made|said|told|seen|given|taken|written|found|left|lost|come|become|put|set|kept|sent)(?!\p{L})/iu;

/** What comes after "her" where it's the person and not what's theirs: "I asked her what", "told her." */
const OBJECT =
  /^(?:\s*$|\s*[^\s\p{L}]|\s+(?:what|when|where|why|how|who|if|whether|that|to|about|for|with|and|but|or|so|because|as|at|in|on|up|out|off|over|through|by|from|before|after|again|back|a|an|the|exactly|instead|next to|near|never|no|yes|please|afterwards|these|those|everybody|everyone|aside|outside|inside|alone|around|down|which|without|between|every|each|both|several|nobody|someone|myself|honestly|really|during|once|twice|yesterday|today|there|first(?=\s*(?:$|[^\s\p{L}]))|directly|straight|not|than|then|while|until|since|it|this|some|more|later|too|i|we|they|you|he|she|my|mine|our|ours|your|his|everything|something|nothing|anything|all|another|any|nicely|quickly|quietly|politely|privately|separately|personally|immediately)(?!\p{L}))/iu;

/** ... and where it takes the word before as well: "let her know", "helped her find", "gave her two". */
const OBJECT_AFTER: readonly (readonly [before: RegExp, after: RegExp])[] = [
  [/(?<!\p{L})(?:let|lets|letting)\s+$/iu, /^\s+\p{L}/u],
  [
    /(?<!\p{L})(?:help(?:ed|ing)?|made|make|making|had|saw|watched|heard)\s+$/iu,
    /^\s+(?:know|find|get|do|see|feel|understand|finish|carry|fix|set|write|go|move|make|start|learn|pick|sort|look|read|run|open|close|check|try|wait|say|unload|laugh|late|happy|angry)(?!\p{L})/iu,
  ],
  [
    /(?<!\p{L})(?:saw|heard|watched|noticed|found|caught|left|kept)\s+$/iu,
    /^\s+(?!(?:booking|meeting|training|building|parking|morning|evening|wedding|earring|handwriting|clothing|painting|drawing|filing)s?(?!\p{L}))\p{L}{2,}ing(?!\p{L})/iu,
  ],
  [/(?<!\p{L})(?:sent|took|drove|walked|brought)\s+$/iu, /^\s+home(?!\p{L})/iu],
  [
    /(?<!\p{L})(?:saw|met|rang|called|phoned|messaged|emailed|texted|asked|told|thanked)\s+$/iu,
    /^\s+(?:very much|sorry|whose|(?:last|next|this|that) (?:night|week|month|year|time|morning|afternoon|evening|\p{L}+day))(?!\p{L})/iu,
  ],
  // "I told her people were waiting", but "I told her manager about it".
  [/(?<!\p{L})told\s+$/iu, /^\s+\p{L}+ (?:was|were|wasn’t|weren’t|had|would|could)(?!\p{L})/iu],
  [
    /(?<!\p{L})(?:gave|give|giving|sent|told|showed|offered|paid|lent)\s+$/iu,
    /^\s+(?:one|two|three|four|five|six|ten|half|\d+|time|space|room|feedback|credit|notice|advice)(?!\p{L})/iu,
  ],
];
const isObject = (before: string, after: string): boolean =>
  OBJECT.test(after) || OBJECT_AFTER.some(([one, next]) => one.test(before) && next.test(after));

/** A verb as it is after "she" now, without its "s": "works", "tries", "goes". */
const plain = (verb: string): string => {
  if (verb.length > 4 && verb.endsWith('ies')) return `${verb.slice(0, -3)}y`;
  if (/(?:sh|ch|x|ss|o)es$/u.test(verb)) return verb.slice(0, -2);
  return /[^s’]s$/u.test(verb) &&
    !/^(?:always|perhaps|thus|this|his|its|as|us|yes|plus|besides|afterwards)$/iu.test(verb)
    ? verb.slice(0, -1)
    : verb;
};

const like = (said: string, word: string): string =>
  /^\p{Lu}/u.test(said) ? word.charAt(0).toUpperCase() + word.slice(1) : word;

/** Some English with "they" for a he or a she that `told`, everything they gave, never says. */
export function asThey(written: string, told: string): string {
  // Their AI may type either apostrophe: "she's" and "she’s".
  const text = curled(written);
  const [he, she] = HE_OR_SHE.map(([said, from = said]) => said.test(text) && !from.test(told));
  if (he !== true && she !== true) return text;
  const subject = [he === true ? 'he' : '', she === true ? 'she' : ''].filter(Boolean).join('|');
  const doing = new RegExp(
    String.raw`(?<!\p{L})(${subject})(?!\p{L})(?:(’s)(?!\p{L})|( (?:${HOW} )?)(${WORD}))?`,
    'giu',
  );
  // "So was she", "where was he": the verb comes first.
  const turned = new RegExp(
    String.raw`(?<!\p{L})((?:what|where|why|how|who|when|so|nor|neither) )(was|is|has|does)(?= (?:${subject})(?!\p{L}))`,
    'giu',
  );
  const inTurn = text.replace(
    turned,
    (_, before: string, verb: string) => `${before}${VERBS[verb.toLowerCase()] ?? verb}`,
  );
  const said = [...inTurn.matchAll(doing)].reduceRight((words, found) => {
    const [whole, who = '', is, between, verb] = found;
    const after = inTurn.slice(found.index + whole.length);
    const does =
      is !== undefined
        ? HAS.test(after)
          ? '’ve'
          : '’re'
        : between === undefined || verb === undefined
          ? ''
          : `${between}${VERBS[verb.toLowerCase()] ?? plain(verb)}`;
    const rest = words
      .slice(found.index + whole.length)
      .replace(
        NEXT_VERB,
        (_, and: string, next: string) => `${and}${VERBS[next.toLowerCase()] ?? next}`,
      );
    return `${words.slice(0, found.index)}${like(who, 'they')}${does}${rest}`;
  }, inTurn);
  const others: (readonly [RegExp, string])[] = [
    ...(he === true
      ? ([
          [/(?<!\p{L})him(?!\p{L})/giu, 'them'],
          // "It was his." is "theirs", as "hers" is.
          [
            /(?<!\p{L})his(?=\s*(?:$|[^\s\p{L}\p{N}]|(?:and|but|or|so|not|too)(?!\p{L})))/giu,
            'theirs',
          ],
          [/(?<!\p{L})his(?!\p{L})/giu, 'their'],
          [/(?<!\p{L})himself(?!\p{L})/giu, 'themselves'],
        ] as const)
      : []),
    ...(she === true
      ? ([
          [/(?<!\p{L})hers(?!\p{L})/giu, 'theirs'],
          [/(?<!\p{L})herself(?!\p{L})/giu, 'themselves'],
        ] as const)
      : []),
  ];
  const named = others.reduce(
    (words, [one, into]) => words.replace(one, (found) => like(found, into)),
    said,
  );
  if (she !== true) return named;
  return named.replace(/(?<!\p{L})her(?!\p{L})/giu, (found: string, at: number) =>
    like(found, isObject(named.slice(0, at), named.slice(at + found.length)) ? 'them' : 'their'),
  );
}
