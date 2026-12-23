import { describe, expect, it } from 'vitest';
import { saysNumber } from './says-number';

describe('whether some writing says a number', () => {
  it('knows one in digits or in any words, not only the round ones', () => {
    for (const figure of ['12%', '3', 'two', 'eleven', 'fifteen', 'forty', 'ninety', 'dozens']) {
      expect(saysNumber(`We carried ${figure} of them across.`), figure).toBe(true);
    }
    for (const said of [
      'cut the wait by half',
      'tripled it: triple the crossings',
      'twice as many',
    ]) {
      expect(saysNumber(said), said).toBe(true);
    }
    expect(saysNumber('We carried the passengers across.')).toBe(false);
  });

  it('counts “one” only where it measures something', () => {
    for (const said of [
      'We did it in one week.',
      'It fell by one percent.',
      'Not one crossing was cancelled.',
    ]) {
      expect(saysNumber(said), said).toBe(true);
    }
    for (const said of [
      'I was the one who checked the radar.',
      'One of my crew saw it differently.',
      'I’d like to lead a crossing one day.',
      'We ran one for real.',
      'One night I took the crossing alone.',
      'No one knew.',
    ]) {
      expect(saysNumber(said), said).toBe(false);
    }
  });

  it('reads a number in words only as a whole word, in any language', () => {
    expect(saysNumber('Tenía dos semanas.')).toBe(false);
    expect(saysNumber('We were ten, then twelve.')).toBe(true);
    expect(saysNumber('The onetime weekly run.')).toBe(false);
  });
});
