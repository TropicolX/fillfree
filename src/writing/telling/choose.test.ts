import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../examples';
import { chosen, isGoodAsIs, judged, wordsOf, type Refused } from './choose';
import { SHAPES } from './shapes';
import type { Sentence, Telling, Version } from './telling';

/* Which of three versions is the answer (SPEC 4.14), on a made-up deckhand's night. */

const TELLING: Telling = {
  question: 'Tell us about a time something went wrong at work, and what you did about it.',
  parts: ['Tell us about a time something went wrong at work, and what you did about it.'],
  rules: [],
  language: 'en',
  facts: [
    { tells: 'started', text: 'the night ferry had nobody down to open the ramp' },
    { tells: 'did', text: 'asked the day crew who could stay and swapped two of the breaks' },
    { tells: 'ended', text: 'it sailed an hour late and some passengers were annoyed' },
  ],
  shape: SHAPES.any[0] ?? { id: 'none', steps: [] },
  length: [40, 90],
  examples: EXAMPLES,
};

/** A sentence, from the facts it says. */
const say = (text: string, from: number[] = [1], part?: number): Sentence => ({
  text,
  from,
  ...(part === undefined ? {} : { part }),
});

const START = say('The night ferry had nobody down to open the ramp.', [1]);
const DID = say(
  'I asked the day crew who could stay, because I didn’t want people stood out in the rain, and we swapped two of the breaks.',
  [2],
);
const END = say('It still sailed an hour late and some of the passengers were annoyed.', [3]);
const GOOD: Version = { sentences: [START, DID, END] };

const why = (version: Version, telling: Partial<Telling> = {}): Refused[] =>
  judged(version, { ...TELLING, ...telling }).refused.map((one) => one.why);
/** The good one with a sentence more in the middle. */
const withMore = (text: string): Version => ({ sentences: [START, DID, say(text, [2]), END] });

describe('an answer’s words', () => {
  const long = (start: string) => `${start} ${'and then I went on down the ramp '.repeat(7)}again.`;

  it('go in the order they’re told, whichever part each is for', () => {
    expect(
      wordsOf({
        sentences: [say('It broke.', [1], 2), say('It sailed.', [3], 1), say(' ', [1])],
      }),
    ).toBe('It broke. It sailed.');
  });

  it('have a paragraph for a part that’s long enough to be one', () => {
    const parts = [long('First'), long('Second'), 'It sailed.'];
    expect(
      wordsOf({ sentences: parts.map((text, at) => say(text, [1], at + 1)) }).split('\n\n'),
    ).toEqual([parts[0], `${parts[1] ?? ''} ${parts[2] ?? ''}`]);
    // A short one goes on with the next as well, at the start or after a long one.
    const [short, first, second] = ['It broke.', long('First'), long('Second')];
    const inTurn = (...texts: string[]) =>
      wordsOf({ sentences: texts.map((text, at) => say(text, [1], at + 1)) }).split('\n\n');
    expect(inTurn(short, first, second)).toEqual([`${short} ${first}`, second]);
    expect(inTurn(first, short, second)).toEqual([first, `${short} ${second}`]);
    // One that's gone back to later is no paragraph: it would end in the middle of the telling.
    const back = [long('First'), long('Second'), long('Third')].map((text, at) =>
      say(text, [1], [1, 2, 1][at] ?? 1),
    );
    expect(wordsOf({ sentences: back })).not.toContain('\n');
  });

  it('are bullet points where the form asks for them, each a line', () => {
    const sentences = [say('- It broke.'), say(' '), say('I asked who could stay.')];
    expect(wordsOf({ sentences }, true)).toBe('- It broke.\n- I asked who could stay.');
    const { words, refused } = judged(GOOD, { ...TELLING, rules: [{ kind: 'bullets' }] });
    expect(words.split('\n')).toHaveLength(3);
    expect(refused).toEqual([]);
  });
});

describe('a version', () => {
  it('is taken where it says what they gave, with a thought of its own', () => {
    expect(judged(GOOD, TELLING)).toMatchObject({ refused: [], left: [] });
  });

  it('is turned down for what they never gave', () => {
    for (const [added, kind] of [
      ['There were 40 cars waiting.', 'a number'],
      ['Then Femi came over from the other ramp.', 'a name'],
      ['My manager came down to look.', 'a person'],
      ['I rang the office about it.', 'something done'],
      ['It took a few weeks to sort.', 'a length of time'],
      ['I ran the whole thing.', 'a bigger part'],
      ['[add what you learned]', 'a gap'],
    ] as const)
      expect(why(withMore(added)), added).toContain(kind);
    const asked = say('I asked the day crew who could stay and we swapped two of the breaks.', [2]);
    expect(
      why({ sentences: [START, asked, say('It sailed and they all got away.', [3])] }),
    ).toContain('a better ending');
    expect(
      why(withMore('I’ve used Kelpline for years.'), {
        job: { title: 'Deckhand', company: 'Kelpline', posting: '' },
      }),
    ).toContain('their product');
  });

  it('has in it who the question is about', () => {
    const boss = withMore('My manager came down to look.');
    expect(why(boss)).toEqual(['a person']);
    expect(why(boss, { question: 'When did you disagree with your manager?' })).toEqual([]);
    // Who their work is for is on their resume, and is only in a story with somebody in it.
    const patient = withMore('The patient went on first.');
    const resume = 'Looked after 30 patients a night.';
    const facts = [
      {
        tells: 'started',
        text: 'a woman found nobody on the night ferry to open the ramp',
      } as const,
      ...TELLING.facts.slice(1),
    ];
    expect(why(patient, { facts })).toContain('a person');
    expect(why(patient, { facts, resume })).toEqual([]);
    expect(why(patient, { resume })).toContain('a person');
    // The job they're after is no part of what happened.
    const job = { title: 'Patient Care Lead, for patients', company: '', posting: '' };
    expect(why(patient, { facts, job })).toContain('a person');
  });

  it('has nobody a he or a she that they never said was one', () => {
    const { words, refused } = judged(withMore('One of them said she was happy to stay.'), TELLING);
    expect(words).toContain('One of them said they were happy to stay.');
    expect(refused).toEqual([]);
  });

  it('is turned down for the words of an example, or of an answer beside it', () => {
    expect(why(withMore('We went back and forth on it.'))).toContain('an echo');
    const beside = ['I stood by the gate until the last car was off.'];
    const same = withMore('I stood by the gate until the last car was off.');
    expect(why(same, { beside })).toContain('an echo');
    expect(why(same)).not.toContain('an echo');
  });

  it('is turned down where a fact of theirs isn’t in it', () => {
    expect(why({ sentences: [START, END] })).toEqual(['a fact left out']);
    // Said to be from it, with next to none of its words.
    expect(why({ sentences: [START, say('I sorted it out myself.', [2]), END] })).toContain(
      'a fact left out',
    );
    // Not said to be from it, with most of them.
    expect(
      why({
        sentences: [say('The night ferry had nobody to open the ramp down there.', []), DID, END],
      }),
    ).toEqual([]);
  });

  it('may tell only some of what they told at length themselves', () => {
    const said =
      'The night ferry had nobody down to open the ramp, so I asked who could stay. The old crane was stuck by the far shed, the tannoy hummed, a lorry had reversed into the yellow bollards and the gulls were loud.';
    const some: Version = {
      sentences: [
        say('The night ferry had nobody down to open the ramp, so I asked who could stay.', []),
      ],
    };
    expect(why(some, { facts: [{ tells: 'said', text: said }] })).toEqual([]);
    expect(why(some, { facts: [{ tells: 'did', text: said }] })).toEqual(['a fact left out']);
  });

  it('is held to the facts it says it’s from where they told it in another language', () => {
    const french: Version = {
      sentences: [
        say('Il n’y avait personne pour ouvrir la rampe du ferry de nuit.', [1]),
        say('J’ai demandé à l’équipe de jour qui pouvait rester et on a échangé des pauses.', [2]),
        say('Il est parti en retard et des passagers étaient agacés.', [3]),
      ],
    };
    expect(why(french, { language: 'fr' })).toEqual([]);
    expect(why({ sentences: french.sentences.slice(0, 2) }, { language: 'fr' })).toEqual([
      'a fact left out',
    ]);
    // Facts as short as taps are, which could be in any language, are taken for English.
    const short = [
      'a customer got the wrong order',
      'asked a colleague to swap it',
      'it got sorted',
    ].map((text) => ({ tells: 'did' as const, text }));
    const order = {
      sentences: [
        say('Un client a reçu la mauvaise commande.', [1]),
        say('J’ai demandé à un collègue de l’échanger.', [2]),
        say('Tout a été réglé.', [3]),
      ],
    };
    expect(why(order, { facts: short, language: 'fr' })).toEqual([]);
    // And told in French for an English form.
    const facts = french.sentences.map(({ text }, at) => ({
      tells: (['started', 'did', 'ended'] as const)[at] ?? ('did' as const),
      text,
    }));
    expect(why(GOOD, { facts })).toEqual([]);
    expect(why(withMore('There were 40 cars waiting.'), { facts })).toEqual(['a number']);
  });

  it.each([
    [
      'Spanish',
      'un cliente recibió el pedido equivocado',
      'le pedí a un compañero que lo cambiara',
    ],
    ['German', 'falsche Bestellung', 'einen Kollegen gebeten, sie zu tauschen'],
  ])('takes an English answer to a story told in a line of %s', (_, started, did) => {
    const facts = [
      { tells: 'started' as const, text: started },
      { tells: 'did' as const, text: did },
    ];
    const order = [
      say('A customer got the wrong order.', [1]),
      say('I asked a colleague to swap it.', [2]),
    ];
    expect(why({ sentences: order }, { facts })).toEqual([]);
    expect(why({ sentences: order.slice(0, 1) }, { facts })).toEqual(['a fact left out']);
  });

  it('is held to their words where a few of them are another language’s too', () => {
    const facts = [
      'two customers had come in late',
      'asked a colleague to come over',
      'we met them',
    ];
    const { refused } = judged(withMore('I rang my manager, who praised me.'), {
      ...TELLING,
      facts: facts.map((text) => ({ tells: 'did', text })),
    });
    expect(refused.map((one) => one.words)).toContain('manager');
  });

  it('may say a German noun that isn’t theirs, and no name that isn’t', () => {
    const facts = [
      { tells: 'did' as const, text: 'Ich habe die Rampe geöffnet und die Autos sind gefahren.' },
    ];
    const german = (more: string): Version => ({
      sentences: [
        say(
          `Ich habe die Rampe geöffnet, weil ich niemanden ${more} stehen lassen wollte, und die Autos sind gefahren.`,
        ),
      ],
    });
    expect(why(german('im Regen'), { facts, language: 'de' })).toEqual([]);
    expect(why(german('bei Femi Pike'), { facts, language: 'de' })).toEqual(['a name']);
    // Both words have a capital where a sentence opens.
    const opening = (opens: string) => {
      const { sentences } = german('im Regen');
      const version = { sentences: [...sentences, say(opens)] };
      return why(version, { facts, language: 'de' });
    };
    for (const opens of [
      'Der Regen war stark.',
      'Am Abend war es ruhig.',
      'Mein Chef war froh.',
      'Zwei Kollegen waren da.',
      'Viele Autos waren da.',
      'Letzte Woche war es ruhig.',
      'Seit Wochen war es ruhig.',
      'Wenn Autos kommen, ist es laut.',
      'Nachdem Autos kamen, war es laut.',
      'Neue Autos kamen an.',
      'Zehn Minuten hat es gedauert.',
    ])
      expect(opening(opens), opens).toEqual([]);
    expect(opening('Femi Pike war froh.')).toEqual(['a name']);
  });

  it('is no gap where the brackets are their own', () => {
    const signed = withMore('The gate said [closed] on it.');
    expect(why(signed)).toEqual(['a gap']);
    expect(why(signed, { unsent: { theirs: 'It said [closed] on it.' } })).toEqual([]);
  });

  it('is turned down where it’s told the way an AI tells everything', () => {
    const machine: Version = {
      sentences: [
        say('I once had a night ferry with nobody down to open the ramp.', [1]),
        say(
          'I asked the day crew who could stay, swapped two of the breaks, and added an apology that got more replies than the crossing did.',
          [2],
        ),
        say(
          'It sailed an hour late, some passengers were annoyed, and now I open every ramp from a deck that isn’t mine.',
          [3],
        ),
      ],
    };
    expect(why(machine)).toContain('an AI’s habits');
  });

  it('is turned down where it breaks a rule of the question’s, or is no answer', () => {
    expect(why(GOOD, { rules: [{ kind: 'most-words', count: 20 }] })).toEqual(['a rule broken']);
    expect(why({ sentences: [] })).toContain('nothing');
    expect(why({ sentences: [say('- The ferry had nobody down.'), DID, END] })).toContain('a list');
    const later = { ...END, text: `- ${END.text}` };
    expect(why({ sentences: [START, DID, later] })).toEqual(['a list']);
    expect(why({ sentences: [START, DID, later] }, { rules: [{ kind: 'bullets' }] })).toEqual([]);
    expect(why({ sentences: [say('Dear hiring manager,'), START, DID, END] })).toContain(
      'a letter',
    );
  });

  it('is turned down for a job they’ve left told as theirs now, and only then', () => {
    const now = withMore('I open the ramp on nights.');
    expect(why(now, { unsent: { theirs: '', hasLeft: true } })).toContain(
      'a job left, told as now',
    );
    expect(why(now, { unsent: { theirs: '', hasLeft: false } })).toEqual([]);
    // In another language there's nothing to tell it by.
    const dutch = 'De ploeg bleef en we hebben twee pauzes geruild voor de boot.';
    expect(
      why(
        { sentences: [say(dutch)] },
        {
          language: 'nl',
          facts: [{ tells: 'did', text: dutch }],
          unsent: { theirs: '', hasLeft: true },
        },
      ),
    ).toEqual([]);
  });

  it('may name where it was, and say what the request itself told of it', () => {
    const named = withMore('It was at Kelp Ferries.');
    expect(why(named)).toContain('a name');
    expect(why(named, { where: 'Kelp Ferries' })).toEqual([]);
    // As each answer about it does.
    const beside = ['For the crew at Kelp Ferries I kept the log.'];
    const same = withMore('It was for the crew at Kelp Ferries.');
    expect(why(same, { where: 'Kelp Ferries', beside })).toEqual([]);
    expect(why(same, { where: 'Harbour Ferries', beside, resume: 'Kelp Ferries' })).toEqual([
      'an echo',
    ]);
  });

  it('leaves a part nothing answers for them to add, but not most of the question', () => {
    const parts = ['What went wrong', 'What did you do', 'What did you learn?'];
    const inParts = (...of: number[]): Version => ({
      sentences: GOOD.sentences.map((sentence, at) => ({ ...sentence, part: of[at] ?? 1 })),
    });
    expect(judged(inParts(1, 2, 2), { ...TELLING, parts })).toMatchObject({
      refused: [],
      left: ['What did you learn?'],
    });
    expect(why(inParts(1, 1, 1), { parts })).toEqual(['a part left out', 'a part left out']);
  });
});

describe('the one that’s taken', () => {
  const best = (versions: Version[], telling: Partial<Telling> = {}) =>
    versions.findIndex(
      (one) => wordsOf(one) === chosen(versions, { ...TELLING, ...telling }).best?.words,
    );

  it('is none where every one is turned down, each with why', () => {
    const { best: none, all } = chosen(
      [withMore('I rang the office.'), { sentences: [] }],
      TELLING,
    );
    expect(none).toBeUndefined();
    expect(all.map(({ refused }) => refused.length > 0)).toEqual([true, true]);
  });

  it('is never one turned down, however well it reads', () => {
    expect(best([withMore('I rang the office.'), { sentences: [START, DID, END] }])).toBe(1);
  });

  it('is the one that keeps most of what they gave', () => {
    const thin: Version = {
      sentences: [
        say('There was nobody down for the ferry.', [1]),
        say('I asked who could stay, because I didn’t want people stood in the rain.', [2]),
        say('It was late and some of them were annoyed, which I got.', [3]),
      ],
    };
    expect(best([thin, GOOD])).toBe(1);
    expect(best([GOOD, thin])).toBe(0);
  });

  it('is good as it is where nothing’s turned down and little’s against it', () => {
    expect(judged(GOOD, TELLING).refused).toEqual([]);
    expect(isGoodAsIs(GOOD, TELLING)).toBe(true);
    const madeUp: Version = {
      sentences: [
        ...GOOD.sentences,
        say('My manager was impressed that it still sailed on the hour.', [3]),
      ],
    };
    expect(judged(madeUp, TELLING).against).toBeLessThanOrEqual(3);
    expect(isGoodAsIs(madeUp, TELLING)).toBe(false);
    // One that can be shown, and has more wrong with it than one serious fault, waits for the others.
    const looksBack: Version = {
      sentences: [...GOOD.sentences, say('I wasn’t sure I was up to it, I think.', [])],
    };
    expect(judged(looksBack, TELLING).refused).toEqual([]);
    expect(judged(looksBack, TELLING).against).toBeGreaterThan(3);
    expect(isGoodAsIs(looksBack, TELLING)).toBe(false);
    // What it keeps of what they gave is no excuse for it.
    expect(judged(looksBack, TELLING).cost).toBeLessThan(3);
    // One with a part of the question left out waits too, as another may have answered it.
    const parts = ['What happened?', 'What did you do?'];
    const owned = say(`I should have asked sooner. ${DID.text}`, [2]);
    const saidFor = (...of: number[]): Version => ({
      sentences: [START, owned, END].map((one, at) => ({ ...one, part: of[at] ?? 1 })),
    });
    const half = judged(saidFor(1, 1, 1), { ...TELLING, parts });
    expect(half).toMatchObject({ refused: [], left: ['What did you do?'] });
    expect(half.against).toBeLessThanOrEqual(3);
    expect(isGoodAsIs(saidFor(1, 1, 1), { ...TELLING, parts })).toBe(false);
    expect(isGoodAsIs(saidFor(1, 2, 1), { ...TELLING, parts })).toBe(true);
  });

  it('has no pleasure on the end that they never said', () => {
    const ending = (last: string, telling: Partial<Telling> = {}, part?: number) =>
      judged({ sentences: [START, DID, say(last, [3], part)] }, { ...TELLING, ...telling }).words;
    const sailed = 'It still sailed an hour late.';
    const cut = (last: string) => last.slice(ending('').length).trim();
    for (const tail of [
      ', which I was really happy about.',
      ', and I’m still pleased about that.',
      " and I'm really proud of it.",
      ', so I was glad!',
      ', and I’m genuinely proud of it.',
      ', which I am very glad of',
      ', which is really nice to see.',
      ', and it felt great.',
      ', which still makes me really happy.',
      ' and that made me so very happy!',
      ', which was the bit I was proudest of.',
      ', which is what I’m most pleased with.',
    ])
      expect(cut(ending(`${sailed.slice(0, -1)}${tail}`)), tail).toBe(sailed);
    // All there is of a sentence goes with it, unless a part of the question has nothing else.
    expect(ending('I’m still really proud of that.')).toBe(ending(''));
    expect(ending('I’m still really proud of that.', {}, 2)).toContain('proud');
    // Two sentences in one have one full stop left.
    expect(cut(ending(`${sailed} And I was really happy with it.`))).toBe(sailed);
    // It's somebody else's, not pleasure, what happened too, or theirs: they said it themselves.
    for (const kept of [
      'The crew said they were happy with it.',
      'It sailed and I was glad to hand over the keys.',
      'It sailed, and I was happy with it until the next one broke.',
      'It sailed late, and I was not very happy about that.',
      'It sailed late, which was not great.',
      'It sailed late, which made me less happy.',
      'It sailed late, which was the part I was least happy about.',
      'It sailed late, and the crossing was good enough for them.',
      'It sailed late, which was still not great.',
      'It sailed late, and I was really not happy about it.',
      'It sailed late, and it was no good.',
      'It sailed late, which was far from good.',
      'It sailed late, which was hardly great.',
      'It sailed late, and I was just glad that nobody missed the crossing.',
      'I was glad it still sailed.',
    ])
      expect(cut(ending(kept)), kept).toBe(kept);
    const facts = [{ tells: 'said' as const, text: 'It sailed late. I was proud of the crew.' }];
    expect(ending('It sailed, and I was proud of that.', { facts })).toContain('proud of that');
  });

  it('stops on what happened, and not on what they made of it', () => {
    const looksBack: Version = {
      sentences: [...GOOD.sentences, say('I should have looked at the rota sooner, I think.', [])],
    };
    expect(best([looksBack, GOOD])).toBe(1);
  });

  it('costs more for each thing that makes a worse answer', () => {
    const cost = (version: Version, telling: Partial<Telling> = {}) =>
      judged(version, { ...TELLING, ...telling }).cost;
    const instead = (last: Sentence): Version => ({ sentences: [START, DID, last] });
    const parts = ['What went wrong', 'What did you do', 'What did you learn?'];
    const inParts = (...of: number[]): Version => ({
      sentences: GOOD.sentences.map((sentence, at) => ({ ...sentence, part: of[at] ?? 1 })),
    });
    const cases: readonly [what: string, better: number, worse: number, by: number][] = [
      ['a part left', cost(inParts(1, 2, 3), { parts }), cost(inParts(1, 2, 2), { parts }), 2],
      [
        'anybody’s words',
        cost(withMore('I moved the cones.')),
        cost(withMore('I moved a few things.')),
        0.9,
      ],
      [
        'a doubt of themselves',
        cost(withMore('I was sure of it, I think.')),
        cost(withMore('I wasn’t confident, I think.')),
        2.5,
      ],
      [
        'a bad ending nobody owns',
        cost(instead(say(`${END.text.slice(0, -1)}, which was fair enough.`, [3]))),
        cost(instead(say(`${END.text.slice(0, -1)}, which was a shame.`, [3]))),
        1.4,
      ],
      [
        'less of what they gave',
        cost(GOOD),
        cost({ sentences: [say('Nobody was down for the ferry.'), DID, END] }),
        0.5,
      ],
      [
        'a tell-tale phrase',
        cost(withMore('I was good at that part.')),
        cost(withMore('I was passionate about that part.')),
        1.9,
      ],
      [
        'a short last line',
        cost(GOOD),
        cost({ sentences: [...GOOD.sentences, say('It sailed an hour late.', [3])] }),
        1.4,
      ],
      ...[
        'I’m proudest of',
        'I am really proud of',
        'I’m very proud of',
        'What I’m most proud of is',
        'The one I’m most proud of is',
        'The thing I’m proudest of is',
        'The one thing that I’m proud of is',
        'Something I’m proud of is',
        'One of the things I’m most proud of is',
        'My proudest moment was',
        'One of my proudest moments was',
      ].map((back): [string, number, number, number] => [
        `“${back}”`,
        cost({ sentences: [say('The ramp drill at Kelpline.'), ...GOOD.sentences] }),
        cost({ sentences: [say(`${back} the ramp drill at Kelpline.`), ...GOOD.sentences] }),
        2,
      ]),
      ['too many words', cost(GOOD, { length: [40, 90] }), cost(GOOD, { length: [10, 20] }), 2],
      ['too few', cost(GOOD, { length: [40, 90] }), cost(GOOD, { length: [90, 120] }), 2],
    ];
    for (const [what, better, worse, by] of cases)
      expect(worse - better, what).toBeGreaterThanOrEqual(by);
    // Said after the thing is named, it's what they think of it.
    expect(cost(withMore('That’s the one I’m proud of.'))).toBe(
      cost(withMore('That’s the one I’m fond of.')),
    );
    const starting = (words: string) => cost({ sentences: [say(words), ...GOOD.sentences] });
    expect(starting('I made a ramp drill that I’m really proud of.')).toBe(
      starting('I made a ramp drill that I’m really fond of.'),
    );
    expect(starting('The ramp drill at Kelpline is the one I’m proud of.')).toBe(
      starting('The ramp drill at Kelpline is the one I’m fond of.'),
    );
  });

  it('is the one with fewest words that aren’t theirs, where they told it themselves', () => {
    const facts = [{ tells: 'said' as const, text: `${START.text} ${DID.text} ${END.text}` }];
    const saying = (more: string): Version => ({
      sentences: [START, { ...DID, text: `${DID.text} ${more}` }, END],
    });
    const plain = saying('');
    const cost = (version: Version, telling: Partial<Telling> = {}) =>
      judged(version, { ...TELLING, facts, ...telling }).cost;
    // A short thought is no more than one is.
    expect(cost(saying('It bugged me, honestly.'))).toBeCloseTo(cost(plain));
    const five = saying('Kettles rattle whenever lanterns swing.');
    expect(cost(five)).toBeCloseTo(cost(plain) + 1);
    expect(best([five, plain], { facts })).toBe(1);
    // Where it was, and what the question or the request says, are words it was given.
    for (const given of [
      { where: 'Kettles Rattle Whenever' },
      { question: 'Kettles rattle whenever?' },
      { also: ['Kettles rattle whenever.'] },
    ])
      expect(cost(five, given), JSON.stringify(given)).toBeLessThan(cost(five) - 0.9);
    // What they tapped is in fillfree's words, and is to be said in others.
    const tapped = { facts: TELLING.facts };
    expect(cost(five, tapped) - cost(plain, tapped)).toBeLessThan(0.5);
    // Unless they said every step themselves.
    const stepByStep = { facts: TELLING.facts.map((fact) => ({ ...fact, isTheirs: true })) };
    expect(cost(five, stepByStep) - cost(plain, stepByStep)).toBeGreaterThan(0.9);
    // And none of an answer's words are theirs where they told it in another language.
    const spanish = {
      facts: [
        {
          tells: 'said' as const,
          text: 'El ferry de la noche no tenía a nadie para abrir la rampa y pregunté a los compañeros quién podía quedarse.',
        },
      ],
    };
    expect(cost(five, spanish) - cost(plain, spanish)).toBeLessThan(0.5);
    // Nor is it known which of another language's words only join the rest.
    const inSpanish = { ...spanish, language: 'es' as const };
    const joined = saying('Porque entonces faltaba gente aquella tarde.');
    expect(cost(joined, inSpanish) - cost(plain, inSpanish)).toBeLessThan(0.5);
  });

  it('says where it was, past its first words', () => {
    const where = 'Kelp Ferries';
    const first: Version = {
      sentences: [
        say('At Kelp Ferries, the night ferry had nobody down to open the ramp.'),
        DID,
        END,
      ],
    };
    const later: Version = {
      sentences: [
        say('The night ferry at Kelp Ferries had nobody down to open the ramp.'),
        DID,
        END,
      ],
    };
    expect(best([GOOD, first, later], { where })).toBe(2);
    expect(best([GOOD, first], { where })).toBe(1);
  });

  it('opens as none of their answers elsewhere does', () => {
    const other: Version = {
      sentences: [say('Nobody was down to open the ramp for the night ferry.'), DID, END],
    };
    const unsent = { theirs: '', openings: ['the night ferry had'] };
    expect(best([GOOD, other], { unsent })).toBe(1);
  });
});
