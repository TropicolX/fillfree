import { describe, expect, it } from 'vitest';
import { asksAboutFailure, followUps, piecesIn } from './gaps';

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
