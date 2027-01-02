import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FilesRepository } from '../files/files-repository';
import { ProfilesRepository } from '../profiles/profiles-repository';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { importResume } from './import';
import { ResumeError, type ResumeLine } from './text';

let db: AppDb;
let profiles: ProfilesRepository;
let settings: SettingsRepository;

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  profiles = new ProfilesRepository(db);
  settings = new SettingsRepository(db);
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

/** Lines as a reader gives them; `#` marks a heading. */
const lines = (...texts: string[]): ResumeLine[] =>
  texts.map((text) => ({
    text: text.replace(/^# /, ''),
    heading: text.startsWith('# '),
    bold: false,
  }));

const SAM = lines(
  '# Sam Okoro',
  'Data Analyst',
  '# CONTACT',
  'sam.okoro@example.com',
  '# SKILLS',
  'SQL, Python, Tableau',
);
const MEI = lines('# Mei Tanaka', 'mei.tanaka@example.com', '# SKILLS', 'Figma, prototyping');

const file = (name: string, size = 182_000) =>
  new File([new Uint8Array(size)], name, { type: 'application/pdf' });

describe('importing a resume', () => {
  it("gives the parser the file's name, which can say where a spaced-out name breaks", async () => {
    const summary = await importResume(file('Mei_Tanaka_CV.pdf'), {
      profiles,
      settings,
      read: () => Promise.resolve(lines('# M E I T A N A K A', 'hello@example.com')),
    });

    expect(await profiles.get(summary.profileId)).toMatchObject({
      contact: { fullName: 'Mei Tanaka' },
    });
  });

  it('reads it into a new profile, named for its headline, and keeps what it read', async () => {
    const summary = await importResume(file('sam-okoro.pdf'), {
      profiles,
      settings,
      read: () => Promise.resolve(SAM),
      now: () => 1_764_000_000_000,
    });

    const profile = await profiles.get(summary.profileId);
    expect(profile).toMatchObject({
      name: 'Data Analyst',
      contact: { fullName: 'Sam Okoro', email: 'sam.okoro@example.com' },
    });
    expect(summary).toEqual({
      fileName: 'sam-okoro.pdf',
      size: 182_000,
      readAt: 1_764_000_000_000,
      profileId: summary.profileId,
      counts: { roles: profile?.experience.length, degrees: profile?.education.length, skills: 3 },
      unsure: [],
    });
    expect(await settings.get('resumeImport')).toEqual(summary);
    expect(await settings.get('profileInUse')).toBe(summary.profileId);
    // Its text stays on this device, for an AI connected later to fill what code missed.
    expect(await settings.get('resumeText')).toBe(
      'Sam Okoro\nData Analyst\nCONTACT\nsam.okoro@example.com\nSKILLS\nSQL, Python, Tableau',
    );
  });

  it('replaces what the first file filled in when another is read, under the same profile', async () => {
    const first = await importResume(file('sam-okoro.pdf'), {
      profiles,
      settings,
      read: () => Promise.resolve(SAM),
    });
    await profiles.update(first.profileId, { name: 'Analyst roles' });

    const second = await importResume(file('mei-tanaka.docx'), {
      profiles,
      settings,
      read: () => Promise.resolve(MEI),
    });

    expect(second.profileId).toBe(first.profileId);
    expect(await profiles.list()).toMatchObject([
      { name: 'Analyst roles', contact: { fullName: 'Mei Tanaka' } },
    ]);
    expect(await settings.get('resumeText')).toBe(
      'Mei Tanaka\nmei.tanaka@example.com\nSKILLS\nFigma, prototyping',
    );
  });

  it('reads another file into the profile in use, not where the last one went', async () => {
    const first = await importResume(file('sam-okoro.pdf'), {
      profiles,
      settings,
      read: () => Promise.resolve(SAM),
    });
    const chosen = await profiles.create({ name: 'Design roles' });
    await settings.set('profileInUse', chosen.id);

    const second = await importResume(file('mei-tanaka.docx'), {
      profiles,
      settings,
      read: () => Promise.resolve(MEI),
    });

    expect(second.profileId).toBe(chosen.id);
    expect(await settings.get('profileInUse')).toBe(chosen.id);
    expect(await profiles.get(chosen.id)).toMatchObject({
      name: 'Design roles',
      contact: { fullName: 'Mei Tanaka' },
    });
    expect(await profiles.get(first.profileId)).toMatchObject({
      contact: { fullName: 'Sam Okoro' },
    });
  });

  it('reads into the profile named, under its name, and leaves the one forms get', async () => {
    const files = new FilesRepository(db);
    const first = await importResume(file('sam-okoro.pdf', 1_200), {
      profiles,
      settings,
      files,
      read: () => Promise.resolve(SAM),
    });
    const made = await profiles.create({ name: 'Design roles' });

    const second = await importResume(file('mei-tanaka.docx', 800), {
      profiles,
      settings,
      files,
      into: made.id,
      read: () => Promise.resolve(MEI),
    });

    expect(second.profileId).toBe(made.id);
    expect(await settings.get('profileInUse')).toBe(first.profileId);
    expect(await profiles.get(made.id)).toMatchObject({
      name: 'Design roles',
      contact: { fullName: 'Mei Tanaka' },
    });
    expect(await profiles.get(first.profileId)).toMatchObject({
      contact: { fullName: 'Sam Okoro' },
    });
    expect(await files.resumeOf(made.id)).toMatchObject({ name: 'mei-tanaka.docx' });
    expect(await files.resumeOf(first.profileId)).toMatchObject({ name: 'sam-okoro.pdf' });
  });

  it('makes a profile where the one named is gone, and leaves the one forms get', async () => {
    const first = await importResume(file('sam-okoro.pdf'), {
      profiles,
      settings,
      read: () => Promise.resolve(SAM),
    });

    const second = await importResume(file('mei-tanaka.docx'), {
      profiles,
      settings,
      into: 'a-profile-since-deleted',
      read: () => Promise.resolve(MEI),
    });

    expect(second.profileId).not.toBe(first.profileId);
    expect(await profiles.get(second.profileId)).toMatchObject({
      contact: { fullName: 'Mei Tanaka' },
    });
    expect(await settings.get('profileInUse')).toBe(first.profileId);
  });

  it('makes a profile, the one in use, where the one named and the one in use are gone', async () => {
    const first = await importResume(file('sam-okoro.pdf'), {
      profiles,
      settings,
      read: () => Promise.resolve(SAM),
    });
    await db.profiles.delete(first.profileId);

    const second = await importResume(file('mei-tanaka.docx'), {
      profiles,
      settings,
      into: 'a-profile-since-deleted',
      read: () => Promise.resolve(MEI),
    });

    expect(await settings.get('profileInUse')).toBe(second.profileId);
  });

  it('makes a profile, the one in use, where the one in use is gone', async () => {
    const first = await importResume(file('sam-okoro.pdf'), {
      profiles,
      settings,
      read: () => Promise.resolve(SAM),
    });
    await profiles.delete(first.profileId);

    const second = await importResume(file('mei-tanaka.docx'), {
      profiles,
      settings,
      read: () => Promise.resolve(MEI),
    });

    expect(second.profileId).not.toBe(first.profileId);
    expect(await settings.get('profileInUse')).toBe(second.profileId);
  });

  it('cuts what goes past what a profile keeps, and says what it cut', async () => {
    const long = lines(
      '# Sam Okoro',
      '# SUMMARY',
      'Analyst. '.repeat(700),
      '# SKILLS',
      Array.from({ length: 320 }, (_, i) => `Skill ${String(i)}`).join(', '),
    );

    const summary = await importResume(file('sam-okoro.pdf'), {
      profiles,
      settings,
      read: () => Promise.resolve(long),
    });

    const profile = await profiles.get(summary.profileId);
    expect(profile?.summary.length).toBe(5000);
    expect(profile?.skills).toHaveLength(300);
    expect(summary.unsure).toEqual([
      { field: 'summary', reason: 'It was too long, so the end was left out' },
      { field: 'skills', reason: 'It was too long, so the end was left out' },
    ]);
  });

  it("changes nothing when the file can't be read, and says why in the person's words", async () => {
    const scan = new ResumeError('empty', { words: 'that PDF has no text fillfree can read.' });

    await expect(
      importResume(file('scan.pdf'), { profiles, settings, read: () => Promise.reject(scan) }),
    ).rejects.toBe(scan);
    expect(await profiles.list()).toEqual([]);
    expect(await settings.get('resumeImport')).toBeNull();
    expect(await settings.get('resumeText')).toBeNull();
  });

  it('refuses a file nothing of a resume is found in, and leaves what an earlier one filled', async () => {
    const { profileId } = await importResume(file('sam-okoro.pdf'), {
      ...{ profiles, settings },
      read: () => Promise.resolve(SAM),
    });
    const before = await profiles.get(profileId);

    await expect(
      importResume(file('minutes.pdf'), {
        ...{ profiles, settings },
        read: () => Promise.resolve(lines('- - -', '12')),
      }),
    ).rejects.toMatchObject({ problem: 'unreadable', code: 'E407' });
    expect(await profiles.get(profileId)).toEqual(before);
    expect(await settings.get('resumeImport')).toMatchObject({ fileName: 'sam-okoro.pdf' });
  });

  it.each([
    ['a name', lines('# Ama Mensah')],
    ['an email', lines('ama@example.com')],
    ['a skill', lines('# SKILLS', 'Knotwise')],
  ])('reads one with no more in it than %s', async (_, read) => {
    await expect(
      importResume(file('cv.pdf'), { profiles, settings, read: () => Promise.resolve(read) }),
    ).resolves.toMatchObject({ fileName: 'cv.pdf' });
  });

  it('keeps the file itself for its profile, a second in place of the first', async () => {
    const files = new FilesRepository(db);
    const first = await importResume(file('sam-okoro.pdf', 1_200), {
      profiles,
      settings,
      files,
      read: () => Promise.resolve(SAM),
    });
    expect(await files.resumeOf(first.profileId)).toMatchObject({
      kind: 'resume',
      name: 'sam-okoro.pdf',
      type: 'application/pdf',
      size: 1_200,
    });

    await importResume(file('mei-tanaka.docx', 800), {
      profiles,
      settings,
      files,
      read: () => Promise.resolve(MEI),
    });

    expect(await files.resumeOf(first.profileId)).toMatchObject({
      name: 'mei-tanaka.docx',
      size: 800,
    });
    expect(await db.files.count()).toBe(1);
  });

  it('is still read when its file can’t be kept, and keeps nothing of a file it can’t read', async () => {
    const full = { keepResume: () => Promise.reject(new Error('The disk is full.')) };
    const summary = await importResume(file('sam-okoro.pdf'), {
      profiles,
      settings,
      files: full,
      read: () => Promise.resolve(SAM),
    });
    expect(await profiles.get(summary.profileId)).toBeDefined();

    const files = new FilesRepository(db);
    const scan = new ResumeError('empty', { words: 'that PDF has no text fillfree can read.' });
    await expect(
      importResume(file('scan.pdf'), {
        profiles,
        settings,
        files,
        read: () => Promise.reject(scan),
      }),
    ).rejects.toBe(scan);
    expect(await db.files.count()).toBe(0);
  });
});
