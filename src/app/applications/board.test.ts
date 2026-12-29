import { describe, expect, it } from 'vitest';
import { ApplicationRecord } from '../../tracker/record';
import {
  type Card,
  cardOf,
  columnsOf,
  interviewWords,
  isQuiet,
  offersInterviewing,
  quietSince,
  sentByJob,
  sinceWords,
  stepNote,
} from './board';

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
  it('keeps the feed’s job it was kept from, where there’s one', () => {
    expect(cardOf(record({ jobId: 'j1' }))).toMatchObject({ jobId: 'j1' });
    expect(cardOf(record())).not.toHaveProperty('jobId');
  });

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

  it('says who the employer is on each board the job’s listed on, and by where it’s applied to', () => {
    const job = {
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      listed: ['ashby|northwind-freight/7', 'startup-jobs|12'],
    };
    const on = (over: Partial<ApplicationRecord>, of?: typeof job) =>
      cardOf(record(over), of).employers;
    expect(on({}, job)).toEqual(['ashby:northwind-freight', 'lever:northwind']);
    expect(on({ address: 'https://jobs.northwind.example/roles/4' })).toEqual([
      'careers:jobs.northwind.example',
    ]);
    // Ashby's is the same whatever its capitals, and Lever's isn't.
    expect(on({ address: 'https://jobs.ashbyhq.com/Harbour/12' })).toEqual(['ashby:harbour']);
    expect(on({ address: 'https://jobs.lever.co/Harbour/12' })).toEqual(['lever:Harbour']);
    // A Workable job's short address doesn't say whose it is.
    expect(on({ address: 'https://apply.workable.com/j/AB12' })).toEqual([]);
    const { address, ...added } = record();
    expect(address).toBeDefined();
    expect(cardOf(added).employers).toEqual([]);
  });

  it('says the day it came to the column it’s in, by one rule in every column', () => {
    const now = new Date(2026, 11, 16).getTime();
    const on = (day: number) => new Date(2026, 11, day).getTime();
    const says = (over: Partial<ApplicationRecord>) =>
      sinceWords(cardOf(record({ createdAt: on(1), ...over })), now, 'en-GB');

    // Kept at Saved: the day it was kept.
    expect(says({})).toBe('Since 1\u00a0Dec');
    // Sent: the day it was sent, as the day it came past Saved.
    expect(says({ stage: 'applied', sentAt: on(3) })).toBe('Since 3\u00a0Dec');
    // Moved on since: the day of the move, never the day it was sent.
    const on9 = [{ to: 'interviewing' as const, at: on(9) }];
    expect(says({ stage: 'interviewing', sentAt: on(3), moves: on9 })).toBe('Since 9\u00a0Dec');
    // Sent by fillfree, then moved back to Saved: the day it came back.
    const back = [{ to: 'saved' as const, at: on(12) }];
    const sent = { sentAt: on(3), sentBy: 'agent' as const };
    expect(says({ stage: 'saved', ...sent, moves: back })).toBe('Since 12\u00a0Dec');
    // Moved on and put back the same day: a slip, so the day it had stays.
    const slip = [
      ...on9,
      { to: 'offer' as const, at: on(12) },
      { to: 'interviewing' as const, at: on(12) + 60_000 },
    ];
    expect(says({ stage: 'interviewing', sentAt: on(3), moves: slip })).toBe('Since 9\u00a0Dec');
    const never = [
      { to: 'screening' as const, at: on(12) },
      { to: 'applied' as const, at: on(12) + 60_000 },
    ];
    expect(says({ stage: 'applied', sentAt: on(3), moves: never })).toBe('Since 3\u00a0Dec');
    // Added past Saved with no day they applied, or imported with none: the day it came in.
    expect(says({ stage: 'applied' })).toBe('Since 1\u00a0Dec');
    const imported = {
      stage: 'interviewing' as const,
      imported: { stage: 'interviewing' as const },
    };
    expect(says(imported)).toBe('Since 1\u00a0Dec');
    // Another year's: with its year.
    expect(says({ createdAt: new Date(2025, 11, 1).getTime() })).toBe('Since 1\u00a0Dec\u00a02025');
  });

  it('names the soonest interview on it not over yet, until it’s over', () => {
    const now = new Date(2026, 11, 13, 14).getTime();
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();
    const sent = record({ stage: 'applied', sentAt: new Date(2026, 11, 3).getTime() });
    const card = cardOf(sent, undefined, [
      { start: at(11, 10), end: at(11, 11) },
      { start: at(22, 9), end: at(22, 10) },
      { start: at(18, 15), end: at(18, 16) },
    ]);

    expect(interviewWords(card, now, 'en-GB')).toBe('Interview on 18\u00a0Dec');
    // Under way, it's still the one named; over, the next is.
    expect(interviewWords(card, at(18, 15) + 1, 'en-GB')).toBe('Interview on 18\u00a0Dec');
    expect(interviewWords(card, at(18, 16), 'en-GB')).toBe('Interview on 22\u00a0Dec');
    // All over, or none: nothing, and the day under it is the day it came to its column still.
    expect(interviewWords(card, at(22, 10), 'en-GB')).toBeUndefined();
    expect(interviewWords(cardOf(sent, undefined, []), now, 'en-GB')).toBeUndefined();
    expect(sinceWords(card, now, 'en-GB')).toBe('Since 3\u00a0Dec');
    // Next month's, in December: no year, as it can only be next month's. Half a year off or
    // more, with its year.
    const january = cardOf(sent, undefined, [
      { start: new Date(2027, 0, 5, 9).getTime(), end: Infinity },
    ]);
    expect(interviewWords(january, now, 'en-GB')).toBe('Interview on 5\u00a0Jan');
    const july = cardOf(sent, undefined, [
      { start: new Date(2027, 6, 14, 9).getTime(), end: Infinity },
    ]);
    expect(interviewWords(july, now, 'en-GB')).toBe('Interview on 14\u00a0Jul\u00a02027');
  });

  it('offers “Move to Interviewing” short of Interviewing with an interview coming', () => {
    const now = 1_000;
    const coming = [{ start: 2_000, end: 3_000 }];
    const offers = (stage: Card['stage'], interviews?: Card['interviews']) =>
      offersInterviewing({ stage, ...(interviews && { interviews }) }, now);

    expect(
      (['saved', 'applied', 'screening'] as const).map((stage) => offers(stage, coming)),
    ).toEqual([true, true, true]);
    // There already, or past it: no.
    expect(
      (['interviewing', 'offer', 'rejected', 'withdrawn'] as const).map((stage) =>
        offers(stage, coming),
      ),
    ).toEqual([false, false, false, false]);
    // None coming: none at all, or only one that's over.
    expect(offers('applied')).toBe(false);
    expect(offers('applied', [{ start: 100, end: 500 }])).toBe(false);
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

describe('an application gone quiet', () => {
  it('says when there was last word of it: the day it came there, or its last interview’s end if later', () => {
    const since = (interviews: Card['interviews'] = []) =>
      quietSince({ stage: 'interviewing', came: at(3), interviews }, now);
    const interview = (day: number) => ({ start: at(day, 10), end: at(day, 11) });
    expect(since()).toBe(at(3));
    expect(since([interview(8), interview(5)])).toBe(at(8, 11));
    expect(since([interview(2)])).toBe(at(3));
    expect(since([interview(20)])).toBeUndefined();
  });

  const now = new Date(2026, 11, 25, 9).getTime();
  const at = (day: number, hour = 15) => new Date(2026, 11, day, hour).getTime();
  const quiet = (stage: Card['stage'], came: number, interviews?: Card['interviews']) =>
    isQuiet({ stage, came, ...(interviews && { interviews }) }, now);

  it('has been two weeks or more, by the day, where the next word is theirs', () => {
    // Late on the 11th is under 14 whole days by the clock, and two weeks by the day.
    expect(quiet('applied', at(11, 23))).toBe(true);
    expect(quiet('applied', at(12, 0))).toBe(false);
    expect(quiet('screening', at(1))).toBe(true);
    expect(quiet('interviewing', at(1))).toBe(true);
  });

  it('is never one that waits on the person, nor one that’s ended', () => {
    expect(
      (['saved', 'offer', 'rejected', 'withdrawn'] as const).map((stage) => quiet(stage, at(1))),
    ).toEqual([false, false, false, false]);
  });

  it('isn’t one with an interview coming, or over for less than two weeks', () => {
    const interview = (day: number) => ({ start: at(day, 10), end: at(day, 11) });
    expect(quiet('applied', at(1), [interview(30)])).toBe(false);
    expect(quiet('interviewing', at(1), [interview(5), interview(18)])).toBe(false);
    expect(quiet('interviewing', at(1), [interview(5), interview(11)])).toBe(true);
    expect(quiet('interviewing', at(20), [interview(5)])).toBe(false);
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

describe('a feed job’s application that has gone', () => {
  const of = (id: string, stage: Card['stage'], came: number, jobId?: string): Card => ({
    ...card(id, stage, came),
    ...(jobId === undefined ? {} : { jobId }),
  });

  it('is each job’s application past Saved, the one that came to its stage last', () => {
    const sent = sentByJob([
      of('a', 'applied', 1, 'j1'),
      of('b', 'interviewing', 5, 'j1'),
      of('c', 'rejected', 3, 'j1'),
      of('d', 'withdrawn', 2, 'j2'),
    ]);
    expect([...sent].map(([job, { id }]) => [job, id])).toEqual([
      ['j1', 'b'],
      ['j2', 'd'],
    ]);
  });

  it('leaves out a job only saved, and an application with no job', () => {
    expect(sentByJob([of('a', 'saved', 9, 'j1'), of('b', 'applied', 1)]).size).toBe(0);
    // Kept a second time, only saved, the one sent still stands for the job.
    expect(sentByJob([of('a', 'saved', 9, 'j1'), of('b', 'applied', 1, 'j1')]).get('j1')?.id).toBe(
      'b',
    );
  });
});
