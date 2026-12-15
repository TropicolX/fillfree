import { describe, expect, it } from 'vitest';
import { historyOf, sentWords } from './application-parts';

/* The words of an application's page under its head, over made-up applications. */

const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;
const at = (daysAgo: number) => NOW - daysAgo * DAY;

describe('who sent it, and when', () => {
  it('says fillfree sent it where its agent did, or where nothing says who', () => {
    expect(sentWords({ sentAt: at(9), sentBy: 'agent' }, NOW, 'en-GB')).toBe(
      'fillfree sent it on 3\u00a0Dec.',
    );
    expect(sentWords({ sentAt: at(9) }, NOW, 'en-GB')).toBe('fillfree sent it on 3\u00a0Dec.');
  });

  it('says they sent it where they did, and nothing for one not sent', () => {
    expect(sentWords({ sentAt: at(9), sentBy: 'person' }, NOW, 'en-GB')).toBe(
      'You sent it on 3\u00a0Dec.',
    );
    expect(sentWords({}, NOW, 'en-GB')).toBeUndefined();
  });
});

describe('what happened to it', () => {
  it('has each interview they said how it went, on its day, in its place among the rest', () => {
    const record = {
      createdAt: at(12),
      sentAt: at(10),
      sentBy: 'person' as const,
      moves: [{ to: 'interviewing' as const, at: at(4) }],
    };

    expect(
      historyOf(record, [
        { start: at(5), went: 'well' },
        { start: at(2), went: 'unsure' },
        { start: at(1) },
        { start: at(3), went: 'badly' },
      ]),
    ).toEqual([
      { words: 'Interview: not sure', at: at(2) },
      { words: 'Interview: went badly', at: at(3) },
      { words: 'Moved to Interviewing', at: at(4) },
      { words: 'Interview: went well', at: at(5) },
      { words: 'Applied', at: at(10) },
      { words: 'Saved', at: at(12) },
    ]);
  });

  it('is each move, its sending by fillfree and its saving, the latest first', () => {
    expect(
      historyOf({
        createdAt: at(12),
        sentAt: at(9),
        sentBy: 'agent',
        moves: [
          { to: 'screening', at: at(5) },
          { to: 'interviewing', at: at(2) },
        ],
      }),
    ).toEqual([
      { words: 'Moved to Interviewing', at: at(2) },
      { words: 'Moved to Screening', at: at(5) },
      { words: 'Sent by fillfree', at: at(9) },
      { words: 'Saved', at: at(12) },
    ]);
  });

  it('says Applied where they sent it, under the move that said so at the same moment', () => {
    expect(
      historyOf({
        createdAt: at(12),
        sentAt: at(4),
        sentBy: 'person',
        moves: [{ to: 'screening', at: at(4) }],
      }),
    ).toEqual([
      { words: 'Moved to Screening', at: at(4) },
      { words: 'Applied', at: at(4) },
      { words: 'Saved', at: at(12) },
    ]);
  });

  it('doesn’t say Applied twice where the move to Applied marked it sent', () => {
    expect(
      historyOf({
        createdAt: at(12),
        sentAt: at(4),
        sentBy: 'person',
        moves: [{ to: 'applied', at: at(4) }],
      }).map(({ words }) => words),
    ).toEqual(['Moved to Applied', 'Saved']);
  });

  it('doesn’t say Saved for one kept as it was sent, as one sent by hand is', () => {
    expect(historyOf({ createdAt: at(4), sentAt: at(4), sentBy: 'person', moves: [] })).toEqual([
      { words: 'Applied', at: at(4) },
    ]);
  });

  it('says one added by hand was added, at its stage, and its sending where it was another day', () => {
    expect(
      historyOf({
        createdAt: at(2),
        sentAt: at(9),
        sentBy: 'person',
        byHand: { stage: 'screening' },
        moves: [{ to: 'interviewing', at: at(1) }],
      }),
    ).toEqual([
      { words: 'Moved to Interviewing', at: at(1) },
      { words: 'Added to Screening', at: at(2) },
      { words: 'Applied', at: at(9) },
    ]);
    // Sent the day it was added, a moment before: added says it.
    expect(
      historyOf({
        createdAt: at(0),
        sentAt: at(0) - 5,
        sentBy: 'person',
        byHand: { stage: 'applied' },
        moves: [],
      }),
    ).toEqual([{ words: 'Added to Applied', at: at(0) }]);
    expect(historyOf({ createdAt: at(3), byHand: { stage: 'saved' }, moves: [] })).toEqual([
      { words: 'Added to Saved', at: at(3) },
    ]);
  });

  it('says one imported was imported, at its stage, and its sending where it was another day', () => {
    expect(
      historyOf({
        createdAt: at(2),
        sentAt: at(9),
        sentBy: 'person',
        imported: { stage: 'interviewing' },
        moves: [],
      }),
    ).toEqual([
      { words: 'Imported, at Interviewing', at: at(2) },
      { words: 'Applied', at: at(9) },
    ]);
    // Sent the day it was imported, a moment before: the import says it.
    expect(
      historyOf({
        createdAt: at(2),
        sentAt: at(2) - 5,
        sentBy: 'person',
        imported: { stage: 'applied' },
        moves: [],
      }),
    ).toEqual([{ words: 'Imported, at Applied', at: at(2) }]);
  });

  it('says a sending after one was added by hand, the same day or later', () => {
    const later = at(2) + 60 * 60 * 1000;
    expect(
      historyOf({
        createdAt: at(2),
        sentAt: later,
        sentBy: 'agent',
        byHand: { stage: 'saved' },
        moves: [],
      }),
    ).toEqual([
      { words: 'Sent by fillfree', at: later },
      { words: 'Added to Saved', at: at(2) },
    ]);
    expect(
      historyOf({
        createdAt: at(2),
        sentAt: later,
        sentBy: 'person',
        byHand: { stage: 'saved' },
        moves: [],
      }),
    ).toEqual([
      { words: 'Applied', at: later },
      { words: 'Added to Saved', at: at(2) },
    ]);
  });

  it('shows what it knows for a record kept before moves were', () => {
    expect(historyOf({ createdAt: at(12), sentAt: at(9), moves: [] })).toEqual([
      { words: 'Sent by fillfree', at: at(9) },
      { words: 'Saved', at: at(12) },
    ]);
    expect(historyOf({ createdAt: at(12), moves: [] })).toEqual([{ words: 'Saved', at: at(12) }]);
  });
});
