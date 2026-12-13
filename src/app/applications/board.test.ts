import { describe, expect, it } from 'vitest';
import { ApplicationRecord } from '../../tracker/record';
import { type Card, cardOf, columnsOf, dayWords } from './board';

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
    expect(dayWords(sent, now, 'en-GB')).toBe('Applied 3 Dec');
    const saved = cardOf(record({ createdAt: new Date(2025, 11, 1).getTime() }));
    expect(dayWords(saved, now, 'en-GB')).toBe('Saved 1 Dec 2025');
  });

  it('says the day one imported with no day it was sent was imported, never that it was saved', () => {
    const now = new Date(2026, 11, 13).getTime();
    const imported = {
      stage: 'interviewing' as const,
      imported: { stage: 'interviewing' as const },
    };
    expect(dayWords(cardOf(record({ ...imported, createdAt: now })), now, 'en-GB')).toBe(
      'Imported 13 Dec',
    );
    const sent = cardOf(record({ ...imported, sentAt: new Date(2026, 10, 30).getTime() }));
    expect(dayWords(sent, now, 'en-GB')).toBe('Applied 30 Nov');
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
