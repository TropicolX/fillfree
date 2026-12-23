import { describe, expect, it } from 'vitest';
import {
  examplesFor,
  PRACTICE_QUESTIONS,
  practiceRound,
  questionOn,
  ROUND,
  tipFor,
} from './practice';
import { sparksFor } from './sparks';
import { kindsFor, STORY_THEMES } from './themes';

describe('interview practice’s questions', () => {
  it('each say a theme of their own, so none gets the sparks for any story', () => {
    const any = sparksFor('What else?').join();
    const sparks = PRACTICE_QUESTIONS.map((question) => sparksFor(question).join());
    expect(sparks).not.toContain(any);
    expect(new Set(sparks).size).toBe(PRACTICE_QUESTIONS.length);
  });

  it('come five a round, each round going on from the last and round to the start', () => {
    const [first, second, third] = [0, 1, 2].map(practiceRound);
    expect(first).toEqual(PRACTICE_QUESTIONS.slice(0, ROUND));
    expect(second).toEqual([...PRACTICE_QUESTIONS.slice(5), ...PRACTICE_QUESTIONS.slice(0, 3)]);
    expect(third).toEqual([...PRACTICE_QUESTIONS.slice(3), ...PRACTICE_QUESTIONS.slice(0, 1)]);
    for (const round of [first, second, third]) {
      expect(round).toHaveLength(ROUND);
      expect(new Set(round).size).toBe(ROUND);
    }
  });

  it('ask about every theme, so a story told for one is on it', () => {
    for (const { id } of STORY_THEMES) {
      const question = questionOn(id);
      expect(question, id).toBeDefined();
      expect(kindsFor(question)).toEqual(['a-time-when', id]);
    }
    expect(questionOn('lead')).toBe('Tell me about a time you took the lead.');
  });

  it('offer their sparks as examples, in a sentence', () => {
    expect(examplesFor('Tell me about a time you disagreed with someone you worked with.')).toBe(
      'For example: you and a teammate saw it differently, a plan you pushed back on, or someone who wanted something else.',
    );
  });
});

describe('a practice story’s tip', () => {
  it('is the first piece it’s missing: their part, then how it ended, then a number', () => {
    expect(tipFor('We moved the launch and it shipped on time with two people.')).toBe(
      'Interviewers listen for your part. Next time, say what you did, with “I”.',
    );
    expect(tipFor('I moved the launch to the next week, with two people on it.')).toBe(
      'Interviewers listen for how it ended. Next time, end with what came of it.',
    );
    expect(tipFor('I moved the launch, and it shipped on time.')).toBe(
      'A number makes it stick: how many, how long, how much. Rough is fine.',
    );
    // What they did about it is their part, with nothing after it to say how it ended.
    expect(
      tipFor('Two leads wanted different launch dates, so I put both plans side by side.'),
    ).toBe('Interviewers listen for how it ended. Next time, end with what came of it.');
    // Missing more than one, the first of them.
    expect(tipFor('We moved the launch.')).toBe(
      'Interviewers listen for your part. Next time, say what you did, with “I”.',
    );
    expect(tipFor('I moved the launch.')).toBe(
      'Interviewers listen for how it ended. Next time, end with what came of it.',
    );
  });

  it('says so where the story has them all, and is none for nothing told', () => {
    expect(tipFor('I moved the launch by 2 days, and it shipped on time.')).toBe(
      'That has what interviewers listen for: what was going on, your part, how it ended, and a number.',
    );
    expect(tipFor('  ')).toBeUndefined();
  });
});
