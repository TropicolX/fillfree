import { describe, expect, it } from 'vitest';
import type { Region } from './job';
import { comingTo, inOrderFor, shelfOf } from './shelves';

const inThese = (countries: string[], regions: Region[] = []) => shelfOf({ countries, regions });

describe('which shelf a job is on', () => {
  it('is its country’s, or the one that those with few jobs share', () => {
    expect(['US', 'SE', 'IN'].map((country) => inThese([country]))).toEqual(['US', 'SE', 'IN']);
    expect(['NO', 'KE', 'IS'].map((country) => inThese([country]))).toEqual([
      ...['others', 'others', 'others'],
    ]);
  });

  it('is one for all that aren’t in one country alone', () => {
    const several = [
      ...[inThese(['SE', 'NO']), inThese(['NO', 'IS']), inThese([])],
      ...[inThese([], ['EU']), inThese(['SE'], ['EU']), inThese([], ['anywhere'])],
    ];
    expect(new Set(several)).toEqual(new Set(['several']));
  });
});

describe('the order to fetch the shelves in', () => {
  const shelves = Object.fromEntries(
    Object.entries({ SE: 9, US: 50, others: 20, several: 5, DE: 30 }).map(([shelf, jobs]) => [
      shelf,
      { jobs },
    ]),
  );

  it('has all there is in their countries first, the ones with the most jobs first', () => {
    expect(inOrderFor(['SE', 'DE'], shelves)).toEqual({
      first: ['DE', 'SE', 'several'],
      rest: ['US', 'others'],
    });
    expect(inOrderFor(['NO', 'IS'], shelves)).toEqual({
      first: ['others', 'several'],
      rest: ['US', 'DE', 'SE'],
    });
  });

  it('has what everyone needs first where they say no country, and passes over one with no jobs', () => {
    expect(inOrderFor([], shelves).first).toEqual(['several']);
    expect(inOrderFor(['FR'], shelves)).toEqual({
      first: ['several'],
      rest: ['US', 'DE', 'others', 'SE'],
    });
  });

  it('says which of some places have jobs still to come', () => {
    const coming = new Set(['DE', 'others']);
    expect(comingTo(coming, ['SE', 'DE', 'IS', 'unsaid'])).toEqual(['DE', 'IS']);
    expect(comingTo(coming, ['everywhere', 'but:DE'])).toEqual(['everywhere', 'but:DE']);
    expect(comingTo(new Set(), ['everywhere'])).toEqual([]);
    // Jobs in several countries have a shelf of their own, and those that name none are there too.
    const several = new Set(['several']);
    expect(comingTo(several, ['SE', 'unsaid'])).toEqual(['SE', 'unsaid']);
    // Before there's an index, any could.
    expect(comingTo(undefined, ['SE'])).toEqual(['SE']);
  });
});
