import { describe, expect, it } from 'vitest';
import { claims, foundIn, within } from './backed';

const POSTING = 'You’ll plan routes for  12 island\nferries – and keep the AIS log.';

describe('a passage found in a text', () => {
  it('is the text’s own words, however the copy spaced, cased, quoted or dashed it', () => {
    expect(foundIn("you'll plan routes for 12 island ferries", POSTING)).toBe(
      'You’ll plan routes for 12 island ferries',
    );
    expect(foundIn('FERRIES - AND KEEP THE AIS LOG', POSTING)).toBe(
      'ferries – and keep the AIS log',
    );
  });

  it('is none where a word differs, or it’s too short to prove anything', () => {
    expect(foundIn('plan routes for 14 island ferries', POSTING)).toBeUndefined();
    expect(foundIn('AIS log', POSTING)).toBeUndefined();
    expect(foundIn('', POSTING)).toBeUndefined();
  });

  it('may be as short as a check that holds what’s said to it asks', () => {
    expect(foundIn('ais LOG', POSTING, { fewest: 1 })).toBe('AIS log');
    expect(foundIn('AIS logs', POSTING, { fewest: 1 })).toBeUndefined();
    expect(foundIn('', POSTING, { fewest: 1 })).toBeUndefined();
  });
});

describe('what some words claim', () => {
  it('is each figure, and each word with a capital past the first', () => {
    expect(claims('Eight years at Harbour Ferries, 12 crossings a day')).toEqual([
      'Harbour',
      'Ferries',
      '12',
    ]);
  });

  it('is found only as a whole word', () => {
    expect(within('120 crossings', '12')).toBe(false);
    expect(within('12 crossings', '12')).toBe(true);
  });
});
