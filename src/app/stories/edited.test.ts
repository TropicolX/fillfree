import { describe, expect, it } from 'vitest';
import { edited, FACTS_MOST, sameFact } from './edited';

/* A made-up deck officer's story about a crossing in fog, changed on the Stories page. */

const FOG = {
  label: 'Crossed in fog',
  words: 'We lost the radar halfway over.',
  facts: [
    { id: 'heard-1', text: 'two engines down', confirmed: true },
    { id: 'heard-2', text: '80 passengers aboard', confirmed: true },
  ],
};

describe('a story as the person changed it', () => {
  it('takes the name and words they gave, and leaves what they didn’t change', () => {
    expect(
      edited(FOG, { name: '  Brought her in on one engine ', removed: [], added: [] }),
    ).toEqual({ ...FOG, label: 'Brought her in on one engine' });
    expect(edited(FOG, { words: ' The radar went first. ', removed: [], added: [] })).toEqual({
      ...FOG,
      words: 'The radar went first.',
    });
    expect(edited(FOG, { removed: [], added: [] })).toEqual(FOG);
  });

  it('takes out the facts they removed and adds theirs after the rest, confirmed', () => {
    expect(
      edited(FOG, { removed: ['heard-1'], added: ['docked 20 minutes late', ' '] }).facts,
    ).toEqual([
      { id: 'heard-2', text: '80 passengers aboard', confirmed: true },
      { id: 'added-1', text: 'docked 20 minutes late', confirmed: true },
    ]);
  });

  it('gives an added fact an id no fact has, and doesn’t add one it already says', () => {
    const before = {
      ...FOG,
      facts: [...FOG.facts, { id: 'added-1', text: 'fog', confirmed: true }],
    };
    expect(
      edited(before, { removed: [], added: ['Two  engines DOWN', 'a pilot boat met us'] }).facts.at(
        -1,
      ),
    ).toEqual({ id: 'added-2', text: 'a pilot boat met us', confirmed: true });
    expect(sameFact(' 80 Passengers  aboard', '80 passengers aboard')).toBe(true);
  });

  it('confirms a fact they hadn’t, in their words, where they add what it says', () => {
    const unsure = {
      ...FOG,
      facts: [...FOG.facts, { id: 'heard-3', text: 'radar out by the point', confirmed: false }],
    };
    expect(edited(unsure, { removed: [], added: ['Radar out by the point'] }).facts).toEqual([
      ...FOG.facts,
      { id: 'heard-3', text: 'Radar out by the point', confirmed: true },
    ]);
  });

  it('adds none past the most a story keeps', () => {
    const full = {
      ...FOG,
      facts: Array.from({ length: FACTS_MOST }, (_, at) => ({
        id: `f${String(at)}`,
        text: `buoy ${String(at)} passed`,
        confirmed: true,
      })),
    };
    expect(edited(full, { removed: [], added: ['a tug stood by'] }).facts).toHaveLength(FACTS_MOST);
    expect(
      edited(full, {
        removed: ['f0'],
        added: ['a tug stood by', 'the pier lights came on'],
      }).facts.at(-1),
    ).toEqual({ id: 'added-1', text: 'a tug stood by', confirmed: true });
  });
});
