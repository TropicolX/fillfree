import { describe, expect, it } from 'vitest';
import { byFit, sharedWords } from './best-fit';

/* How many of a question's words an entry shares, and the order a question's entries go in. */

const told = (
  createdAt: number,
  words: string,
  more: { label?: string; facts?: string[] } = {},
) => ({
  createdAt,
  words,
  label: more.label ?? '',
  facts: (more.facts ?? []).map((text) => ({ text })),
});

describe('the words an entry shares with a question', () => {
  it('meets a word told another way: "automated" and "automation", "help" and "helped"', () => {
    expect(sharedWords('How have you used automation?', 'I automated the rota.')).toBe(1);
    expect(sharedWords('Who have you helped?', 'I help new starters.')).toBe(1);
  });

  it('counts each of the question’s words once, however often the entry says it', () => {
    expect(sharedWords('Which budget did you own?', 'The budget, the budget again.')).toBe(1);
  });

  it('counts none of the words a question is asked in, nor a word too short to say anything', () => {
    expect(
      sharedWords(
        'Tell us about a time you had to describe a situation to your team.',
        'At the time I told my team about the situation, as I had to.',
      ),
    ).toBe(1);
  });

  it('counts none of the words a language uses all the time, in any of them', () => {
    expect(sharedWords('Warum ist diese Stelle nicht neu?', 'Diese Arbeit war nicht leicht.')).toBe(
      0,
    );
  });

  it('reads a word the same with its accents or its capitals', () => {
    expect(sharedWords('Parlez-nous de votre équipe.', 'Mon EQUIPE a tout changé.')).toBe(1);
  });
});

describe('the order a question’s entries are tried in', () => {
  it('puts first the entry that shares most of its words, its label and facts too', () => {
    const none = told(3, 'I swapped the shifts round.');
    const words = told(1, 'I automated the ferry rota.');
    const label = told(2, 'Shifts swapped.', { label: 'Automated rota', facts: ['A manual rota'] });

    expect(byFit('When did you automate a manual process?', [none, words, label])).toEqual([
      label,
      words,
      none,
    ]);
  });

  it('keeps those that share as many newest first', () => {
    const older = told(1, 'I swapped the shifts round.');
    const newer = told(2, 'I moved the meeting.');

    expect(byFit('When did you automate a manual process?', [older, newer])).toEqual([
      newer,
      older,
    ]);
  });
});
