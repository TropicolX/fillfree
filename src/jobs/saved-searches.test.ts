import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { Job } from './job';
import {
  LONGEST_NAME,
  MOST_SAVED,
  nameFor,
  newFor,
  removeSearch,
  restoreSearch,
  savedAs,
  saveSearch,
  searchOf,
} from './saved-searches';

let db: AppDb;
let settings: SettingsRepository;

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  settings = new SettingsRepository(db);
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

/** A made-up job, first kept at `at`. */
const job = (id: number, at: number, more: Partial<Job> = {}): Job =>
  Job.parse({
    id: `j${String(id)}`,
    createdAt: at,
    updatedAt: at,
    source: 'greenhouse',
    sourceId: `practice/${String(id)}`,
    title: 'Harbour Pilot',
    company: 'Practice Studio',
    place: 'Oslo, Norway',
    listing: `https://job-boards.greenhouse.io/practice/jobs/${String(id)}`,
    ...more,
  });

describe('a saved search’s name', () => {
  it('says what the search asks for, in the order the page asks it, each part once', () => {
    expect(nameFor({ role: 'designer', where: 'London', work: 'remote', levels: ['senior'] })).toBe(
      'Designer, London, remote, senior',
    );
    expect(nameFor({ where: 'remote', work: 'remote', posted: 'week' })).toBe('Remote, past week');
    expect(
      nameFor({
        pay: { atLeast: 120_000, currency: 'USD' },
        foundOn: 'Greenhouse',
        levels: ['mid'],
      }),
    ).toBe('Mid-level, $120,000+ a year, on Greenhouse');
    expect(nameFor({ showsPay: true, work: 'onsite' })).toBe('On site, shows pay');
    expect(nameFor({ work: 'remote', from: 'GB', role: 'pilot' })).toBe(
      'Pilot, remote from the UK',
    );
    expect(nameFor({ moving: 'either', levels: ['junior'] })).toBe('Junior, visa or moving');
    expect(nameFor({ moving: 'could' })).toBe('Could sponsor a visa');
    expect(nameFor({ role: 'pilot', languages: ['English'] })).toBe('Pilot, only English');
    expect(nameFor({ languages: ['English', 'Danish'] })).toBe('English or Danish');
    expect(nameFor({ moving: 'helps', levels: ['intern', 'graduate'] })).toBe(
      'Intern, new graduate, helps with moving',
    );
    expect(nameFor({ foundOn: 'Greenhouse', posted: 'day' })).toBe('Past day, on Greenhouse');
  });

  it('is cut to fit after a whole word', () => {
    // 13 words of "pilot" take 77 characters; a 14th would pass the 80 kept.
    expect(nameFor({ role: 'pilot '.repeat(30) })).toBe(`Pilot${' pilot'.repeat(12)}`);
    expect(nameFor({ role: 'deckhand', where: 'x'.repeat(100) })).toBe('Deckhand');
    expect(nameFor({ role: 'x'.repeat(100) })).toHaveLength(LONGEST_NAME);
  });
});

describe('saving a search', () => {
  it('keeps it under its name, after those saved before, and reads back the same search', async () => {
    await saveSearch(settings, 'Pilots', { role: 'pilot' });
    const saved = await saveSearch(settings, '  Remote, past week ', {
      work: 'remote',
      posted: 'week',
    });

    const kept = await settings.get('savedSearches');
    expect(kept.map(({ name }) => name)).toEqual(['Pilots', 'Remote, past week']);
    expect(saved).toEqual(kept[1]);
    expect(kept[1] && searchOf(kept[1])).toEqual({ work: 'remote', posted: 'week' });
  });

  it('knows a search is saved whatever order its parts were set in, and doesn’t save it twice', async () => {
    const first = await saveSearch(settings, 'Remote pilots', { role: 'pilot', work: 'remote' });
    const kept = await settings.get('savedSearches');

    expect(savedAs(kept, { work: 'remote', role: 'pilot' })).toEqual(first);
    expect(savedAs(kept, { role: 'pilot' })).toBeUndefined();
    expect(await saveSearch(settings, 'Again', { work: 'remote', role: 'pilot' })).toEqual(first);
    expect(await settings.get('savedSearches')).toHaveLength(1);
  });

  it('keeps a search as a reload reads it back, so it’s still the one saved after', async () => {
    const first = await saveSearch(settings, 'Pilots', { role: 'pilot ', where: '  Oslo' });
    const kept = await settings.get('savedSearches');

    expect(kept[0]?.query).toBe('role=pilot&where=Oslo');
    expect(kept[0] && savedAs(kept, searchOf(kept[0]))).toEqual(first);
    expect(await saveSearch(settings, 'Again', { role: 'pilot', where: 'Oslo' })).toEqual(first);
    expect(await settings.get('savedSearches')).toHaveLength(1);
  });

  it('keeps a search cut on a space as a reload reads it', async () => {
    // Cut to 200 as it's read, this ends on the space before "b".
    const first = await saveSearch(settings, 'Long', { role: `${'a'.repeat(199)} b` });
    const kept = await settings.get('savedSearches');

    expect(kept[0]?.query).toBe(`role=${'a'.repeat(199)}`);
    expect(kept[0] && savedAs(kept, searchOf(kept[0]))).toEqual(first);
  });

  it('keeps a search of the longest words, written out', async () => {
    // Each of these is cut to 200 as it's read, and "ö" is written "%C3%B6", 6 characters.
    const long = 'ö'.repeat(500);
    const saved = await saveSearch(settings, 'Long', {
      role: long,
      where: long,
      foundOn: long,
      work: 'remote',
    });
    expect(typeof saved).toBe('object');
    expect(await settings.get('savedSearches')).toHaveLength(1);
  });

  it('says why where its name has no words, or it asks for nothing, and keeps nothing', async () => {
    expect(await saveSearch(settings, '   ', { role: 'pilot' })).toBe('no-name');
    expect(await saveSearch(settings, 'Spaces', { role: '   ' })).toBe('no-search');
    expect(await saveSearch(settings, 'Nothing', {})).toBe('no-search');
    expect(await settings.get('savedSearches')).toEqual([]);
  });

  it('says why where a name is taken, or as many are saved as are kept', async () => {
    await saveSearch(settings, 'Pilots', { role: 'pilot' });
    expect(await saveSearch(settings, 'pilots', { role: 'deck' })).toBe('name-taken');

    for (let each = 1; each < MOST_SAVED; each += 1) {
      await saveSearch(settings, `Search ${String(each)}`, { role: `role${String(each)}` });
    }
    expect(await settings.get('savedSearches')).toHaveLength(MOST_SAVED);
    expect(await saveSearch(settings, 'One more', { role: 'engineer' })).toBe('full');
    expect(await settings.get('savedSearches')).toHaveLength(MOST_SAVED);
  });

  it('keeps no more than the most, even written past the page', async () => {
    const many = Array.from({ length: MOST_SAVED + 1 }, (_, each) => ({
      id: String(each),
      name: `Search ${String(each)}`,
      query: `role=r${String(each)}`,
    }));
    await expect(settings.set('savedSearches', many)).rejects.toThrow();
  });
});

describe('removing a saved search', () => {
  it('gives where it was, and "Undo" puts it back there', async () => {
    await saveSearch(settings, 'One', { role: 'one' });
    const two = await saveSearch(settings, 'Two', { role: 'two' });
    await saveSearch(settings, 'Three', { role: 'three' });
    if (typeof two === 'string') throw new Error('Two wasn’t saved.');

    expect(await removeSearch(settings, two.id)).toBe(1);
    expect((await settings.get('savedSearches')).map(({ name }) => name)).toEqual(['One', 'Three']);
    expect(await removeSearch(settings, two.id)).toBeUndefined();

    expect(await restoreSearch(settings, two, 1)).toBeUndefined();
    expect((await settings.get('savedSearches')).map(({ name }) => name)).toEqual([
      'One',
      'Two',
      'Three',
    ]);
  });

  it('isn’t put back where the same search was saved again meanwhile, or its name was taken', async () => {
    const two = await saveSearch(settings, 'Two', { role: 'two' });
    if (typeof two === 'string') throw new Error('Two wasn’t saved.');
    await removeSearch(settings, two.id);
    await saveSearch(settings, 'Two again', { role: 'two' });

    expect(await restoreSearch(settings, two, 0)).toBe('saved-again');
    expect((await settings.get('savedSearches')).map(({ name }) => name)).toEqual(['Two again']);

    const again = (await settings.get('savedSearches'))[0];
    if (again === undefined) throw new Error('Two again wasn’t saved.');
    await removeSearch(settings, again.id);
    await saveSearch(settings, 'two', { role: 'deck' });
    expect(await restoreSearch(settings, two, 0)).toBe('name-taken');
    expect((await settings.get('savedSearches')).map(({ name }) => name)).toEqual(['two']);
  });

  it('isn’t put back past the most kept', async () => {
    const gone = await saveSearch(settings, 'Gone', { role: 'gone' });
    if (typeof gone === 'string') throw new Error('Gone wasn’t saved.');
    await removeSearch(settings, gone.id);
    for (let each = 0; each < MOST_SAVED; each += 1) {
      await saveSearch(settings, `Search ${String(each)}`, { role: `role${String(each)}` });
    }

    expect(await restoreSearch(settings, gone, 0)).toBe('full');
    expect(await settings.get('savedSearches')).toHaveLength(MOST_SAVED);
  });
});

describe('what’s new in a saved search', () => {
  it('counts the jobs it finds that came since the last look', async () => {
    const saved = await saveSearch(settings, 'Remote pilots', { role: 'pilot', work: 'remote' });
    if (typeof saved === 'string') throw new Error('It wasn’t saved.');
    const jobs = [
      job(1, 300, { workplace: 'remote' }),
      job(2, 300, { workplace: 'onsite' }),
      job(3, 300, { workplace: 'remote', title: 'Deck Officer' }),
      job(4, 100, { workplace: 'remote' }),
    ];

    expect(newFor(saved, jobs, ({ createdAt }) => createdAt > 200, 1_000)).toBe(1);
    expect(newFor(saved, jobs, () => true, 1_000)).toBe(2);
  });
});
