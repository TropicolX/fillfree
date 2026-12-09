import { describe, expect, it } from 'vitest';
import { secondsBetween, secondsWords, statWords } from './practice-done';

describe('practice done’s words', () => {
  it('says the time in seconds, one in the singular', () => {
    expect(secondsWords(1)).toBe('1 second.');
    expect(secondsWords(14)).toBe('14 seconds.');
  });

  it('rounds the time to whole seconds, and never says none', () => {
    expect(secondsBetween(1000, 15_400)).toBe(14);
    expect(secondsBetween(1000, 15_600)).toBe(15);
    expect(secondsBetween(1000, 1200)).toBe(1);
  });

  it('reads on from each number, one in the singular', () => {
    expect(statWords.filled(8)).toBe('fields filled for you');
    expect(statWords.filled(1)).toBe('field filled for you');
    expect(statWords.fromYou(1)).toBe('answer from you, saved for next time');
    expect(statWords.fromYou(2)).toBe('answers from you, saved for next time');
  });
});
