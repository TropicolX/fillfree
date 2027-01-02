import { describe, expect, it } from 'vitest';
import { firstSentence, outcomeWords, secondsBetween, secondsWords } from './practice-done';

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

  it('says what came of it, one in the singular, and that nothing was sent', () => {
    expect(outcomeWords({ filled: 9, fromYou: 1 })).toBe(
      '9 fields filled for you, and 1 answer from you, kept for next time. Nothing was sent: it was practice.',
    );
    expect(outcomeWords({ filled: 1, fromYou: 2 })).toBe(
      '1 field filled for you, and 2 answers from you, kept for next time. Nothing was sent: it was practice.',
    );
    expect(outcomeWords({ filled: 8, fromYou: 0 })).toBe(
      '8 fields filled for you. Nothing was sent: it was practice.',
    );
  });
});

describe('a longer answer on practice done’s picture', () => {
  it('is its first sentence, before another or a line of its own', () => {
    expect(firstSentence('I want room to grow as a designer. I like small teams.')).toBe(
      'I want room to grow as a designer.',
    );
    expect(
      firstSentence('I want room to grow as a designer.\n\nFor this job: the leads rotate.'),
    ).toBe('I want room to grow as a designer.');
    expect(firstSentence('I want room to grow\n\nFor this job: the leads rotate.')).toBe(
      'I want room to grow',
    );
  });

  it('isn’t cut at a stop inside a sentence, a title’s or an initial’s too, and is all of an answer of one', () => {
    expect(firstSentence('I want to lead, e.g. a small team, again. And more.')).toBe(
      'I want to lead, e.g. a small team, again.',
    );
    expect(firstSentence('I want a Sr. Designer role at a U.S. Company. More.')).toBe(
      'I want a Sr. Designer role at a U.S. Company.',
    );
    expect(firstSentence('Working with Dr. Ines Marlow. Next.')).toBe(
      'Working with Dr. Ines Marlow.',
    );
    expect(firstSentence('I want to work in the U.S.\n\nFor this job: the leads rotate.')).toBe(
      'I want to work in the U.S.',
    );
    expect(firstSentence('Room to grow')).toBe('Room to grow');
    expect(firstSentence('')).toBe('');
  });
});
