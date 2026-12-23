import { describe, expect, it } from 'vitest';
import {
  bySource,
  cameWords,
  freshLine,
  paragraphs,
  sameLine,
  sortedAnswers,
} from './answer-words';

/* A made-up application's answers, as its row in "Ready to submit" shows them (SPEC 2.4). */

describe('a ready application’s answers', () => {
  it('are new or the same as approved before, in the form’s order, and one with no source is neither', () => {
    const answers = [
      { question: 'First name', answer: 'Alex', came: { from: 'profile' as const } },
      { question: 'Why Northwind?', answer: 'The routes.', came: { from: 'new' as const } },
      { question: 'Preferred name', answer: 'Alex' },
      {
        question: 'Why ferries?',
        answer: 'Northwind runs the routes I grew up on.',
        came: { from: 'kept' as const, company: 'Harbour Ferries' },
      },
      { question: 'Anything else?', answer: 'The tides.', came: { from: 'new' as const } },
    ];

    const { fresh, same } = sortedAnswers(answers);

    expect(fresh.map(({ question }) => question)).toEqual(['Why Northwind?', 'Anything else?']);
    expect(same.map(({ question }) => question)).toEqual(['First name', 'Why ferries?']);
    expect(sortedAnswers([{ question: 'Preferred name', answer: 'Alex' }])).toEqual({
      fresh: [],
      same: [],
    });
  });

  it('are counted in words, one and many', () => {
    expect(freshLine(1)).toBe('1 new answer');
    expect(freshLine(3)).toBe('3 new answers');
    expect(sameLine(1)).toBe('1 answer the same as you approved before');
    expect(sameLine(1200)).toBe('1,200 answers the same as you approved before');
  });

  it('that are the same as before are under where they came from, each source once, in the form’s order', () => {
    const first = { question: 'First name', answer: 'Alex', came: { from: 'profile' as const } };
    const ferries = {
      question: 'Why ferries?',
      answer: 'The tides.',
      came: { from: 'kept' as const, company: 'Harbour Ferries' },
    };
    const email = {
      question: 'Email',
      answer: 'alex@example.com',
      came: { from: 'profile' as const },
    };
    const cafe = {
      question: 'Why here?',
      answer: 'The coffee.',
      came: { from: 'kept' as const, company: 'Pier Cafe' },
    };

    expect(bySource([first, ferries, email, cafe])).toEqual([
      { words: 'From your profile', answers: [first, email] },
      { words: 'From your answer for Harbour Ferries', answers: [ferries] },
      { words: 'From your answer for Pier Cafe', answers: [cafe] },
    ]);
    expect(bySource([])).toEqual([]);
  });

  it('are in their paragraphs, as a blank line parts them', () => {
    expect(paragraphs('The routes.\n\n  \nThe crew,\nand the tides.\n')).toEqual([
      'The routes.',
      'The crew,\nand the tides.',
    ]);
    expect(paragraphs('Yes')).toEqual(['Yes']);
  });

  it('say where each came from', () => {
    expect(cameWords({ from: 'profile' })).toBe('From your profile');
    expect(cameWords({ from: 'saved' })).toBe('From your saved answers');
    expect(cameWords({ from: 'kept', company: 'Harbour Ferries' })).toBe(
      'From your answer for Harbour Ferries',
    );
    expect(cameWords({ from: 'kept' })).toBe('From your answer on an earlier form');
    expect(cameWords({ from: 'job' })).toBe('From where fillfree found the job');
  });

  it('say “answers” over more than one kept answer', () => {
    expect(cameWords({ from: 'kept', company: 'Harbour Ferries' }, 2)).toBe(
      'From your answers for Harbour Ferries',
    );
    expect(cameWords({ from: 'kept' }, 3)).toBe('From your answers on earlier forms');
    expect(cameWords({ from: 'kept' }, 1)).toBe('From your answer on an earlier form');
    const answered = (question: string) => ({
      question,
      answer: 'Yes',
      came: { from: 'kept' as const, company: 'Pier Cafe' },
    });
    expect(bySource([answered('Why here?'), answered('Notice?')])[0]?.words).toBe(
      'From your answers for Pier Cafe',
    );
  });
});
