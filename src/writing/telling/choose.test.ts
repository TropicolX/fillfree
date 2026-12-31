import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../examples';
import { chosen, judged, wordsOf, type Refused } from './choose';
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

/** A sentence, from the facts it says, with what it adds. */
const say = (text: string, from: number[] = [1], added = '', part?: number): Sentence => ({
  text,
  from,
  added,
  without: '',
  instead: [],
  ...(part === undefined ? {} : { part }),
});

const START = say('The night ferry had nobody down to open the ramp.', [1]);
const DID = say(
  'I asked the day crew who could stay, because I didn’t want people stood out in the rain, and we swapped two of the breaks.',
  [2],
  'because I didn’t want people stood out in the rain',
);
const END = say('It still sailed an hour late and some of the passengers were annoyed.', [3]);
const GOOD: Version = { sentences: [START, DID, END] };

const why = (version: Version, telling: Partial<Telling> = {}): Refused[] =>
  judged(version, { ...TELLING, ...telling }).refused.map((one) => one.why);
/** The good one with a sentence more in the middle. */
const withMore = (text: string): Version => ({ sentences: [START, DID, say(text, [2]), END] });

describe('an answer’s words', () => {
  const long = (start: string) => `${start} ${'and then I went on down the ramp '.repeat(7)}again.`;

  it('go in the question’s order, a short part on with the next', () => {
    expect(
      wordsOf({
        sentences: [say('It sailed.', [3], '', 2), say('It broke.', [1], '', 1), say(' ', [1])],
      }),
    ).toBe('It broke. It sailed.');
  });

  it('have a paragraph for a part that’s long enough to be one', () => {
    const parts = [long('First'), long('Second'), 'It sailed.'];
    expect(
      wordsOf({ sentences: parts.map((text, at) => say(text, [1], '', at + 1)) }).split('\n\n'),
    ).toEqual([parts[0], `${parts[1] ?? ''} ${parts[2] ?? ''}`]);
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

  it('is turned down where it breaks a rule of the question’s, or is no answer', () => {
    expect(why(GOOD, { rules: [{ kind: 'most-words', count: 20 }] })).toEqual(['a rule broken']);
    expect(why({ sentences: [] })).toContain('nothing');
    expect(why({ sentences: [say('- The ferry had nobody down.'), DID, END] })).toContain('a list');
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
  });

  it('may name where it was, and say what the request itself told of it', () => {
    const named = withMore('It was at Kelp Ferries.');
    expect(why(named)).toContain('a name');
    expect(why(named, { where: 'Kelp Ferries' })).toEqual([]);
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
        say('I asked who could stay, because I didn’t want people stood in the rain.', [2], 'rain'),
        say('It was late and some of them were annoyed, which I got.', [3]),
      ],
    };
    expect(best([thin, GOOD])).toBe(1);
    expect(best([GOOD, thin])).toBe(0);
  });

  it('stops on what happened, and not on what they made of it', () => {
    const looksBack: Version = {
      sentences: [...GOOD.sentences, say('I should have looked at the rota sooner, I think.', [])],
    };
    expect(best([looksBack, GOOD])).toBe(1);
  });

  it('has a thought in it, and not one beside every step', () => {
    const none: Version = {
      sentences: [
        START,
        say('I asked the day crew who could stay, and we swapped two of the breaks.', [2]),
        END,
      ],
    };
    expect(best([none, GOOD])).toBe(1);
    const every: Version = {
      sentences: GOOD.sentences.map((sentence) => ({ ...sentence, added: 'a thought' })),
    };
    expect(judged(every, TELLING).cost).toBeGreaterThan(judged(GOOD, TELLING).cost);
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
