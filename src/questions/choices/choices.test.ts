import { describe, expect, it } from 'vitest';
import { habitsIn, readsAsMachine } from '../../writing/habits';
import { questionOn } from '../practice';
import { STORY_THEMES, storyKindOf, type StoryKind } from '../themes';
import { ownChoices } from './choices';
import { BY_WORK, type LineOfWork } from './line-of-work';

/* What someone can tap to tell a story (SPEC 4.14, "Taps first, and the answer straight after"). */

const ON_NONE = 'What was your hardest week at the harbour?';

/** A question of each kind, with its choices, from a first step that's the usual or a quieter one. */
const CARDS = [...STORY_THEMES.map(({ id }) => id), 'any' as const].flatMap((kind: StoryKind) => {
  const question = kind === 'any' ? ON_NONE : (questionOn(kind) ?? '');
  const { about } = ownChoices(question);
  return [about.first, about.other].map((abouts) => {
    const { did, ended } = ownChoices(question, { about: abouts[0] });
    return { kind, question, abouts, dids: did.first, endeds: ended.first };
  });
});
const WORKS = Object.keys(BY_WORK) as LineOfWork[];
const BEFORE_THE_END = [
  ...CARDS.flatMap(({ abouts, dids }) => [...abouts, ...dids]),
  ...WORKS.flatMap((work) => Object.values(BY_WORK[work]).flat()),
];
const ENDS = CARDS.flatMap(({ endeds }) => endeds);
const ALL = [...BEFORE_THE_END, ...ENDS];

describe('fillfree’s own choices', () => {
  it('are of the kind the question asks for', () => {
    for (const { kind, question } of CARDS) expect(storyKindOf(question), question).toBe(kind);
    expect(ownChoices('Tell us about a time you disagreed with a teammate.').about.first[0]).toBe(
      'Two of us wanted to do the same thing in different ways',
    );
    expect(ownChoices('Describe a mistake you made.').about.first[1]).toBe(
      'I forgot something I’d said I would do',
    );
    expect(ownChoices(ON_NONE).about.first[0]).toBe(
      'Something went wrong and people were waiting on me',
    );
  });

  it('say what it was about as their line of work would, and go on the same', () => {
    const question = 'Tell us about a time you disagreed with a teammate.';
    const anyone = ownChoices(question);
    const first = (work: LineOfWork) => ownChoices(question, { work }).about.first[0];
    expect(first('software')).toBe(
      'A teammate wanted to rewrite something right before a release and I didn’t',
    );
    expect(first('care')).toBe('A colleague and I had different ideas about who to see first');
    for (const work of WORKS) {
      const { about, ...after } = ownChoices(question, { work });
      expect(about.first, work).not.toEqual(anyone.about.first);
      expect({ ...after, other: about.other }, work).toEqual({
        did: anyone.did,
        ended: anyone.ended,
        other: anyone.about.other,
      });
    }
  });

  it('are never the same twice', () => {
    expect(ALL).toHaveLength(8 * 2 * 3 * 4 + WORKS.length * 8 * 4);
    expect(new Set(ALL).size).toBe(ALL.length);
  });

  it('are short, and as somebody would say them', () => {
    for (const choice of ALL) {
      expect(choice, choice).toMatch(/^\p{Lu}[\p{L}’, -]+\p{L}$/u);
      // Three lines of a pill in the narrowest panel.
      expect(choice.length, choice).toBeLessThanOrEqual(80);
    }
  });

  it('never read as a machine’s, by themselves or whichever three are tapped', () => {
    for (const choice of BEFORE_THE_END)
      expect(habitsIn(`${choice}. That was the Friday.`), choice).toEqual([]);
    for (const choice of ENDS) expect(habitsIn(`${choice}.`), choice).toEqual([]);
    // Any step can be tapped from its first four or from its quieter ones.
    const threes = [...new Set(CARDS.map(({ question }) => question))].flatMap((question) => {
      const at = ownChoices(question);
      const every = (step: keyof typeof at) => [...at[step].first, ...at[step].other];
      const abouts = WORKS.flatMap((work) => ownChoices(question, { work }).about.first);
      return [...every('about'), ...abouts].flatMap((about) =>
        every('did').flatMap((did) => every('ended').map((ended) => `${about}. ${did}. ${ended}.`)),
      );
    });
    expect(threes).toHaveLength(8 * (8 + WORKS.length * 4) * 8 ** 2);
    expect(threes.filter((told) => readsAsMachine(habitsIn(told)))).toEqual([]);
  });

  it('bring quieter ones for “Something else”, and start with those after a quieter moment', () => {
    const question = 'Tell us about a time you disagreed with a teammate.';
    const usual = ownChoices(question);
    expect(usual.about.other[0]).toBe('I disagreed but went along with it');
    expect(usual.did.first[2]).toBe('I waited until things were calmer, and brought it up again');
    expect(usual.did.other[0]).toBe('I said what I thought once, and left it there');
    expect(usual.ended.first[3]).toBe('We never really agreed, but it worked out all right');
    expect(usual.ended.other[0]).toBe('It blew over, and we were fine after');
    expect(ownChoices(question, { about: usual.about.first[2] })).toEqual(usual);
    const quiet = ownChoices(question, { about: usual.about.other[2] });
    expect(quiet.about).toEqual(usual.about);
    expect(quiet.did).toEqual({ first: usual.did.other, other: usual.did.first });
    expect(quiet.ended).toEqual({ first: usual.ended.other, other: usual.ended.first });
    // What they said in their own words is nobody's choice.
    expect(ownChoices(question, { about: 'The mate wanted to wait for the tide' })).toEqual(usual);
  });
});
