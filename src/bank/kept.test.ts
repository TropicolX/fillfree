import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { categoryOf, keptFor, sameAsked } from './kept';
import { BankRepository } from './repository';

/* Answers given on a form, kept under the question as the form worded it. */

let db: AppDb;
let clock: number;
let bank: BankRepository;

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  clock = 1_764_000_000_000;
  bank = new BankRepository(db, { now: () => clock });
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

const SPONSORSHIP = 'Will you now or in the future require visa sponsorship?';

describe('telling a question again', () => {
  it('goes by its words, whatever their case, accents and punctuation', () => {
    expect(sameAsked('Pronouns', ' pronouns: ')).toBe(true);
    expect(sameAsked('Résumé link?', 'Resume link')).toBe(true);
    expect(sameAsked(SPONSORSHIP, SPONSORSHIP.toUpperCase())).toBe(true);
  });

  it('keeps apart questions worded differently, and matches nothing to no words', () => {
    expect(sameAsked('Pronouns', 'Your pronouns')).toBe(false);
    expect(sameAsked('Will you need sponsorship?', 'Do you need sponsorship now?')).toBe(false);
    expect(sameAsked('', '')).toBe(false);
    expect(sameAsked('?', '...')).toBe(false);
  });
});

describe('where a kept answer sits on the shelf', () => {
  it.each([
    ['visa-sponsorship', 'visa-sponsorship'],
    ['start-date', 'start-date'],
    ['pronouns', 'demographics'],
    ['age', 'demographics'],
    ['veteran-status', 'veteran-status'],
    // The rest of what fillfree never guesses has a category of its own.
    ['criminal-record', 'never-guessed'],
    ['employment-gap', 'never-guessed'],
    // And everything else is general: an open question, a link the profile didn't have.
    ['question', 'general'],
    ['github', 'general'],
  ] as const)('%s is %s', (topic, category) => {
    expect(categoryOf(topic)).toBe(category);
  });
});

describe('keeping an answer given on a form', () => {
  it('keeps it under the question as worded, for every profile, and finds it again', async () => {
    const entry = await bank.keepAnswer({
      question: SPONSORSHIP,
      category: 'visa-sponsorship',
      words: 'No',
    });

    expect(entry).toMatchObject({
      shelf: 'answers',
      profileId: null,
      question: SPONSORSHIP,
      words: 'No',
      category: 'visa-sponsorship',
      standing: null,
      company: null,
      source: 'typed',
    });
    // With the entry that keeps it, for the entry to name the applications it goes into.
    const kept = await bank.keptAnswers();
    expect(kept).toEqual([{ question: SPONSORSHIP, words: 'No', entryId: entry.id }]);
    expect(keptFor(`${SPONSORSHIP} `.toLowerCase(), kept)).toEqual({
      question: SPONSORSHIP,
      words: 'No',
      entryId: entry.id,
    });
    expect(keptFor('Will you need sponsorship later?', kept)).toBeUndefined();
  });

  it('keeps one answer a question, the later in place of the earlier', async () => {
    const first = await bank.keepAnswer({
      question: 'Pronouns',
      category: 'demographics',
      words: 'she/her',
    });
    clock += 1000;
    const second = await bank.keepAnswer({
      question: 'pronouns:',
      category: 'demographics',
      words: 'they/them',
    });

    expect(second.id).toBe(first.id);
    // The question stays as it was first worded; the answer is the later one.
    expect(await bank.keptAnswers()).toEqual([
      { question: 'Pronouns', words: 'they/them', entryId: first.id },
    ]);
  });

  it('marks the company its words name as the one they were for, and the mark goes with them', async () => {
    const WHY = 'Why do you want to work here?';
    const first = await bank.keepAnswer({
      question: WHY,
      category: 'general',
      words: 'Harbour Ferries runs the night crossing I grew up on.',
      company: 'Harbour Ferries',
    });
    expect(first).toMatchObject({ shelf: 'answers', company: 'Harbour Ferries' });
    expect(await bank.keptAnswers()).toEqual([
      { question: WHY, words: first.words, company: 'Harbour Ferries', entryId: first.id },
    ]);

    clock += 1000;
    const second = await bank.keepAnswer({
      question: WHY,
      category: 'general',
      words: 'The night crossings.',
    });
    expect(second).toMatchObject({ id: first.id, words: 'The night crossings.', company: null });
    expect(await bank.keptAnswers()).toEqual([
      { question: WHY, words: 'The night crossings.', entryId: first.id },
    ]);
  });

  it('keeps one answer when two to the same question come at once', async () => {
    await Promise.all([
      bank.keepAnswer({ question: 'Pronouns', category: 'demographics', words: 'she/her' }),
      bank.keepAnswer({ question: 'Pronouns', category: 'demographics', words: 'they/them' }),
    ]);

    expect(await bank.keptAnswers()).toHaveLength(1);
  });

  it('is apart from the answers of “answer once”: neither replaces or lists the other', async () => {
    await bank.saveStanding({ topic: 'moving', choice: 'yes' });
    const moving = await bank.keepAnswer({
      question: 'Are you open to moving?',
      category: 'relocation',
      words: 'Yes',
    });

    expect(await bank.standingAnswers()).toEqual([{ topic: 'moving', choice: 'yes' }]);
    expect(await bank.keptAnswers()).toEqual([
      { question: 'Are you open to moving?', words: 'Yes', entryId: moving.id },
    ]);
    expect(await bank.onShelf('answers')).toHaveLength(2);
  });

  it('lists the most recently answered first', async () => {
    await bank.keepAnswer({ question: 'Pronouns', category: 'demographics', words: 'she/her' });
    clock += 1000;
    await bank.keepAnswer({
      question: 'GitHub',
      category: 'general',
      words: 'github.com/linnea-example',
    });

    expect((await bank.keptAnswers()).map(({ question }) => question)).toEqual([
      'GitHub',
      'Pronouns',
    ]);
  });

  it('refuses an answer with no words, and keeps nothing', async () => {
    await expect(
      bank.keepAnswer({ question: 'Pronouns', category: 'demographics', words: '  ' }),
    ).rejects.toThrow();
    expect(await bank.keptAnswers()).toEqual([]);
  });
});
