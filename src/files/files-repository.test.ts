import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { ProfilesRepository } from '../profiles/profiles-repository';
import { AppDb } from '../storage/db';
import { FilesRepository } from './files-repository';
import { asFile, fromBase64, KEPT_FILE_LIMIT, KeptFile, toBase64 } from './kept-file';

/* The resume's own file, kept to attach to applications: a made-up person's, as bytes. */

const opened: AppDb[] = [];
function freshDb(): AppDb {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return db;
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

/** Every byte value, twice over: nothing in a file is text. */
const BYTES = Uint8Array.from({ length: 512 }, (_, index) => index % 256);
const resume = (name = 'linnea-haverkamp.pdf', bytes: Uint8Array<ArrayBuffer> = BYTES) =>
  new File([bytes], name, { type: 'application/pdf' });
const bytesOf = async (file: File) => [...new Uint8Array(await file.arrayBuffer())];

describe('the files fillfree keeps', () => {
  it('keeps a resume as it was given, and gives it back byte for byte', async () => {
    const files = new FilesRepository(freshDb(), { now: () => 1_000, newId: () => 'f1' });

    const kept = await files.keepResume('p1', resume());

    expect(kept).toMatchObject({
      id: 'f1',
      createdAt: 1_000,
      kind: 'resume',
      profileId: 'p1',
      name: 'linnea-haverkamp.pdf',
      type: 'application/pdf',
      size: 512,
    });
    const back = await files.resumeOf('p1');
    if (back === undefined) throw new Error('Nothing was kept.');
    const file = asFile(back);
    expect([file.name, file.type, file.size]).toEqual([
      'linnea-haverkamp.pdf',
      'application/pdf',
      512,
    ]);
    expect(await bytesOf(file)).toEqual([...BYTES]);
  });

  it('keeps one resume a profile: a second takes the first’s place, another profile’s stays', async () => {
    const db = freshDb();
    const files = new FilesRepository(db);
    await files.keepResume('p1', resume('first.pdf'));
    await files.keepResume('p2', resume('other.pdf'));

    await files.keepResume('p1', resume('second.docx', new Uint8Array([1, 2, 3])));

    expect((await files.resumeOf('p1'))?.name).toBe('second.docx');
    expect((await files.resumeOf('p2'))?.name).toBe('other.pdf');
    expect(await db.files.count()).toBe(2);
    expect(await files.resumeOf('p3')).toBeUndefined();
  });

  it('doesn’t keep a file past the limit, and leaves what was kept before', async () => {
    const files = new FilesRepository(freshDb());
    await files.keepResume('p1', resume('kept.pdf'));
    // A file that only says it's that big: its size is what's checked, before a byte is read.
    const huge = resume('huge.pdf');
    Object.defineProperty(huge, 'size', { value: KEPT_FILE_LIMIT + 1 });

    expect(await files.keepResume('p1', huge)).toBeUndefined();
    expect((await files.resumeOf('p1'))?.name).toBe('kept.pdf');
  });

  it('goes with its profile when the profile is deleted', async () => {
    const db = freshDb();
    const profiles = new ProfilesRepository(db);
    const files = new FilesRepository(db);
    const gone = await profiles.create({ name: 'Harbour work' });
    const stays = await profiles.create({ name: 'Fleet planning' });
    await files.keepResume(gone.id, resume('gone.pdf'));
    await files.keepResume(stays.id, resume('stays.pdf'));

    await profiles.delete(gone.id);

    expect(await files.resumeOf(gone.id)).toBeUndefined();
    expect((await files.resumeOf(stays.id))?.name).toBe('stays.pdf');
  });
});

describe('a kept file’s bytes as text', () => {
  it('survives the trip to base64 and back, whatever the bytes and however many', () => {
    const many = Uint8Array.from({ length: 100_003 }, (_, index) => (index * 7) % 256);

    expect([...fromBase64(toBase64(BYTES))]).toEqual([...BYTES]);
    expect(fromBase64(toBase64(many))).toEqual(many);
    expect(toBase64(new Uint8Array())).toBe('');
  });

  it('refuses a row whose bytes aren’t the size it says, or aren’t base64', () => {
    const row = {
      id: 'f1',
      createdAt: 1,
      updatedAt: 1,
      kind: 'resume',
      profileId: 'p1',
      name: 'cv.pdf',
      type: 'application/pdf',
      size: 3,
      data: toBase64(new Uint8Array([1, 2, 3])),
    };

    expect(KeptFile.safeParse(row).success).toBe(true);
    expect(KeptFile.safeParse({ ...row, size: 30 }).success).toBe(false);
    expect(KeptFile.safeParse({ ...row, data: 'not base64!' }).success).toBe(false);
    expect(KeptFile.safeParse({ ...row, size: KEPT_FILE_LIMIT + 1 }).success).toBe(false);
  });
});
