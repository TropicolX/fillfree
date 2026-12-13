import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { type LogLevel, setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import { finding } from './find';
import {
  KeptInterviews,
  OWN_STEPS_MOST,
  OWN_WORDS_MOST,
  REMEMBER_MOST,
  type KeptInterview,
} from './kept-interviews';

/* The interviews kept from the person's calendars, over a database of their own. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const fresh = () => {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return db;
};

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 10, 9);

const interview = (
  calendarId: string,
  uid: string,
  start: number,
): Omit<KeptInterview, 'foundAt'> => ({
  uid,
  calendarId,
  recordId: 'record-1',
  title: `Interview ${uid}`,
  start,
  end: start + HOUR,
  place: '',
  people: [],
});

describe('keeping what a calendar’s read found', () => {
  it('keeps what it found, takes away what it found before and doesn’t now, and keeps the rest', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    const window = [NOW - 30 * 24 * HOUR, NOW + 180 * 24 * HOUR] as const;
    const old = interview('calendar-1', 'old', NOW - 60 * 24 * HOUR);
    const moved = interview('calendar-1', 'moved', NOW + 24 * HOUR);
    const cancelled = interview('calendar-1', 'cancelled', NOW + 48 * HOUR);
    const elsewhere = interview('calendar-2', 'elsewhere', NOW + 24 * HOUR);
    await kept.keep('calendar-1', [old, moved, cancelled], 0, Infinity, NOW - 90 * 24 * HOUR);
    await kept.keep('calendar-2', [elsewhere], ...window, NOW - HOUR);

    const later = { ...moved, start: NOW + 72 * HOUR, end: NOW + 73 * HOUR };
    await kept.keep('calendar-1', [later], ...window, NOW);

    const rows = await db.interviews.orderBy('uid').toArray();
    expect(rows.map(({ calendarId, uid }) => `${calendarId} ${uid}`)).toEqual([
      'calendar-2 elsewhere',
      'calendar-1 moved',
      'calendar-1 old',
    ]);
    // Moved, kept from when it was first found; one older than the read, as it was.
    expect(rows[1]).toMatchObject({ start: later.start, foundAt: NOW - 90 * 24 * HOUR });
    expect(rows[2]).toMatchObject({ start: old.start });
  });

  it('keeps an event once when another calendar has it, as one removed and added again does', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await kept.keep('calendar-1', [interview('calendar-1', 'one', NOW)], 0, Infinity, NOW - HOUR);

    await kept.keep('calendar-2', [interview('calendar-2', 'one', NOW)], 0, Infinity, NOW);

    expect(await db.interviews.toArray()).toEqual([
      expect.objectContaining({ uid: 'one', calendarId: 'calendar-2', foundAt: NOW - HOUR }),
    ]);
  });
});

describe('an application’s interviews', () => {
  it('are those kept for it, leaving out and logging one that can’t be read', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await kept.keep(
      'calendar-1',
      [
        interview('calendar-1', 'one', NOW),
        { ...interview('calendar-1', 'else', NOW), recordId: 'record-2' },
      ],
      0,
      Infinity,
      NOW,
    );
    // Written by a version that kept less, or changed by hand.
    await db.interviews.put({ ...interview('calendar-1', 'broken', NOW), title: 7 } as never);
    const logged: { level: LogLevel; message: string }[] = [];
    const restore = setLogSink((level, message) => logged.push({ level, message }));

    const found = await kept.forRecord('record-1').finally(restore);

    expect(found.map(({ uid }) => uid)).toEqual(['one']);
    expect(logged).toEqual([
      {
        level: 'warn',
        message: 'Interviews: a kept interview couldn’t be read',
      },
    ]);
  });
});

describe('every interview kept', () => {
  it('is each application’s, leaving out and logging one that can’t be read', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await kept.keep(
      'calendar-1',
      [
        interview('calendar-1', 'one', NOW),
        { ...interview('calendar-1', 'else', NOW), recordId: 'record-2' },
      ],
      0,
      Infinity,
      NOW,
    );
    await db.interviews.put({ ...interview('calendar-1', 'broken', NOW), title: 7 } as never);
    const logged: { level: LogLevel; message: string }[] = [];
    const restore = setLogSink((level, message) => logged.push({ level, message }));

    const all = await kept.all().finally(restore);

    expect(all.map(({ uid }) => uid).sort()).toEqual(['else', 'one']);
    expect(logged).toEqual([
      { level: 'warn', message: 'Interviews: a kept interview couldn’t be read' },
    ]);
  });
});

describe('“Not an interview”', () => {
  it('shows it nowhere, keeps it so through later reads, and “Undo” shows it again', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    const one = interview('calendar-1', 'one', NOW);
    const off = (({ recordId: _none, ...rest }) => rest)(interview('calendar-1', 'off', NOW));
    await kept.keep('calendar-1', [one, off], 0, Infinity, NOW - HOUR);

    expect(await kept.dismiss('one')).toBe(true);
    expect(await kept.dismiss('off')).toBe(true);
    expect(await kept.all()).toEqual([]);
    expect(await kept.forRecord('record-1')).toEqual([]);

    // Read again, it stays dismissed, kept from when it was first found, and isn't counted.
    const later = { ...one, start: NOW + HOUR, end: NOW + 2 * HOUR };
    expect(await kept.keep('calendar-1', [later, off], 0, Infinity, NOW)).toBe(0);
    expect(await kept.all()).toEqual([]);
    expect(await db.interviews.get('one')).toMatchObject({
      start: NOW + HOUR,
      foundAt: NOW - HOUR,
      dismissed: true,
    });

    await kept.undismiss('one');
    expect(await kept.forRecord('record-1')).toEqual([
      { ...later, foundAt: NOW - HOUR, counted: true },
    ]);
    expect(await kept.keep('calendar-1', [later, off], 0, Infinity, NOW)).toBe(1);
  });

  it('says so where it’s gone, as a read took it off meanwhile', async () => {
    const kept = new KeptInterviews(fresh());

    expect(await kept.dismiss('gone')).toBe(false);
  });
});

describe('“Which application?”', () => {
  const off = (({ recordId: _none, ...rest }) => rest)(interview('calendar-1', 'off', NOW));

  it('puts it on the one chosen, there through later reads whatever the finder says, and “Undo” takes it off', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await db.records.put({ id: 'record-2' } as never);
    await kept.keep('calendar-1', [off], 0, Infinity, NOW - HOUR);

    expect(await kept.choose('off', 'record-2')).toBe(true);
    expect(await kept.forRecord('record-2')).toEqual([
      { ...off, recordId: 'record-2', chosen: true, foundAt: NOW - HOUR, counted: true },
    ]);
    // Read again: on no application by the finder's words, then on another.
    await kept.keep('calendar-1', [off], 0, Infinity, NOW);
    await kept.keep('calendar-1', [{ ...off, recordId: 'record-1' }], 0, Infinity, NOW);
    expect(await db.interviews.get('off')).toMatchObject({ recordId: 'record-2', chosen: true });

    await kept.unchoose('off');
    const back = await db.interviews.get('off');
    expect(back?.recordId).toBeUndefined();
    expect(back?.chosen).toBeUndefined();
    expect(await kept.forRecord('record-2')).toEqual([]);
  });

  it('moves it from the one it’s on to another, and “Undo” puts it back as it was', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await db.records.bulkPut([{ id: 'record-1' }, { id: 'record-2' }] as never);
    const found = interview('calendar-1', 'found', NOW);
    await kept.keep('calendar-1', [found], 0, Infinity, NOW);
    const was = await db.interviews.get('found');

    expect(await kept.choose('found', 'record-2')).toBe(true);
    expect(await db.interviews.get('found')).toMatchObject({ recordId: 'record-2', chosen: true });

    await kept.unchoose('found', { recordId: 'record-1' });
    expect(await db.interviews.get('found')).toEqual(was);
    // The finder's again: a read that matches it elsewhere moves it.
    await kept.keep('calendar-1', [{ ...found, recordId: 'record-2' }], 0, Infinity, NOW);
    expect((await db.interviews.get('found'))?.recordId).toBe('record-2');
    // Chosen, moved, and moved back: it's the person's choice still.
    await kept.choose('found', 'record-1');
    await kept.choose('found', 'record-2');
    await kept.unchoose('found', { recordId: 'record-1', chosen: true });
    await kept.keep('calendar-1', [{ ...found, recordId: 'record-2' }], 0, Infinity, NOW);
    expect(await db.interviews.get('found')).toMatchObject({ recordId: 'record-1', chosen: true });
  });

  it('leaves it to the finder again once the application chosen is gone', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await db.records.put({ id: 'record-2' } as never);
    await kept.keep('calendar-1', [off], 0, Infinity, NOW - HOUR);
    await kept.choose('off', 'record-2');
    await db.records.delete('record-2');

    await kept.keep('calendar-1', [{ ...off, recordId: 'record-1' }], 0, Infinity, NOW);

    const now = await db.interviews.get('off');
    expect(now?.recordId).toBe('record-1');
    expect(now?.chosen).toBeUndefined();
  });

  it('says so where it’s gone, as a read took it off meanwhile', async () => {
    const kept = new KeptInterviews(fresh());

    expect(await kept.choose('gone', 'record-1')).toBe(false);
  });
});

describe('“Get ready”', () => {
  it('ticks a step and unticks it, kept through later reads of its calendar', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    const found = interview('calendar-1', 'found', NOW);
    await kept.keep('calendar-1', [found], 0, Infinity, NOW);

    expect(await kept.tick('found', 'posting', true)).toBe(true);
    expect(await kept.tick('found', 'stories', true)).toBe(true);
    // Ticked twice, it's there once.
    await kept.tick('found', 'posting', true);
    expect((await db.interviews.get('found'))?.ready).toEqual(['stories', 'posting']);
    await kept.tick('found', 'stories', false);
    expect((await db.interviews.get('found'))?.ready).toEqual(['posting']);

    // Read again, moved an hour later, it keeps what's ticked.
    await kept.keep('calendar-1', [{ ...found, start: found.start + HOUR }], 0, Infinity, NOW);
    expect((await db.interviews.get('found'))?.ready).toEqual(['posting']);
    expect(await kept.forRecord('record-1')).toEqual([
      { ...found, start: found.start + HOUR, foundAt: NOW, ready: ['posting'], counted: true },
    ]);
  });

  it('says so where it’s gone, as a read took it off meanwhile', async () => {
    const kept = new KeptInterviews(fresh());

    expect(await kept.tick('gone', 'posting', true)).toBe(false);
    expect(await kept.addStep('gone', 'Print the portfolio')).toBeUndefined();
  });

  it('adds steps of their own, last, each with an id of its own, kept and ticked through later reads', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    const found = interview('calendar-1', 'found', NOW);
    await kept.keep('calendar-1', [found], 0, Infinity, NOW);

    const first = await kept.addStep('found', '  Print the portfolio ');
    const second = await kept.addStep('found', 'Iron a shirt');
    expect(first).toMatch(/^own-/u);
    expect(second).toMatch(/^own-/u);
    expect(second).not.toBe(first);
    await kept.tick('found', second ?? '', true);
    expect((await db.interviews.get('found'))?.own).toEqual([
      { id: first, words: 'Print the portfolio' },
      { id: second, words: 'Iron a shirt' },
    ]);

    await kept.keep('calendar-1', [{ ...found, start: found.start + HOUR }], 0, Infinity, NOW);
    const after = await db.interviews.get('found');
    expect(after?.own?.map(({ words }) => words)).toEqual(['Print the portfolio', 'Iron a shirt']);
    expect(after?.ready).toEqual([second]);
  });

  it('changes a step of their own’s words, refusing words it can’t keep, and says so where it’s gone', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await kept.keep('calendar-1', [interview('calendar-1', 'found', NOW)], 0, Infinity, NOW);
    const first = (await kept.addStep('found', 'Print the portfolio')) ?? '';
    const second = (await kept.addStep('found', 'Iron a shirt')) ?? '';

    expect(await kept.editStep('found', first, '  Print two portfolios ')).toBe(true);
    expect((await db.interviews.get('found'))?.own).toEqual([
      { id: first, words: 'Print two portfolios' },
      { id: second, words: 'Iron a shirt' },
    ]);
    await expect(kept.editStep('found', first, '  ')).rejects.toThrow();
    expect(await kept.editStep('found', 'own-gone', 'Anything')).toBe(false);
    expect(await kept.editStep('gone', first, 'Anything')).toBe(false);
  });

  it('takes a step of their own off with its tick, and puts it back where it stood, ticked as it was', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await kept.keep('calendar-1', [interview('calendar-1', 'found', NOW)], 0, Infinity, NOW);
    const [a, b, c] = [
      (await kept.addStep('found', 'Print the portfolio')) ?? '',
      (await kept.addStep('found', 'Iron a shirt')) ?? '',
      (await kept.addStep('found', 'Book a taxi')) ?? '',
    ];
    await kept.tick('found', b, true);
    await kept.tick('found', 'posting', true);

    const taken = await kept.deleteStep('found', b);
    expect(taken).toEqual({
      uid: 'found',
      step: { id: b, words: 'Iron a shirt' },
      at: 1,
      ticked: true,
    });
    let row = await db.interviews.get('found');
    expect(row?.own?.map(({ id }) => id)).toEqual([a, c]);
    expect(row?.ready).toEqual(['posting']);
    expect(await kept.deleteStep('found', b)).toBeUndefined();
    expect(await kept.deleteStep('gone', a)).toBeUndefined();
    if (taken === undefined) throw new Error('Nothing was taken.');

    expect(await kept.restoreStep(taken)).toBe(true);
    row = await db.interviews.get('found');
    expect(row?.own?.map(({ id }) => id)).toEqual([a, b, c]);
    expect(row?.ready).toEqual(['posting', b]);
    // Put back twice, it's there once.
    expect(await kept.restoreStep(taken)).toBe(false);
    expect((await db.interviews.get('found'))?.own).toHaveLength(3);

    // Not ticked, it comes back unticked.
    const unticked = await kept.deleteStep('found', a);
    expect(unticked?.ticked).toBe(false);
    if (unticked !== undefined) await kept.restoreStep(unticked);
    row = await db.interviews.get('found');
    expect(row?.own?.map(({ id }) => id)).toEqual([a, b, c]);
    expect(row?.ready).toEqual(['posting', b]);
  });

  it('puts nothing back where the interview is gone or keeps as many as it can', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await kept.keep('calendar-1', [interview('calendar-1', 'found', NOW)], 0, Infinity, NOW);
    const first = (await kept.addStep('found', 'Print the portfolio')) ?? '';
    const taken = await kept.deleteStep('found', first);
    if (taken === undefined) throw new Error('Nothing was taken.');
    for (let at = 0; at < OWN_STEPS_MOST; at += 1)
      await kept.addStep('found', `Step ${String(at)}`);

    expect(await kept.restoreStep(taken)).toBe(false);
    expect(await kept.restoreStep({ ...taken, uid: 'gone' })).toBe(false);
    expect((await db.interviews.get('found'))?.own).toHaveLength(OWN_STEPS_MOST);
  });

  it('keeps 20 of their own, and refuses words that are empty or too long', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await kept.keep('calendar-1', [interview('calendar-1', 'found', NOW)], 0, Infinity, NOW);

    await expect(kept.addStep('found', '   ')).rejects.toThrow();
    await expect(kept.addStep('found', 'x'.repeat(OWN_WORDS_MOST + 1))).rejects.toThrow();
    expect(await kept.addStep('found', 'x'.repeat(OWN_WORDS_MOST))).toMatch(/^own-/u);
    for (let at = 1; at < OWN_STEPS_MOST; at += 1) {
      expect(await kept.addStep('found', `Step ${String(at)}`)).toMatch(/^own-/u);
    }
    expect(await kept.addStep('found', 'One too many')).toBeUndefined();
    expect((await db.interviews.get('found'))?.own).toHaveLength(OWN_STEPS_MOST);
  });
});

describe('“How did it go?”', () => {
  it('keeps how it went, the last said, through later reads and a move to another application', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    const found = interview('calendar-1', 'found', NOW - 2 * HOUR);
    await kept.keep('calendar-1', [found], 0, Infinity, NOW);

    expect(await kept.rate('found', 'unsure')).toBe(true);
    expect(await kept.rate('found', 'well')).toBe(true);
    // Said again as it was, it's still kept.
    expect(await kept.rate('found', 'well')).toBe(true);
    expect((await db.interviews.get('found'))?.went).toBe('well');

    await kept.choose('found', 'record-2');
    expect(await db.interviews.get('found')).toMatchObject({ recordId: 'record-2', went: 'well' });
    // Read again, retitled, it keeps how it went.
    await kept.keep('calendar-1', [{ ...found, title: 'Final interview' }], 0, Infinity, NOW);
    expect(await db.interviews.get('found')).toMatchObject({
      title: 'Final interview',
      went: 'well',
    });
  });

  it('says so where it’s gone, as a read took it off meanwhile', async () => {
    const kept = new KeptInterviews(fresh());

    expect(await kept.rate('gone', 'badly')).toBe(false);
  });

  it('refuses words it doesn’t offer', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await kept.keep('calendar-1', [interview('calendar-1', 'found', NOW)], 0, Infinity, NOW);
    await db.interviews.update('found', { went: 'brilliantly' as never });

    expect(await kept.forRecord('record-1')).toEqual([]);
  });
});

describe('“What to remember”', () => {
  it('keeps what they wrote, the last kept, through later reads and a move to another application', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    const found = interview('calendar-1', 'found', NOW - 2 * HOUR);
    await kept.keep('calendar-1', [found], 0, Infinity, NOW);

    expect(await kept.remember('found', 'Ask about the night rota')).toBe(true);
    expect(await kept.remember('found', 'Ask about the night rota.\nThey plan in Excel.')).toBe(
      true,
    );
    await kept.rate('found', 'well');
    await kept.choose('found', 'record-2');
    await kept.keep('calendar-1', [{ ...found, title: 'Final interview' }], 0, Infinity, NOW);

    expect(await db.interviews.get('found')).toMatchObject({
      title: 'Final interview',
      went: 'well',
      remember: 'Ask about the night rota.\nThey plan in Excel.',
    });
  });

  it('says so where it’s gone, as a read took it off meanwhile', async () => {
    const kept = new KeptInterviews(fresh());

    expect(await kept.remember('gone', 'Ask about the night rota')).toBe(false);
  });

  it('keeps up to 5,000 characters and refuses more', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    await kept.keep('calendar-1', [interview('calendar-1', 'found', NOW)], 0, Infinity, NOW);

    expect(await kept.remember('found', 'x'.repeat(REMEMBER_MOST))).toBe(true);
    await expect(kept.remember('found', 'x'.repeat(REMEMBER_MOST + 1))).rejects.toThrow();
    expect((await db.interviews.get('found'))?.remember).toHaveLength(REMEMBER_MOST);
  });
});

describe('the day’s totals', () => {
  const today = async (db: AppDb) => (await db.totals.toArray())[0]?.counts ?? {};
  const offBoard = (uid: string) =>
    (({ recordId: _none, ...rest }) => rest)(interview('calendar-1', uid, NOW));

  it('count each the first time it’s on an application, found or chosen, not as it’s read again', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    const on = interview('calendar-1', 'on', NOW);
    const read = (...more: Omit<KeptInterview, 'foundAt'>[]) =>
      kept.keep('calendar-1', [on, offBoard('off'), offBoard('later'), ...more], 0, Infinity, NOW);

    await read();
    await read();
    expect(await today(db)).toEqual({ interviews: 1 });

    expect(await kept.choose('off', 'record-2')).toBe(true);
    expect(await kept.choose('off', 'record-3')).toBe(true);
    await kept.unchoose('off');
    expect(await kept.choose('off', 'record-2')).toBe(true);
    expect(await kept.choose('gone', 'record-2')).toBe(false);
    expect(await today(db)).toEqual({ interviews: 2 });

    // "Not an interview" keeps one off the totals, put on an application by the finder or not.
    await kept.dismiss('later');
    await kept.keep(
      'calendar-1',
      [on, offBoard('off'), { ...offBoard('later'), recordId: 'record-1' }],
      0,
      Infinity,
      NOW,
    );
    expect(await today(db)).toEqual({ interviews: 2 });
    await read(interview('calendar-1', 'next', NOW + HOUR));
    expect(await today(db)).toEqual({ interviews: 3 });
  });

  it('count it once however often its match comes and goes, chosen again or found again', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    const on = interview('calendar-1', 'on', NOW);

    await kept.keep('calendar-1', [on], 0, Infinity, NOW);
    await kept.keep('calendar-1', [offBoard('on')], 0, Infinity, NOW);
    await kept.keep('calendar-1', [on], 0, Infinity, NOW);
    expect(await today(db)).toEqual({ interviews: 1 });

    await kept.keep('calendar-1', [offBoard('on')], 0, Infinity, NOW);
    await kept.choose('on', 'record-2');
    await kept.unchoose('on');
    await kept.choose('on', 'record-2');
    expect(await today(db)).toEqual({ interviews: 1 });
  });

  it('take one on an application before it was marked as had, not as new', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    const before = { ...interview('calendar-1', 'before', NOW), foundAt: NOW - HOUR };
    await db.interviews.put(before);

    await kept.keep('calendar-1', [interview('calendar-1', 'before', NOW)], 0, Infinity, NOW);
    expect(await today(db)).toEqual({});
    expect(await db.interviews.get('before')).toEqual({ ...before, counted: true });
  });
});

describe('finding a calendar’s interviews', () => {
  it('matches its events to the applications on the board, leaving the person out of who’s in them', async () => {
    const db = fresh();
    const kept = new KeptInterviews(db);
    const find = finding({
      records: {
        list: () =>
          Promise.resolve([
            {
              id: 'record-1',
              createdAt: 1,
              title: 'Deck Officer',
              company: 'Harbourline',
              stage: 'applied',
              moves: [],
              contacts: [],
            },
          ]),
      },
      profiles: {
        list: () =>
          Promise.resolve([{ contact: { email: ' Ines@Example.com ' } }, { contact: {} }]),
      },
      kept,
      now: () => NOW,
    });
    const people = [
      { email: 'ines@example.com' },
      { email: 'ines.marlow@example.com' },
      { email: 'ato.kwarteng@harbourline.example' },
    ];

    const found = await find(
      'calendar-1',
      {
        name: 'ines.marlow@example.com',
        busyOnly: false,
        events: [
          {
            uid: 'one',
            title: 'Harbourline interview',
            start: NOW + HOUR,
            end: NOW + 2 * HOUR,
            place: '',
            notes: '',
            people,
          },
          {
            uid: 'two',
            title: 'Dentist',
            start: NOW,
            end: NOW + HOUR,
            place: '',
            notes: '',
            people: [],
          },
          {
            uid: 'three',
            title: 'Phone screen',
            start: NOW,
            end: NOW + HOUR,
            place: '',
            notes: '',
            people: [],
          },
        ],
      },
      0,
      Infinity,
    );

    expect(found).toBe(2);
    const rows = await db.interviews.orderBy('uid').toArray();
    expect(rows[0]).toEqual(
      expect.objectContaining({
        uid: 'one',
        calendarId: 'calendar-1',
        recordId: 'record-1',
        people: ['ato.kwarteng@harbourline.example'],
        foundAt: NOW,
      }),
    );
    // One that says it's an interview, on no application.
    expect(rows.map(({ uid, recordId }) => [uid, recordId])).toEqual([
      ['one', 'record-1'],
      ['three', undefined],
    ]);
  });

  it('counts what it kept but those dismissed', async () => {
    const kept = new KeptInterviews(fresh());
    const find = finding({
      records: { list: () => Promise.resolve([]) },
      profiles: { list: () => Promise.resolve([]) },
      kept,
      now: () => NOW,
    });
    const read = {
      name: 'Calendar',
      busyOnly: false,
      events: ['Phone screen', 'Panel interview'].map((title) => ({
        uid: title,
        title,
        start: NOW,
        end: NOW + HOUR,
        place: '',
        notes: '',
        people: [],
      })),
    };
    expect(await find('calendar-1', read, 0, Infinity)).toBe(2);
    await kept.dismiss('Phone screen');

    expect(await find('calendar-1', read, 0, Infinity)).toBe(1);
  });
});
