import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { readKey } from '../jobs/fit/kept-reads';
import { AppDb } from '../storage/db';
import { type KeptParagraph, KeptLetters, type ToKeep } from './kept-letters';
import { LETTER_OUTPUT_TOKENS } from './request';

const dbs: AppDb[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

function kept() {
  const db = new AppDb(crypto.randomUUID());
  dbs.push(db);
  return { db, letters: new KeptLetters(db) };
}

const STAMP = 'a'.repeat(64);
const PROFILE = { id: 'p1', updatedAt: 10 };
const FRAME = {
  date: '12 December 2026',
  to: ['Practice Studio', 'Leeds'],
  greeting: 'Dear hiring team at Practice Studio,',
  signOff: 'Kind regards,',
  name: 'Ines Marlow',
};

const OPENING: KeptParagraph = {
  words: 'I’d like to apply for the Transport Planner role in Leeds.',
  from: { part: 'opening' },
  flags: [],
  written: 'I’d like to apply for the Transport Planner role in Leeds.',
};
const STORY: KeptParagraph = {
  words: 'When a depot flooded, I moved every route to the other two in one night.',
  from: { part: 'story', entry: 'e1', under: { part: 'job', id: 'x1' } },
  flags: [{ kind: 'figure', what: 'two' }],
  written: 'When a depot flooded, I moved every route to the other two in one night.',
};

const letter = (more: Partial<ToKeep> = {}): ToKeep => ({
  jobId: 'job-1',
  profileId: PROFILE.id,
  posting: STAMP,
  profile: PROFILE.updatedAt,
  at: 100,
  job: { title: 'Transport Planner', company: 'Practice Studio', place: 'Leeds' },
  frame: FRAME,
  paragraphs: [OPENING, STORY],
  planted: [],
  ...more,
});

describe('a kept cover letter', () => {
  it('comes back as they left it, saying where the posting or profile changed', async () => {
    const { letters } = kept();
    await letters.keep(letter());
    const found = { ...letter(), key: readKey('job-1', 'p1') };
    expect(await letters.of('job-1', PROFILE, STAMP)).toEqual({ letter: found, changed: false });
    expect(await letters.of('job-1', PROFILE, 'b'.repeat(64))).toEqual({
      letter: found,
      changed: true,
    });
    expect(await letters.of('job-1', { id: 'p1', updatedAt: 11 }, STAMP)).toEqual({
      letter: found,
      changed: true,
    });
    expect(await letters.of('job-1', { id: 'p2', updatedAt: 10 }, STAMP)).toBeUndefined();
    expect(await letters.of('job-2', PROFILE, STAMP)).toBeUndefined();
  });

  it('keeps their words, the frame’s and each paragraph’s, as they type them', async () => {
    const { letters } = kept();
    await letters.keep(letter());
    const frame = { ...FRAME, greeting: 'Dear Practice Studio,' };
    const words = ['I’d like the planner’s job in Leeds.', ''];
    expect(await letters.edit('job-1', 'p1', { frame, words })).toBe(true);
    const found = await letters.of('job-1', PROFILE, STAMP);
    expect(found?.letter.frame).toEqual(frame);
    // What their AI wrote, and what it's from, stay beside their words.
    expect(found?.letter.paragraphs).toEqual([
      { ...OPENING, words: words[0] },
      { ...STORY, words: '' },
    ]);

    // Not where the count is wrong, nor where nothing's kept, nor past what a paragraph holds.
    for (const [jobId, wrong] of [
      ['job-1', ['One.']],
      ['job-2', ['One.', 'Two.']],
      ['job-1', ['One.', 'x'.repeat(10_001)]],
    ] as const) {
      expect(await letters.edit(jobId, 'p1', { frame: FRAME, words: wrong })).toBe(false);
    }
    expect((await letters.of('job-1', PROFILE, STAMP))?.letter).toEqual(found?.letter);
  });

  it('puts one paragraph in its place, and the rest as they are now', async () => {
    const { letters } = kept();
    await letters.keep(letter());
    await letters.edit('job-1', 'p1', { frame: FRAME, words: ['Their own opening.', STORY.words] });
    const again: KeptParagraph = { ...STORY, words: 'Told again.', written: 'Told again.' };
    expect(await letters.place('job-1', 'p1', 1, again)).toBe(true);
    expect((await letters.of('job-1', PROFILE, STAMP))?.letter.paragraphs).toEqual([
      { ...OPENING, words: 'Their own opening.' },
      again,
    ]);
    expect(await letters.place('job-1', 'p1', 2, again)).toBe(false);
    expect(await letters.place('job-1', 'p1', -1, again)).toBe(false);
  });

  it('refuses a paragraph of their AI’s without its words as written', async () => {
    const { db, letters } = kept();
    const { written: _written, ...bare } = STORY;
    await expect(letters.keep(letter({ paragraphs: [bare] }))).rejects.toThrow();
    expect(await db.letters.count()).toBe(0);
    // One of their own has neither.
    const theirs = { words: '', flags: [] };
    await letters.keep(letter({ paragraphs: [theirs] }));
    expect(await letters.place('job-1', 'p1', 0, { ...theirs, written: 'Words.' })).toBe(false);
  });

  it('lists a profile’s, newest first, leaving out what can’t be read', async () => {
    const { db, letters } = kept();
    await letters.keep(letter({ jobId: 'job-1', at: 100 }));
    await letters.keep(letter({ jobId: 'job-2', at: 300 }));
    await letters.keep(letter({ jobId: 'job-3', at: 200 }));
    await letters.keep(letter({ jobId: 'job-4', profileId: 'p2' }));
    // One kept before a change to its shape, say, that can't be read now.
    await db.letters.put({
      ...letter({ jobId: 'job-5' }),
      key: readKey('job-5', 'p1'),
      paragraphs: [],
    });

    const listed = await letters.ofProfile('p1');
    expect(listed.map(({ jobId }) => jobId)).toEqual(['job-2', 'job-3', 'job-1']);
    expect(await letters.of('job-5', PROFILE, STAMP)).toBeUndefined();
  });

  it('keeps as many paragraphs as a letter’s request can give', async () => {
    const { letters } = kept();
    // Each paragraph of their AI's answer takes ten tokens or so at the least.
    const paragraphs = Array.from({ length: LETTER_OUTPUT_TOKENS / 10 }, () => STORY);
    await letters.keep(letter({ paragraphs }));
    expect((await letters.of('job-1', PROFILE, STAMP))?.letter.paragraphs).toHaveLength(200);
  });
});
