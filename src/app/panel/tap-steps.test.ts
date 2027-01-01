import { describe, expect, it } from 'vitest';
import type { AskStep } from '../../questions/prepare/prepare';
import { givenSteps, NOTHING_GIVEN, saidAt, tapOn, typedIn, withGiven } from './tap-steps';

/* What somebody gives on the card that asks a written question in taps, for a made-up planner. */

const QUESTION = 'How do you plan the crossings for a busy week?';
const HOW: AskStep = {
  prompt: 'How did the week get planned?',
  many: true,
  choices: [{ name: 'On the board first' }, { name: 'The skippers see it' }, { name: 'By hand' }],
};
const SCENE = { name: 'Old list', scene: 'The list on the wall was a day old.' };
const WHAT: AskStep = { prompt: 'Which happened?', many: false, choices: [SCENE] };

describe('what’s given at a step', () => {
  it('is every choice ticked where it takes several, and the one tapped where it takes one', () => {
    const one = tapOn(HOW, { tapped: [], typed: 'mostly' }, 'By hand');
    expect(one).toEqual({ tapped: ['By hand'], typed: 'mostly' });
    const two = tapOn(HOW, one, 'On the board first');
    expect(two.tapped).toEqual(['By hand', 'On the board first']);
    expect(tapOn(HOW, two, 'By hand').tapped).toEqual(['On the board first']);
    expect(tapOn({ ...HOW, many: false }, two, 'The skippers see it').tapped).toEqual([
      'The skippers see it',
    ]);
  });

  it('is kept with the others, those before it that were passed as nothing', () => {
    const now = { tapped: ['Old list'], typed: '' };
    expect(withGiven([], 1, now)).toEqual([NOTHING_GIVEN, now]);
    expect(withGiven([now, now], 0, NOTHING_GIVEN)).toEqual([NOTHING_GIVEN, now]);
  });

  it('is said on one line, and not at all where they passed it', () => {
    expect(saidAt({ tapped: ['By hand', 'Old list'], typed: ' at night ' })).toBe(
      'By hand, Old list, at night',
    );
    expect(saidAt({ tapped: [], typed: '  ' })).toBeUndefined();
    expect(saidAt(undefined)).toBeUndefined();
  });

  it('is all they typed on the card as one, for the box of the question’s own card', () => {
    const given = [
      { tapped: ['By hand'], typed: ' At night. ' },
      { tapped: [], typed: ' ' },
      { tapped: [], typed: 'A crane broke.' },
    ];
    expect(typedIn({ given, at: 2 })).toBe('At night. A crane broke.');
    expect(typedIn(undefined)).toBe('');
  });
});

describe('what an answer is written from', () => {
  it('is each step with what they gave it, in its choices’ order', () => {
    const given = [{ tapped: ['By hand', 'On the board first'], typed: ' at night ' }];
    expect(givenSteps(QUESTION, [HOW, WHAT], given)).toEqual([
      {
        prompt: HOW.prompt,
        tapped: [{ name: 'On the board first' }, { name: 'By hand' }],
        typed: 'at night',
      },
      { prompt: WHAT.prompt, tapped: [] },
    ]);
    expect(
      givenSteps(QUESTION, [WHAT], [{ tapped: ['Old list'], typed: '' }])?.[0]?.tapped,
    ).toEqual([SCENE]);
  });

  it('is nothing where they gave nothing', () => {
    expect(givenSteps(QUESTION, [HOW], [{ tapped: [], typed: ' ' }])).toBeUndefined();
    expect(givenSteps(QUESTION, [HOW, WHAT], [])).toBeUndefined();
  });

  it('is what they typed of the question, where a step never came', () => {
    const typed = { tapped: [], typed: 'I walk the quay first.' };
    expect(givenSteps(QUESTION, [], [typed])).toEqual([
      { prompt: QUESTION, tapped: [], typed: typed.typed },
    ]);
    const tapped = { tapped: ['By hand'], typed: '' };
    expect(givenSteps(QUESTION, [HOW], [tapped, typed])).toHaveLength(2);
    // A step they went on to, which never came, and where they gave nothing, isn't one.
    expect(givenSteps(QUESTION, [HOW], [tapped, NOTHING_GIVEN])).toHaveLength(1);
  });
});
