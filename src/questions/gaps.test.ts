import { describe, expect, it } from 'vitest';
import {
  asksAboutFailure,
  followUps,
  piecesIn,
  storyPieces,
  strengthWords,
  type Piece,
} from './gaps';

const has = (words: string) => [...piecesIn(words)].sort();

describe('a told story’s gaps, found in code', () => {
  it('finds each piece a story has', () => {
    expect(
      has('Two of the crew left in launch week, so I ran the handover, and we sailed on time.'),
    ).toEqual(['ending', 'number', 'part', 'situation']);
    expect(has('The rota was short and the season was busy.')).toEqual(['situation']);
    expect(has('')).toEqual([]);
  });

  it('asks for their part where no “I” is in it, and how it ended where it doesn’t say', () => {
    expect(followUps('The team rewrote the rota and the crossings ran.')).toEqual([
      'part',
      'ending',
    ]);
    expect(followUps('I rewrote the rota for the busy season.')).toEqual(['ending', 'number']);
    expect(followUps('We rewrote the rota and in the end the crossings ran.')).toEqual([
      'part',
      'number',
    ]);
  });

  it('never asks more than two, and nothing of a story not told', () => {
    expect(followUps('The rota was short.')).toHaveLength(2);
    expect(followUps('')).toEqual([]);
  });

  it('knows a figure in any words, not only the round ones', () => {
    for (const figure of ['eleven', 'fifteen', 'nineteen', 'forty', 'sixty', 'ninety', 'dozens']) {
      expect(piecesIn(`We carried ${figure} passengers across.`).has('number')).toBe(true);
    }
    expect(piecesIn('We carried the passengers across.').has('number')).toBe(false);
  });

  it('reads a number in words only as a whole word, in any language', () => {
    expect(piecesIn('Cada equipo tenía su idea, así que los reuní.').has('number')).toBe(false);
    expect(piecesIn('Tenía dos semanas.').has('number')).toBe(false);
    expect(piecesIn('We were ten, then twelve.').has('number')).toBe(true);
  });

  it('reads a curly apostrophe as a straight one', () => {
    expect(piecesIn('It didn’t work, so I learned to ask sooner.').has('ending')).toBe(true);
  });

  it('knows a question about something that went wrong', () => {
    expect(asksAboutFailure('Tell us about a time you failed.')).toBe(true);
    expect(asksAboutFailure('Describe a mistake you made at work.')).toBe(true);
    expect(asksAboutFailure('Tell us about a time you led a team.')).toBe(false);
  });
});

describe('a kept story’s strength', () => {
  const told = 'The timetable slipped every winter.';
  const kept = (over: Partial<Parameters<typeof storyPieces>[0]> = {}) => ({
    words: told,
    taps: [],
    facts: [],
    ...over,
  });

  it('finds the pieces in its words, how it ended where kept, and a confirmed figure', () => {
    expect([...storyPieces(kept())]).toEqual(['situation']);
    expect(storyPieces(kept({ taps: ['Shipped on time'] })).has('ending')).toBe(true);
    const figure = { text: '12%', confirmed: true };
    expect(storyPieces(kept({ facts: [figure] })).has('number')).toBe(true);
    // Only what they confirmed counts, as only that reaches an answer; and only with a figure.
    expect(storyPieces(kept({ facts: [{ ...figure, confirmed: false }] })).has('number')).toBe(
      false,
    );
    const named = { text: 'Rebuilt the rota', confirmed: true };
    expect(storyPieces(kept({ facts: [named] })).has('number')).toBe(false);
    expect(storyPieces(kept({ words: '' })).size).toBe(0);
  });

  it('says how many of four it has, and names what would make it stronger', () => {
    const of = (...pieces: Piece[]) => strengthWords(new Set(pieces));
    expect(of('situation', 'part', 'ending', 'number')).toEqual(['All 4 parts.']);
    expect(of('situation', 'part', 'ending')).toEqual([
      '3 of 4 parts.',
      'A number would make it stronger.',
    ]);
    expect(of('situation', 'number')).toEqual([
      '2 of 4 parts.',
      'Your part and how it ended would make it stronger.',
    ]);
    expect(of('ending')).toEqual([
      '1 of 4 parts.',
      'What was going on, your part and a number would make it stronger.',
    ]);
    expect(of()).toEqual(['0 of 4 parts.', 'Tell it in your words to start.']);
  });
});
