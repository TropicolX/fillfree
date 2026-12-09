import { describe, expect, it } from 'vitest';
import { brokenBy, rulesOf, type Rule } from './rules';

/**
 * Questions that set their own rules, as forms word them, each with the rules read from it. All in
 * my own words.
 */
const SET: readonly (readonly [question: string, rules: Rule[]])[] = [
  ['In 3 sentences or less, why this role?', [{ kind: 'most-sentences', count: 3 }]],
  ['Why Northwind? (150 words max)', [{ kind: 'most-words', count: 150 }]],
  ['Describe a project in no more than 200 words.', [{ kind: 'most-words', count: 200 }]],
  ['Tell us about yourself (200-word limit).', [{ kind: 'most-words', count: 200 }]],
  [
    'In two sentences, what would you change about our app?',
    [{ kind: 'most-sentences', count: 2 }],
  ],
  ['Please keep it to one sentence.', [{ kind: 'most-sentences', count: 1 }]],
  ['Your proudest work, in at least 50 words.', [{ kind: 'fewest-words', count: 50 }]],
  ['Answer in no less than 50 words.', [{ kind: 'fewest-words', count: 50 }]],
  // A least is read as the least, never as a most.
  ['Write no fewer than 3 sentences.', [{ kind: 'fewest-sentences', count: 3 }]],
  ['Please write at least 4 sentences.', [{ kind: 'fewest-sentences', count: 4 }]],
  // A range is both its ends, however the form joins them.
  [
    'Please share 3-4 sentences on what drew you to us',
    [
      { kind: 'fewest-sentences', count: 3 },
      { kind: 'most-sentences', count: 4 },
    ],
  ],
  [
    'In 1–2 sentences, what drew you to this role?',
    [
      { kind: 'fewest-sentences', count: 1 },
      { kind: 'most-sentences', count: 2 },
    ],
  ],
  [
    'Describe your research in three to five sentences.',
    [
      { kind: 'fewest-sentences', count: 3 },
      { kind: 'most-sentences', count: 5 },
    ],
  ],
  [
    'Why Harbour Ferries? Between 2 and 4 sentences, please.',
    [
      { kind: 'fewest-sentences', count: 2 },
      { kind: 'most-sentences', count: 4 },
    ],
  ],
  [
    'Tell us about your last role in 100-150 words.',
    [
      { kind: 'fewest-words', count: 100 },
      { kind: 'most-words', count: 150 },
    ],
  ],
  // Two leasts keep the stricter, the higher.
  [
    'At least 2 sentences, ideally 3-4 sentences.',
    [
      { kind: 'fewest-sentences', count: 3 },
      { kind: 'most-sentences', count: 4 },
    ],
  ],
  // A range of anything else sets no rule.
  ['List 2-4 responsibilities you held.', []],
  ['What tools do you use? Please use bullet points.', [{ kind: 'bullets' }]],
  // Bullet points allowed aren't bullet points asked for.
  ['List what you shipped last year (short sentences/bullet points ok).', []],
  ['What did you change? Sentences or bullet points are fine.', []],
  ['Your strengths, in bullet points if you like.', []],
  ['Feel free to use bullet points.', []],
  ['You may answer in bullets.', []],
  ['A bulleted list is welcome.', []],
  ['Answer in bullet points or prose.', []],
  ['Answer in sentences or bullet points.', []],
  ['Can you list them in bullet points?', [{ kind: 'bullets' }]],
  [
    'List your strengths as bullets, up to 100 words.',
    [{ kind: 'most-words', count: 100 }, { kind: 'bullets' }],
  ],
  ['Cover note (1,000 characters max)', [{ kind: 'most-characters', count: 1000 }]],
  ['Anything else? Max. 300 characters.', [{ kind: 'most-characters', count: 300 }]],
  ['Why do you want to work here?', []],
  ['Tell us about a time you worked in a team of 5 people.', []],
];

describe('reading a question’s own rules', () => {
  it('reads each rule a question sets, and none where it sets none', () => {
    expect(SET.map(([question]) => [question, rulesOf(question)])).toEqual(SET);
  });

  it('adds the field’s limit, keeping the stricter where the question sets one too', () => {
    expect(rulesOf('Why Northwind?', { maxLength: 500 })).toEqual([
      { kind: 'most-characters', count: 500 },
    ]);
    expect(rulesOf('In 300 characters or less, why us?', { maxLength: 500 })).toEqual([
      { kind: 'most-characters', count: 300 },
    ]);
    expect(rulesOf('In 300 characters or less, why us?', { maxLength: 200 })).toEqual([
      { kind: 'most-characters', count: 200 },
    ]);
  });
});

describe('checking a draft against them', () => {
  const words = (count: number) => Array.from({ length: count }, () => 'harbour').join(' ');

  it('catches a draft that breaks each rule in the set, and passes one that keeps it', () => {
    const breaking: Record<Rule['kind'], (rule: Rule) => [breaks: string, keeps: string]> = {
      'most-words': (rule) => [
        'count' in rule ? words(rule.count + 1) : '',
        'Short and to the point.',
      ],
      'fewest-words': (rule) => ['Too short.', 'count' in rule ? words(rule.count) : ''],
      'most-sentences': (rule) => [
        'count' in rule
          ? Array.from({ length: rule.count + 1 }, () => 'One more thing.').join(' ')
          : '',
        'Just the one.',
      ],
      'fewest-sentences': (rule) => [
        'count' in rule
          ? Array.from({ length: rule.count - 1 }, () => 'One more thing.').join(' ')
          : '',
        'count' in rule
          ? Array.from({ length: rule.count }, () => 'One more thing.').join(' ')
          : '',
      ],
      'most-characters': (rule) => ['count' in rule ? 'x'.repeat(rule.count + 1) : '', 'Brief.'],
      bullets: () => ['Figma and a sketchbook.', '- Figma\n- A sketchbook'],
    };
    for (const [question, rules] of SET) {
      for (const rule of rules) {
        const [breaks, keeps] = breaking[rule.kind](rule);
        expect(brokenBy(breaks, [rule]), `${question}: ${rule.kind} broken`).toHaveLength(1);
        expect(brokenBy(keeps, [rule]), `${question}: ${rule.kind} kept`).toEqual([]);
      }
    }
  });

  it('says how a draft breaks each', () => {
    expect(
      brokenBy('One. Two. Three. Four.', [
        { kind: 'most-sentences', count: 3 },
        { kind: 'most-words', count: 3 },
        { kind: 'bullets' },
      ]).map(({ why }) => why),
    ).toEqual(['4 sentences, over 3', '4 words, over 3', 'not in bullet points']);
    expect(
      brokenBy('Just the one.', [
        { kind: 'fewest-sentences', count: 3 },
        { kind: 'fewest-words', count: 50 },
      ]).map(({ why }) => why),
    ).toEqual(['1 sentence, under 3', '3 words, under 50']);
    expect(brokenBy('Yes.', [{ kind: 'fewest-words', count: 50 }]).map(({ why }) => why)).toEqual([
      '1 word, under 50',
    ]);
  });

  it('takes points with a line before them as bullet points, and not a single point', () => {
    const bullets: Rule[] = [{ kind: 'bullets' }];
    expect(brokenBy('What I reach for:\n- Figma\n- A sketchbook', bullets)).toEqual([]);
    expect(brokenBy('1. Figma\n2. A sketchbook', bullets)).toEqual([]);
    expect(brokenBy('- Figma, and a sketchbook when I travel.', bullets)).toHaveLength(1);
  });

  it('counts a bulleted draft’s points as its sentences, and a number with its word', () => {
    expect(
      brokenBy('- Figma\n- A sketchbook\n- Paper', [{ kind: 'most-sentences', count: 3 }]),
    ).toEqual([]);
    expect(brokenBy('I led 4 people for 2 years.', [{ kind: 'most-words', count: 7 }])).toEqual([]);
  });
});
