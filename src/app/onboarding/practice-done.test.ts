import { describe, expect, it } from 'vitest';
import { firstSentence, secondsBetween, secondsWords, statWords } from './practice-done';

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
