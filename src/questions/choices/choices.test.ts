import { describe, expect, it } from 'vitest';
import { habitsIn, readsAsMachine } from '../../writing/habits';
import { questionOn } from '../practice';
import { STORY_THEMES, storyKindOf, type StoryKind } from '../themes';
import { ownChoices } from './choices';

/* What someone can tap to tell a story (SPEC 4.14, "Taps first, and the answer straight after"). */

const ON_NONE = 'What was your hardest week at the harbour?';

/** A question of each kind, with its choices, from a first step that's the usual or a quieter one. */
const CARDS = [...STORY_THEMES.map(({ id }) => id), 'any' as const].flatMap((kind: StoryKind) => {
  const question = kind === 'any' ? ON_NONE : (questionOn(kind) ?? '');
  const { about } = ownChoices(question);
  return [about.first, about.other].map((abouts) => {
    const { did, ended } = ownChoices(question, abouts[0]);
    return { kind, question, abouts, dids: did.first, endeds: ended.first };
  });
});
const BEFORE_THE_END = CARDS.flatMap(({ abouts, dids }) => [...abouts, ...dids]);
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

  it('are never the same twice', () => {
    expect(ALL).toHaveLength(8 * 2 * 3 * 4);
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
      return every('about').flatMap((about) =>
        every('did').flatMap((did) => every('ended').map((ended) => `${about}. ${did}. ${ended}.`)),
      );
    });
    expect(threes).toHaveLength(8 * 8 ** 3);
    expect(threes.filter((told) => readsAsMachine(habitsIn(told)))).toEqual([]);
  });

  it('bring quieter ones for “Something else”, and start with those after a quieter moment', () => {
    const question = 'Tell us about a time you disagreed with a teammate.';
    const usual = ownChoices(question);
    expect(usual.about.other[0]).toBe('I disagreed but went along with it');
    expect(usual.did.first[2]).toBe('I showed them an example of what I was worried about');
    expect(usual.did.other[0]).toBe('I said what I thought once, and left it there');
    expect(usual.ended.first[3]).toBe('We never really agreed, but it got done');
    expect(usual.ended.other[0]).toBe('It blew over, and we were fine after');
    expect(ownChoices(question, usual.about.first[2])).toEqual(usual);
    const quiet = ownChoices(question, usual.about.other[2]);
    expect(quiet.about).toEqual(usual.about);
    expect(quiet.did).toEqual({ first: usual.did.other, other: usual.did.first });
    expect(quiet.ended).toEqual({ first: usual.ended.other, other: usual.ended.first });
    // What they said in their own words is nobody's choice.
    expect(ownChoices(question, 'The mate wanted to wait for the tide')).toEqual(usual);
  });
});
