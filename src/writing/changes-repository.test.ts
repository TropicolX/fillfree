import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { BankEntry } from '../bank/entry';
import { AppDb } from '../storage/db';
import { ChangesRepository } from './changes-repository';
import {
  examplesFor,
  fromOpenEntries,
  isChanged,
  LETTER_KIND,
  onSameKind,
  type DraftChange,
  type NewDraftChange,
} from './draft-change';

/* The drafts they changed (DESIGN 6, "Their changes teach it"), as fillfree keeps them. */

let db: AppDb;
let clock: number;
let changes: ChangesRepository;

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  clock = 1_764_000_000_000;
  changes = new ChangesRepository(db, { now: () => (clock += 1000) });
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

/** Jo Ferris's change to a draft on taking the lead, under her deckhand profile. */
const led: NewDraftChange = {
  profileId: 'deckhand',
  entryId: 'story-fog',
  question: 'Tell us about a time you took the lead.',
  kind: 'a-time-when',
  theme: 'lead',
  drafted: 'I led the crossing through thick fog, steering by radar alone.',
  filled: 'I took us across in thick fog, on the radar alone.',
};
const change = (more: Partial<NewDraftChange>): NewDraftChange => ({ ...led, ...more });

describe('the drafts they changed', () => {
  it('keeps the question, its kind, the draft and what they filled in, with where it came from', async () => {
    const kept = await changes.create(led);

    expect(await changes.list()).toEqual([kept]);
    expect(kept).toMatchObject(led);
    expect(kept.createdAt).toBe(clock);
  });

  it('keeps nothing without both the draft and what they filled in', async () => {
    await expect(changes.create(change({ filled: '  ' }))).rejects.toThrow(ZodError);
    await expect(changes.create(change({ drafted: '' }))).rejects.toThrow(ZodError);
    expect(await changes.list()).toEqual([]);
  });

  it('finds those on the same kind of question, newest first: the same theme where it has one, else the same kind', async () => {
    const first = await changes.create(led);
    const mistake = await changes.create(change({ theme: 'mistake', entryId: 'story-rope' }));
    const second = await changes.create(change({ entryId: 'story-night' }));
    const why = await changes.create(
      change({ kind: 'why', theme: null, question: 'Why this job?', entryId: 'why-1' }),
    );

    expect(await changes.like({ kind: 'a-time-when', theme: 'lead' }, 'deckhand')).toEqual([
      second,
      first,
    ]);
    expect(await changes.like({ kind: 'why', theme: null }, 'deckhand')).toEqual([why]);
    // A time with no theme its words say is the same kind as every time.
    expect(await changes.like({ kind: 'a-time-when', theme: null }, 'deckhand')).toEqual([
      second,
      mistake,
      first,
    ]);
  });

  it('keeps each profile’s apart: none made under another is found', async () => {
    const mine = await changes.create(led);
    await changes.create(change({ profileId: 'skipper' }));
    await changes.create(change({ profileId: null }));

    expect(await changes.under('deckhand')).toEqual([mine]);
    expect(await changes.like({ kind: 'a-time-when', theme: 'lead' }, 'deckhand')).toEqual([mine]);
  });

  it('forgets them all, giving back what it forgot, and puts them back as they were', async () => {
    const one = await changes.create(led);
    const two = await changes.create(change({ profileId: 'skipper' }));

    const forgotten = await changes.forget();
    expect(forgotten).toEqual([two, one]);
    expect(await changes.list()).toEqual([]);

    await changes.putBack(forgotten);
    expect(await changes.list()).toEqual([two, one]);
  });
});

describe('a change', () => {
  it('is more than spaces and line breaks', () => {
    expect(isChanged('I took us across.', 'I took us across.')).toBe(false);
    expect(isChanged('I took us\nacross.', ' I took  us across. ')).toBe(false);
    expect(isChanged('I took us across.', 'I took us across!')).toBe(true);
    expect(isChanged('I took us across.', 'I took them across.')).toBe(true);
  });
});

describe('the examples a request carries', () => {
  let at = 0;
  /** A change kept after the one before it, made on taking the lead unless it says otherwise. */
  const kept = (filled: string, more: Partial<DraftChange> = {}): DraftChange => {
    at += 1;
    return { ...led, id: `c${String(at)}`, createdAt: at, updatedAt: at, filled, ...more };
  };
  const LEAD = 'Tell us about a time you took the lead.';

  it('are the latest two on the same theme, newest first as kept, before and after alone', () => {
    const oldest = kept('I took us across in fog.');
    const mistake = kept('I left a rope unchecked.', { theme: 'mistake' });
    const older = kept('I took the night crossing.');
    const newest = kept('I got the crew behind the plan.');
    const pair = ({ drafted, filled }: DraftChange) => ({ drafted, filled });

    expect(examplesFor([newest, older, mistake, oldest], LEAD)).toEqual([
      pair(newest),
      pair(older),
    ]);
    // A time with no theme its words say is the same kind as every time.
    expect(examplesFor([newest, older, mistake], 'Tell us about a time it went well.')).toEqual([
      pair(newest),
      pair(older),
    ]);
    expect(examplesFor([mistake, oldest], 'Tell us about a time you made a mistake.')).toEqual([
      pair(mistake),
    ]);
  });

  it('are those of the kind their AI sorted a question as, where its words say none', () => {
    const changes = [kept('I took us across in fog.')];
    expect(examplesFor(changes, 'In 50 words, what would you bring?', 'a-time-when')).toEqual([
      { drafted: changes[0]?.drafted, filled: 'I took us across in fog.' },
    ]);
  });

  it('are none for a question of another kind, or of no kind its words say', () => {
    const changes = [kept('I took us across in fog.')];
    expect(examplesFor(changes, 'Why do you want to work here?')).toEqual([]);
    expect(examplesFor(changes, 'In 50 words, what would you bring?')).toEqual([]);
  });
});

describe('the changes that count', () => {
  /** A made-up story in the bank, private where it says. */
  const story = (id: string, hidden = false) =>
    BankEntry.parse({
      id,
      createdAt: 1,
      updatedAt: 1,
      shelf: 'stories',
      profileId: null,
      label: 'Crossed in fog',
      where: { kind: 'job', name: 'Harbour Ferries' },
      words: 'I took the ferry across in thick fog, on the radar alone.',
      questionKinds: ['a-time-when', 'lead'],
      private: hidden,
    });

  it('are only those from an entry still in the bank and not private', () => {
    const open: DraftChange = { ...led, id: 'c1', createdAt: 1, updatedAt: 1 };
    const hidden: DraftChange = { ...open, id: 'c2', entryId: 'story-hidden' };
    const deleted: DraftChange = { ...open, id: 'c3', entryId: 'story-gone' };

    expect(
      fromOpenEntries([open, hidden, deleted], [story('story-fog'), story('story-hidden', true)]),
    ).toEqual([open]);
    // Back with Undo, the deleted story's change counts again.
    expect(fromOpenEntries([deleted], [story('story-gone')])).toEqual([deleted]);
  });

  it('are a letter’s only while every story it told is open', () => {
    const letter: DraftChange = { ...LETTER, id: 'l1', createdAt: 1, updatedAt: 1 };
    const told = { ...letter, id: 'l2', told: ['story-fog', 'story-hidden'] };
    const bank = [story('story-fog'), story('story-hidden', true)];
    expect(fromOpenEntries([letter, told], bank)).toEqual([letter]);
    expect(fromOpenEntries([told], [story('story-fog'), story('story-hidden')])).toEqual([told]);
  });
});

/** Jo Ferris's change to a cover letter fillfree wrote, which told no story. */
const LETTER: NewDraftChange = {
  profileId: 'deckhand',
  entryId: null,
  told: [],
  question: 'Deckhand at Harbour Ferries',
  kind: LETTER_KIND,
  theme: null,
  drafted: 'I am writing to apply for the deckhand role.',
  filled: 'I’d like to work your crossings as a deckhand.',
};

describe('a letter’s change', () => {
  it('is one a letter, kept in place of the one before, and forgotten as none', async () => {
    await changes.keepLetter('job-1', 'deckhand', LETTER);
    const [first] = await changes.list();
    await changes.keepLetter('job-1', 'deckhand', { ...LETTER, filled: 'I’d like the job.' });
    await changes.keepLetter('job-2', 'deckhand', LETTER);
    const kept = await changes.under('deckhand');
    expect(kept.map(({ filled }) => filled)).toEqual([LETTER.filled, 'I’d like the job.']);
    // Kept in its place: made when it first was, changed now.
    expect(kept[1]?.createdAt).toBe(first?.createdAt);
    expect(kept[1]?.updatedAt).toBeGreaterThan(first?.updatedAt ?? 0);

    await changes.keepLetter('job-1', 'deckhand', undefined);
    expect((await changes.list()).map(({ id }) => id)).toEqual(['letter job-2 deckhand']);
  });

  it('is on no question’s kind, so no answer is sent one', () => {
    for (const kind of ['why', 'about-you'] as const) {
      expect(onSameKind(LETTER, { kind, theme: null })).toBe(false);
    }
    expect(onSameKind(LETTER, { kind: 'a-time-when', theme: 'lead' })).toBe(false);
  });
});
