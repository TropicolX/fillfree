import { describe, expect, it } from 'vitest';
import { partsOf, ticksBetween } from './ticks';

describe('counts that tick as an answer lands', () => {
  it('splits words at their counts, keeping them', () => {
    expect(partsOf('Filled 6 of 7 fields. 1 left for you.')).toEqual([
      'Filled ',
      '6',
      ' of ',
      '7',
      ' fields. ',
      '1',
      ' left for you.',
    ]);
    expect(partsOf('Filling the form.')).toEqual(['Filling the form.']);
  });

  it('says which counts rose and which fell, where the words round them are the same', () => {
    expect(
      ticksBetween(
        'Filled 5 of 7 fields. 2 left for you.',
        'Filled 6 of 7 fields. 1 left for you.',
      ),
    ).toEqual(['up', undefined, 'down']);
    expect(ticksBetween('2 left, optional', '1 left, optional')).toEqual(['down']);
  });

  it('compares counts as numbers, so 9 to 10 rises', () => {
    expect(ticksBetween('9 left', '10 left')).toEqual(['up']);
  });

  it('moves none where the words are the same, or reworded', () => {
    expect(ticksBetween('2 left', '2 left')).toEqual([undefined]);
    expect(
      ticksBetween(
        'Filled 6 of 7 fields. 1 left for you.',
        'Filled all 7 fields. Check it before you go on.',
      ),
    ).toEqual([undefined]);
    expect(ticksBetween('1 left', '1 left, optional')).toEqual([undefined]);
  });
});
