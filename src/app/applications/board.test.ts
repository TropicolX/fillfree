import { describe, expect, it } from 'vitest';
import { ApplicationRecord } from '../../tracker/record';
import { type Card, cardOf, columnsOf, dayWords, stepNote } from './board';

/* The tracker's board, with made-up applications. */

const record = (over: Partial<ApplicationRecord> = {}) =>
  ApplicationRecord.parse({
    id: 'r1',
    createdAt: 100,
    updatedAt: 100,
    address: 'https://jobs.lever.co/northwind/1/apply',
    title: 'Fleet Planner at Northwind',
    by: 'panel',
    ...over,
  });

const card = (id: string, stage: Card['stage'], came: number): Card => ({
  id,
  stage,
  title: 'Fleet Planner',
  day: { sent: false, at: 1 },
  came,
  due: [],
});

describe('an application’s card', () => {
  it('names the job and its company where the feed has the job', () => {
    const job = { title: 'Fleet Planner', company: ' Northwind Freight ' };
    expect(cardOf(record({ company: 'Northwind' }), job)).toMatchObject({
      title: 'Fleet Planner',
      company: 'Northwind Freight',
    });
  });

  it('names it as its page did without the job, with the company fillfree answered for', () => {
    expect(cardOf(record({ company: 'Northwind' }))).toMatchObject({
      title: 'Fleet Planner at Northwind',
      company: 'Northwind',
    });
    // No title: its site. No company anywhere: none.
    const bare = cardOf(record({ title: '' }), { title: 'Fleet Planner', company: '' });
    expect(cardOf(record({ title: '' })).title).toBe('jobs.lever.co');
    expect(bare).not.toHaveProperty('company');
  });

  it('says the day it was sent, else the day it was saved', () => {
    const now = new Date(2026, 11, 12).getTime();
    const sent = cardOf(record({ stage: 'screening', sentAt: new Date(2026, 11, 3).getTime() }));
    expect(dayWords(sent, now, 'en-GB')).toBe('Applied 3\u00a0Dec');
    const saved = cardOf(record({ createdAt: new Date(2025, 11, 1).getTime() }));
    expect(dayWords(saved, now, 'en-GB')).toBe('Saved 1\u00a0Dec\u00a02025');
  });

  it('never names a stage it has left or not reached', () => {
    const now = new Date(2026, 11, 16).getTime();
    const on = (day: number) => new Date(2026, 11, day).getTime();
    const says = (over: Partial<ApplicationRecord>) =>
      dayWords(cardOf(record({ createdAt: on(1), ...over })), now, 'en-GB');

    // Added past Saved with no day they applied: the day it came in, never "Saved".
    expect(says({ stage: 'applied' })).toBe('Added 1\u00a0Dec');
    // Withdrawn before it was sent, as a move there keeps no day: the same.
    const withdrawn = [{ to: 'withdrawn' as const, at: on(9) }];
    expect(says({ stage: 'withdrawn', moves: withdrawn })).toBe('Added 1\u00a0Dec');
    // Sent by fillfree, then moved back to Saved: the day it came back, never "Applied".
    const back = [{ to: 'saved' as const, at: on(12) }];
    const sent = { sentAt: on(3), sentBy: 'agent' as const };
    expect(says({ stage: 'saved', ...sent, moves: back })).toBe('Saved 12\u00a0Dec');
    // Imported at Saved: imported, as before.
    expect(says({ imported: { stage: 'saved' } })).toBe('Imported 1\u00a0Dec');
  });

  it('says the day one imported with no day it was sent was imported, never that it was saved', () => {
    const now = new Date(2026, 11, 13).getTime();
    const imported = {
      stage: 'interviewing' as const,
      imported: { stage: 'interviewing' as const },
    };
    expect(dayWords(cardOf(record({ ...imported, createdAt: now })), now, 'en-GB')).toBe(
      'Imported 13\u00a0Dec',
    );
    const sent = cardOf(record({ ...imported, sentAt: new Date(2026, 10, 30).getTime() }));
    expect(dayWords(sent, now, 'en-GB')).toBe('Applied 30\u00a0Nov');
  });

  it('says the day of the soonest interview on it not over yet, until it’s over', () => {
    const now = new Date(2026, 11, 13, 14).getTime();
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();
    const sent = record({ stage: 'interviewing', sentAt: new Date(2026, 11, 3).getTime() });
    const card = cardOf(sent, undefined, [
      { start: at(11, 10), end: at(11, 11) },
      { start: at(22, 9), end: at(22, 10) },
      { start: at(18, 15), end: at(18, 16) },
    ]);

    expect(dayWords(card, now, 'en-GB')).toBe('Interview 18\u00a0Dec');
    // Under way, it's still the one named; over, the next is.
    expect(dayWords(card, at(18, 15) + 1, 'en-GB')).toBe('Interview 18\u00a0Dec');
    expect(dayWords(card, at(18, 16), 'en-GB')).toBe('Interview 22\u00a0Dec');
    // All over, or none: the day it was sent.
    expect(dayWords(card, at(22, 10), 'en-GB')).toBe('Applied 3\u00a0Dec');
    expect(dayWords(cardOf(sent, undefined, []), now, 'en-GB')).toBe('Applied 3\u00a0Dec');
    // Next month's, in December: no year, as it can only be next month's. Half a year off or
    // more, with its year.
    const january = cardOf(sent, undefined, [
      { start: new Date(2027, 0, 5, 9).getTime(), end: Infinity },
    ]);
    expect(dayWords(january, now, 'en-GB')).toBe('Interview 5\u00a0Jan');
    const july = cardOf(sent, undefined, [
      { start: new Date(2027, 6, 14, 9).getTime(), end: Infinity },
    ]);
    expect(dayWords(july, now, 'en-GB')).toBe('Interview 14\u00a0Jul\u00a02027');
  });

  it('came to its stage with its last move there, else as it was sent, else as it was kept', () => {
    const moved = record({ stage: 'offer', sentAt: 200, moves: [{ to: 'offer', at: 300 }] });
    expect(cardOf(moved).came).toBe(300);
    // Moved, then set by fillfree to another stage: the day it was sent.
    expect(cardOf({ ...moved, stage: 'applied' }).came).toBe(200);
    expect(cardOf(record({ stage: 'applied', sentAt: 200 })).came).toBe(200);
    expect(cardOf(record({ sentAt: 200 })).came).toBe(100);
    expect(cardOf(record({ stage: 'withdrawn' })).came).toBe(100);
  });
});

describe('what a card says of its steps', () => {
  // Wednesday 16 December 2026, mid-morning.
  const NOW = new Date(2026, 11, 16, 10).getTime();
  const due = (day: string, id = day) => ({
    id,
    words: 'Call the crewing office',
    due: day,
    at: 1,
  });

  it('says a step due today, and one overdue before that', () => {
    expect(stepNote({ due: [due('2026-12-16')] }, NOW)).toBe('Step due today');
    expect(stepNote({ due: [due('2026-12-14')] }, NOW)).toBe('Step overdue');
    // Overdue says more than due today, so it's the one said where there are both.
    expect(stepNote({ due: [due('2026-12-16'), due('2026-12-14')] }, NOW)).toBe('Step overdue');
  });

  it('says nothing of a step due later, or with none', () => {
    expect(stepNote({ due: [due('2026-12-17')] }, NOW)).toBeUndefined();
    expect(stepNote({ due: [] }, NOW)).toBeUndefined();
  });
});

describe('the board’s columns', () => {
  it('are SPEC’s seven in its order, each with the last to come first', () => {
    const columns = columnsOf([
      card('a', 'applied', 10),
      card('b', 'screening', 5),
      card('c', 'applied', 30),
      card('d', 'applied', 20),
    ]);
    expect(columns.map(({ stage }) => stage)).toEqual([
      'saved',
      'applied',
      'screening',
      'interviewing',
      'offer',
      'rejected',
      'withdrawn',
    ]);
    expect(columns[1]?.cards.map(({ id }) => id)).toEqual(['c', 'd', 'a']);
    expect(columns[2]?.cards.map(({ id }) => id)).toEqual(['b']);
    expect(columns[0]?.cards).toEqual([]);
  });
});
