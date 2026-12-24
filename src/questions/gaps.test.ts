import { describe, expect, it } from 'vitest';
import {
  asksAboutFailure,
  followUps,
  piecesIn,
  piecesTold,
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

  it('finds none as it’s told till there are words enough to tell something', () => {
    expect([...piecesTold('')]).toEqual([]);
    expect([...piecesTold('I ran 2')]).toEqual([]);
    expect([...piecesTold('I ran 2 crossings')].sort()).toEqual(['number', 'part', 'situation']);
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

  it('takes what they did for an ending only where it says what came of it', () => {
    for (const told of [
      'Two leads wanted different dates, so I put both plans side by side, and we went later.',
      'Handoffs kept slipping, so I set up a weekly review with the engineers. We hit every date.',
      'The rota left the harbour short, so I swapped the shifts — nobody sailed two nights running.',
      'The rota was short, so we swapped the shifts - and nobody sailed two nights running.',
      'The rota left us short, so I swapped shifts and we kept every crossing.',
      'I swapped the ferry rota round so nobody sailed two nights running.',
      'I swapped the ferry rota round so that the crossings ran every night.',
      'The rota left us short, so I swapped the shifts. The crossings never slipped again.',
      'The skipper was ill, so I took the crossing. I’d never done it before, but we made it.',
      'Our lead left, so I took over. I asked each crew for a week of theirs. We hit every date.',
      'We were 2.5 hours behind, so I cut two stops.\nThe crossings never slipped again.',
    ]) {
      expect(piecesIn(told).has('ending'), told).toBe(true);
    }
    for (const told of [
      'Two leads wanted different launch dates, so I put both plans side by side.',
      'The skipper was ill, so I took the crossing.',
      'Four of the crew were off sick, so I covered for Tunde and ran the handover.',
      // A list's comma, a decimal point, and more of their part say nothing of how it ended.
      'Four of the crew were off sick, so I covered for Tunde, Ali and Sam.',
      'The queue was long, so I cut the wait by 2.5 hours.',
      'The skipper was ill, so I took the crossing. I’d never done it before.',
      'The skipper was ill, so I took the crossing, it was my first time.',
      'The skipper was ill, so I took the crossing. The weather was rough.',
      'The skipper was ill, so I asked Tunde to help, and he did. We talked it through first.',
      // Someone else's doing, and how things stood, are the situation.
      'The leads disagreed, so they asked me to choose.',
      'We were two short, so they asked me to choose.',
      'I was new to the team, so it was hard to speak up.',
      'We were two short, so nobody had a break.',
      'I was new, so the others ran the meeting.',
      'I was the new one, so the team kept me on nights.',
      'I was junior, so nobody listened.',
      'We were two short, so nobody sailed that week.',
      'I felt new, so nobody listened.',
      'We felt rushed, so nobody slept.',
      // More of the story, over a few sentences, isn't its end, whatever verb it has.
      'The skipper was ill, so I took the crossing. We got to the harbour at six.',
      'The skipper was ill, so I took the crossing. The weather got worse.',
      'Our lead left, so I took over. The team ran standups daily.',
      'Our lead left, so I took over the standups. I asked the crew what they needed, and they went quiet.',
      'Our lead left, so I took over. We kept the old rota for a week. Then I asked each crew for theirs.',
      'I take on too much and rush, so I plan my week before I say yes…',
    ]) {
      expect(piecesIn(told).has('ending'), told).toBe(false);
    }
  });

  it('knows that it worked from that they worked with someone', () => {
    for (const told of ['I moved the buoys. It worked.', 'It all held.', 'It worked out.']) {
      expect(piecesIn(told).has('ending'), told).toBe(true);
    }
    for (const told of [
      'I worked with Tunde on the rota.',
      'I’ve worked with radar for years.',
      'I worked out a new rota with Tunde.',
      'We worked well together.',
    ]) {
      expect(piecesIn(told).has('ending'), told).toBe(false);
    }
  });

  it('knows a figure in any words, and “one” only where it counts something', () => {
    expect(piecesIn('We carried fifteen passengers across.').has('number')).toBe(true);
    expect(piecesIn('We carried the passengers across.').has('number')).toBe(false);
    expect(piecesIn('One of my crew saw it differently.').has('number')).toBe(false);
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
