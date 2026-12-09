/**
 * A rule an answer must keep: a question's own ("3 sentences or less", "150 words", "use bullet
 * points") or its field's (the most characters it takes). SPEC 4.14: "fillfree reads the
 * question's own rules and the field's limits, and checks every draft against them in code."
 */
export type Rule =
  | { kind: 'most-words'; count: number }
  | { kind: 'fewest-words'; count: number }
  | { kind: 'most-sentences'; count: number }
  | { kind: 'fewest-sentences'; count: number }
  | { kind: 'most-characters'; count: number }
  | { kind: 'bullets' };

const NUMBER_WORDS: Readonly<Record<string, number>> = {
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

const NUMBER = String.raw`(\d[\d,]*|one|two|three|four|five|six|seven|eight|nine|ten)`;

const counted = (said: string): number => NUMBER_WORDS[said] ?? Number(said.replace(/,/g, ''));

/**
 * "At most" in the ways a form says it, before a number. "Less than" only where "no" or "not"
 * isn't before it: "no less than 50 words" is a least.
 */
const AT_MOST = String.raw`(?:in|under|within|up to|no more than|not more than|at most|maximum(?: of)?|max\.?|limit(?:ed)? to|(?<!\bno |\bnot )(?:less|fewer) than|keep it to)`;
/** "At least" in the ways a form says it, before a number. */
const AT_LEAST = String.raw`(?:at least|minimum(?: of)?|min\.?|no fewer than|no less than)`;
/** "Or less" in the ways a form says it, after the unit. */
const OR_LESS = String.raw`(?:or (?:less|fewer|under)|max(?:imum)?|maximum|limit|at most)`;

/** How each rule is worded: a pattern, and the rule from its number. */
const WORDED: readonly (readonly [RegExp, (count: number) => Rule])[] = [
  [
    new RegExp(String.raw`\b${AT_LEAST} ${NUMBER} words?\b`),
    (count) => ({ kind: 'fewest-words', count }),
  ],
  [
    new RegExp(String.raw`\b${AT_MOST} ${NUMBER} words?\b`),
    (count) => ({ kind: 'most-words', count }),
  ],
  [
    new RegExp(String.raw`\b${NUMBER}[- ]words? ${OR_LESS}\b`),
    (count) => ({ kind: 'most-words', count }),
  ],
  [
    new RegExp(String.raw`\b${AT_LEAST} ${NUMBER} sentences?\b`),
    (count) => ({ kind: 'fewest-sentences', count }),
  ],
  [
    new RegExp(String.raw`\b${AT_MOST} ${NUMBER} sentences?\b`),
    (count) => ({ kind: 'most-sentences', count }),
  ],
  [
    new RegExp(String.raw`\b${NUMBER}[- ]sentences? ${OR_LESS}\b`),
    (count) => ({ kind: 'most-sentences', count }),
  ],
  [
    new RegExp(String.raw`\b${AT_MOST} ${NUMBER} characters?\b`),
    (count) => ({ kind: 'most-characters', count }),
  ],
  [
    new RegExp(String.raw`\b${NUMBER}[- ]characters? ${OR_LESS}\b`),
    (count) => ({ kind: 'most-characters', count }),
  ],
];

/**
 * A range of sentences or words, both its ends, however the form joins them: "3-4 sentences",
 * "in 1–2 sentences", "three to five sentences", "between 2 and 4 sentences", "100-150 words".
 */
const RANGE = new RegExp(
  String.raw`\b(?:between ${NUMBER} and ${NUMBER}|${NUMBER}(?: ?[-–—] ?| to )${NUMBER})[- ](sentence|word)s?\b`,
  'g',
);

const rangesIn = (words: string): Rule[] =>
  [...words.matchAll(RANGE)].flatMap((found): Rule[] => {
    const [low, high] = [found[1] ?? found[3], found[2] ?? found[4]];
    if (low === undefined || high === undefined) return [];
    const [fewest, most] = [counted(low), counted(high)];
    return found[5] === 'sentence'
      ? [
          { kind: 'fewest-sentences', count: fewest },
          { kind: 'most-sentences', count: most },
        ]
      : [
          { kind: 'fewest-words', count: fewest },
          { kind: 'most-words', count: most },
        ];
  });

const BULLETS = /\b(bullet(ed)?[- ]points?|in bullets|as bullets|bulleted list|as a list)\b/;

const POINTS = String.raw`(?:bullet(?:ed)?[- ]points?|bullets|(?:a )?bulleted list)`;
const PROSE = String.raw`(?:sentences?|prose|paragraphs?)`;

/**
 * Bullet points allowed, which is no rule: "bullet points ok", "sentences or bullet points",
 * "in bullet points if you like", "feel free to use bullet points", "you may answer in bullets".
 */
const BULLETS_ALLOWED = new RegExp(
  [
    String.raw`${POINTS} (?:are |is )?(?:ok(?:ay)?|fine|welcome|allowed|acceptable|optional)\b`,
    String.raw`${POINTS},? if you (?:like|prefer|wish|want)`,
    String.raw`\b(?:feel free to|you (?:can|may)|can|may)(?: (?:use|answer in|write in|reply in))? ${POINTS}`,
    String.raw`\b${PROSE} ?(?:or|/) ?${POINTS}`,
    String.raw`${POINTS} ?(?:or|/) ?${PROSE}\b`,
  ].join('|'),
  'g',
);

/**
 * The rules a question sets in its own words, and its field's limit, where it has one. A limit
 * the question and the field both set is kept as the stricter.
 */
export function rulesOf(question: string, limits: { maxLength?: number } = {}): Rule[] {
  const words = question.toLowerCase().replace(/\s+/g, ' ');
  const rules: Rule[] = rangesIn(words);
  for (const [pattern, rule] of WORDED) {
    const found = pattern.exec(words);
    if (found?.[1] !== undefined) rules.push(rule(counted(found[1])));
  }
  if (BULLETS.test(words.replace(BULLETS_ALLOWED, ' '))) rules.push({ kind: 'bullets' });
  if (limits.maxLength !== undefined)
    rules.push({ kind: 'most-characters', count: limits.maxLength });
  return strictest(rules);
}

/** One rule of each kind, the strictest where two say it. */
function strictest(rules: readonly Rule[]): Rule[] {
  const kept = new Map<Rule['kind'], Rule>();
  for (const rule of rules) {
    const before = kept.get(rule.kind);
    const stricter =
      before === undefined ||
      ('count' in rule &&
        'count' in before &&
        (rule.kind === 'fewest-words' || rule.kind === 'fewest-sentences'
          ? rule.count > before.count
          : rule.count < before.count));
    if (stricter) kept.set(rule.kind, rule);
  }
  return [...kept.values()];
}

/** The words in a text, as its rules count them: whatever has a letter or a digit in it. */
export const wordsIn = (text: string) =>
  text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));

/** Its sentences: what ends in a full stop, a question or an exclamation mark, or the text's end. */
const sentencesIn = (text: string) =>
  text
    .replace(/^\s*(?:[-•*]|\d+[.)])\s+/gm, '')
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));

/** In bullet points: two or more of its lines are points, with a line before them if it likes. */
export const isBulleted = (text: string) =>
  text.split('\n').filter((line) => /^\s*(?:[-•*]|\d+[.)])\s+\S/.test(line)).length >= 2;

/** A count with its word, one of it or more: "1 sentence", "3 sentences". */
const counting = (count: number, unit: string) =>
  `${String(count)} ${unit}${count === 1 ? '' : 's'}`;

/** A rule a draft breaks, with how, in words for the person. */
export interface Broken {
  rule: Rule;
  why: string;
}

/** The rules a draft breaks, each with how; none where it keeps them all. */
export function brokenBy(draft: string, rules: readonly Rule[]): Broken[] {
  return rules.flatMap((rule): Broken[] => {
    switch (rule.kind) {
      case 'most-words': {
        const count = wordsIn(draft).length;
        return count <= rule.count
          ? []
          : [{ rule, why: `${String(count)} words, over ${String(rule.count)}` }];
      }
      case 'fewest-words': {
        const count = wordsIn(draft).length;
        return count >= rule.count
          ? []
          : [{ rule, why: `${counting(count, 'word')}, under ${String(rule.count)}` }];
      }
      case 'most-sentences': {
        const count = sentencesIn(draft).length;
        return count <= rule.count
          ? []
          : [{ rule, why: `${String(count)} sentences, over ${String(rule.count)}` }];
      }
      case 'fewest-sentences': {
        const count = sentencesIn(draft).length;
        return count >= rule.count
          ? []
          : [{ rule, why: `${counting(count, 'sentence')}, under ${String(rule.count)}` }];
      }
      case 'most-characters': {
        const count = draft.trim().length;
        return count <= rule.count
          ? []
          : [{ rule, why: `${String(count)} characters, over ${String(rule.count)}` }];
      }
      case 'bullets':
        return isBulleted(draft) ? [] : [{ rule, why: 'not in bullet points' }];
    }
  });
}
