import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UsageLog } from '../ai/usage-log';
import { Shelf } from '../bank/entry';
import { everyShelf } from '../bank/every-shelf.fixture';
import { BankRepository } from '../bank/repository';
import { asFile as keptAsFile } from '../files/kept-file';
import { FilesRepository } from '../files/files-repository';
import type { KeptBoard } from '../job-board/kept';
import type { KeptShelves } from '../job-board/kept-shelves';
import { type KeptAsLeft, LIST_AS_LEFT } from '../job-board/list-as-left';
import { JobsRepository } from '../jobs/jobs-repository';
import { KeptInterviews } from '../calendars/kept-interviews';
import { KeptLetters } from '../letters/kept-letters';
import { ProfilesRepository } from '../profiles/profiles-repository';
import { QueueRepository } from '../queue/queue-repository';
import { RecordsRepository } from '../tracker/records-repository';
import { ChangesRepository } from '../writing/changes-repository';
import { SecretStore } from '../secrets/secret-store';
import { CURRENT_SCHEMA_VERSION, exportData, ImportError, importData, readBackup } from './backup';
import { AppDb } from './db';
import { MIGRATIONS } from './migrations';
import { room } from './room';
import { requestsFailWith, writesStopWith } from './room.fixture';
import { ROW_SCHEMAS } from './row-schemas';
import { SettingsRepository } from './settings';

const dbs: AppDb[] = [];
function freshDb(): AppDb {
  const db = new AppDb(crypto.randomUUID());
  dbs.push(db);
  return db;
}
afterEach(async () => {
  for (const db of dbs.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

async function seed(db: AppDb) {
  await new SettingsRepository(db).set('theme', 'dark');
  await new UsageLog(db).record({
    connectionId: 'free',
    kind: 'gemini',
    model: 'gemini-flash',
    task: 'tailor resume',
    inputTokens: 1_200,
    outputTokens: 300,
    outcome: 'ok',
  });
  const profile = await new ProfilesRepository(db).create({
    name: 'Product designer',
    contact: { fullName: 'Alex Rivera', email: 'alex@example.com' },
    experience: [
      {
        id: 'e1',
        company: 'Fernway',
        title: 'Senior Designer',
        start: '2021-04',
        current: true,
        highlights: ['Led the design system rebuild'],
      },
    ],
  });
  // One entry on each shelf of the answer bank, every field set (SPEC 4.14).
  const bank = new BankRepository(db);
  for (const entry of everyShelf(profile.id, 'record-1')) await bank.create(entry);
  // The resume's own file, kept to attach to applications: bytes, not text.
  await new FilesRepository(db).keepResume(
    profile.id,
    new File([new Uint8Array([37, 80, 68, 70, 0, 255, 128, 10])], 'alex-rivera.pdf', {
      type: 'application/pdf',
    }),
  );
  // A job, with the employer's own page found for it.
  const jobs = new JobsRepository(db);
  const job = await jobs.keep({
    source: 'remote-harbour',
    sourceId: 'rh-90412',
    title: 'Senior Designer',
    company: 'Fernway',
    place: 'Remote',
    listing: 'https://remote-harbour.example/jobs/rh-90412',
  });
  await jobs.applyAt(job.id, {
    state: 'found',
    posting: { board: 'ashby', company: 'fernway', job: 'a1', applying: false },
    address: 'https://jobs.ashbyhq.com/fernway/a1/application',
    from: 'lookup',
    at: 1,
  });
  // The tracker's record of applying to it, with what the form held.
  await new RecordsRepository(db).keep({
    address: 'https://jobs.ashbyhq.com/fernway/a1/application',
    title: 'Senior Designer at Fernway',
    jobId: job.id,
    by: 'agent',
    documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
    answers: [{ question: 'Why Fernway?', answer: 'Its harbour routes.' }],
  });
  // The job waiting in the agent's queue.
  await new QueueRepository(db).add([
    {
      jobId: job.id,
      address: 'https://jobs.ashbyhq.com/fernway/a1/application',
      title: 'Senior Designer at Fernway',
    },
  ]);
  // A draft they changed before filling it in.
  await new ChangesRepository(db).create({
    profileId: profile.id,
    entryId: 'story-fog',
    question: 'Tell us about a time you took the lead.',
    kind: 'a-time-when',
    theme: 'lead',
    drafted: 'I led the crossing through thick fog.',
    filled: 'I took us across in thick fog.',
  });
  // Their cover letter for the job, with their words in it.
  await new KeptLetters(db).keep({
    jobId: job.id,
    profileId: profile.id,
    posting: '0'.repeat(64),
    profile: profile.updatedAt,
    at: 1,
    job: { title: 'Senior Designer', company: 'Fernway', place: 'Remote' },
    frame: {
      date: '27 November 2026',
      to: ['Fernway', 'Remote'],
      greeting: 'Dear hiring team at Fernway,',
      signOff: 'Kind regards,',
      name: 'Alex Rivera',
    },
    paragraphs: [{ words: 'I rebuilt our design system, and I’d like to do it again.', flags: [] }],
    planted: [],
  });
  // An interview found in their calendar, for an application.
  await new KeptInterviews(db).keep(
    'calendar-1',
    [
      {
        uid: 'interview-1@calendar.example',
        calendarId: 'calendar-1',
        recordId: 'record-1',
        title: 'Interview with Fernway',
        start: 1,
        end: 2,
        place: 'https://meet.example/fernway',
        people: ['ama.mensah@fernway.example'],
      },
    ],
    0,
    10,
    1,
  );
  return profile;
}

/** What a person would see if they opened the exported file and loaded it back. */
const asFile = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe('export and import', () => {
  it('can check every table it imports', () => {
    const tables = freshDb()
      .tables.map((table) => table.name)
      .sort();
    expect(Object.keys(ROW_SCHEMAS).sort()).toEqual(tables);
  });

  it('round-trips everything through a JSON file', async () => {
    const source = freshDb();
    await seed(source);
    const exported = await exportData(source, new Date('2026-11-27T12:00:00Z'));
    expect(exported.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);

    const target = freshDb();
    const counts = await importData(target, asFile(exported));
    expect(counts).toEqual({
      settings: 1,
      profiles: 1,
      bank: Shelf.options.length,
      files: 1,
      jobs: 1,
      records: 1,
      queue: 1,
      usage: 1,
      changes: 1,
      letters: 1,
      interviews: 1,
      postings: 0,
      reads: 0,
      tailorings: 0,
      totals: 0,
      countedOnce: 0,
    });
    expect(await exportData(target, new Date('2026-11-27T12:00:00Z'))).toEqual(exported);
    // Every shelf of the answer bank, every field of each entry, comes back.
    const shelves = (await target.bank.toArray()).map(({ shelf }) => shelf);
    expect(shelves.sort()).toEqual([...Shelf.options].sort());
    // The kept resume comes back byte for byte, with its name and type.
    const [kept] = await target.files.toArray();
    if (kept === undefined) throw new Error('No file came back.');
    const file = keptAsFile(kept);
    expect([file.name, file.type]).toEqual(['alex-rivera.pdf', 'application/pdf']);
    expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([
      37, 80, 68, 70, 0, 255, 128, 10,
    ]);
  });

  it('never includes keys or tokens', async () => {
    const db = freshDb();
    await seed(db);
    const secrets = new SecretStore(crypto.randomUUID());
    await secrets.set('provider:gemini:api-key', 'gemini-test-value-not-a-real-key');
    const text = JSON.stringify(await exportData(db));
    expect(text).not.toContain('gemini-test-value-not-a-real-key');
    expect(text).not.toContain('provider:gemini');
    await secrets.deleteAll();
  });

  it('leaves out what comes with each job’s posting, and a restore empties it', async () => {
    const source = freshDb();
    await seed(source);
    const posting = {
      jobId: 'job-1',
      from: 'lever|harbour-ferries/7c1',
      stamp: '0'.repeat(64),
      parts: [{ headings: ['Requirements'], lines: ['Tidal modelling'] }],
    };
    const read = {
      key: 'job-1 p1',
      jobId: 'job-1',
      profileId: 'p1',
      posting: '0'.repeat(64),
      profile: 1,
      read: { sentences: ['Your tidal modelling fits.'], fits: [], needs: [], planted: [] },
    };
    const tailoring = {
      key: 'job-1 p1',
      jobId: 'job-1',
      profileId: 'p1',
      posting: '0'.repeat(64),
      profile: 1,
      at: 1,
      job: { title: 'Tidal Modeller', company: 'Harbour Ferries' },
      asked: false,
      changes: [],
      on: [],
      planted: [],
    };
    await source.postings.put(posting);
    await source.reads.put(read);
    await source.tailorings.put(tailoring);
    const exported = await exportData(source);
    for (const left of ['postings', 'reads', 'tailorings']) {
      expect(Object.keys(exported.tables)).not.toContain(left);
    }

    const target = freshDb();
    await target.postings.put(posting);
    await target.reads.put(read);
    await target.tailorings.put(tailoring);
    await importData(target, asFile(exported));
    expect(await target.postings.count()).toBe(0);
    expect(await target.reads.count()).toBe(0);
    expect(await target.tailorings.count()).toBe(0);
  });

  it('leaves out the day’s totals, as they’re this browser’s, and a restore empties them', async () => {
    const source = freshDb();
    const today = { day: '2026-12-13', counts: { offers: 1 } };
    const once = { name: 'resume read' as const };
    await source.totals.put(today);
    await source.countedOnce.put(once);
    const exported = await exportData(source);
    expect(Object.keys(exported.tables)).not.toContain('totals');
    expect(Object.keys(exported.tables)).not.toContain('countedOnce');

    const target = freshDb();
    await target.totals.put(today);
    await target.countedOnce.put(once);
    await importData(target, asFile(exported));
    expect(await target.totals.count()).toBe(0);
    expect(await target.countedOnce.count()).toBe(0);
  });

  it('leaves out the reports this browser sent, and a restore keeps them, as they were sent', async () => {
    const sent = {
      sentAt: Date.UTC(2026, 11, 14, 9),
      report: { version: '0.1.0', browser: 'chrome', os: 'mac', counts: { offers: 1 } },
    };
    const source = freshDb();
    await source.sentReports.put(sent);
    const exported = await exportData(source);
    expect(Object.keys(exported.tables)).not.toContain('sentReports');

    const target = freshDb();
    await target.sentReports.put(sent);
    await importData(target, asFile(exported));
    expect(await target.sentReports.toArray()).toEqual([sent]);
  });

  it('leaves the job board’s files here, which are the same for everyone', async () => {
    const files: KeptShelves[] = [
      { name: 'SE-0123456789ab.json.gz', bytes: new Uint8Array([31, 139, 8]) },
      { name: 'index.json', at: 7, shelves: {}, coming: [] },
    ];
    const places: KeptBoard = { name: 'jobs by place', at: 7, jobs: 1, places: { SE: 1 } };
    const target = freshDb();
    await target.shelves.bulkPut(files);
    await target.board.bulkPut([places, { name: LIST_AS_LEFT } as KeptAsLeft]);

    await importData(target, asFile(await exportData(freshDb())));
    expect(await target.shelves.toArray()).toEqual(files);
    // How the last person left the list of them goes, with their profile's fits in it.
    expect(await target.board.toArray()).toEqual([places]);
  });

  it('keeps the posting of a job saved from a page, as nothing fetches it again', async () => {
    const source = freshDb();
    await seed(source);
    const fromFeed = {
      jobId: 'job-1',
      from: 'lever|harbour-ferries/7c1',
      stamp: '0'.repeat(64),
      parts: [{ headings: [], lines: ['Tidal modelling'] }],
    };
    const saved = {
      jobId: 'job-2',
      from: 'page|https://careers.northwind.example/jobs/fleet-planner',
      stamp: '1'.repeat(64),
      parts: [{ headings: [], lines: ['Plan the routes.'] }],
    };
    await source.postings.bulkPut([fromFeed, saved]);

    const exported = await exportData(source);
    expect(exported.tables['postings']).toEqual([saved]);

    const target = freshDb();
    await importData(target, asFile(exported));
    expect(await target.postings.toArray()).toEqual([saved]);
  });

  it('replaces what was there before', async () => {
    const source = freshDb();
    await seed(source);
    const target = freshDb();
    await new ProfilesRepository(target).create({ name: 'Old profile' });
    await importData(target, asFile(await exportData(source)));
    expect((await target.profiles.toArray()).map((profile) => profile.name)).toEqual([
      'Product designer',
    ]);
  });

  it('imports a file from an older version of the database', async () => {
    const source = freshDb();
    await seed(source);
    const file = asFile(await exportData(source)) as { schemaVersion: number; tables: object };
    // Version 2 had neither saved answers nor the usage log, and kept no files, jobs, records,
    // queue, changed drafts, letters or interviews.
    const {
      bank: _bank,
      usage: _usage,
      files: _files,
      jobs: _jobs,
      records: _records,
      queue: _queue,
      changes: _changes,
      letters: _letters,
      interviews: _interviews,
      ...tables
    } = file.tables as Record<string, unknown>;
    const older = { ...file, schemaVersion: 2, tables };
    const target = freshDb();
    await expect(importData(target, older)).resolves.toEqual({
      settings: 1,
      profiles: 1,
      bank: 0,
      files: 0,
      jobs: 0,
      records: 0,
      queue: 0,
      usage: 0,
      changes: 0,
      letters: 0,
      interviews: 0,
      postings: 0,
      reads: 0,
      tailorings: 0,
      totals: 0,
      countedOnce: 0,
    });
  });

  it("puts an older file's saved answers in the answer bank", async () => {
    const source = freshDb();
    await seed(source);
    const file = asFile(await exportData(source)) as { schemaVersion: number; tables: object };
    const {
      bank: _bank,
      files: _files,
      jobs: _jobs,
      records: _records,
      queue: _queue,
      changes: _changes,
      letters: _letters,
      interviews: _interviews,
      ...tables
    } = file.tables as Record<string, unknown>;
    // Version 4 kept saved answers in a table of their own, and no files, jobs, records, queue,
    // changed drafts, letters or interviews.
    const answers = [
      {
        id: 'a1',
        createdAt: 1,
        updatedAt: 2,
        profileId: null,
        question: 'Will you need visa sponsorship?',
        answer: 'No',
        category: 'visa-sponsorship',
        origin: 'user',
        useCount: 3,
        lastUsedAt: 2,
      },
    ];
    const target = freshDb();
    await importData(target, { ...file, schemaVersion: 4, tables: { ...tables, answers } });

    expect(await target.bank.toArray()).toMatchObject([
      {
        id: 'a1',
        shelf: 'answers',
        question: 'Will you need visa sponsorship?',
        words: 'No',
        category: 'visa-sponsorship',
      },
    ]);
  });

  it("drops settings fillfree no longer has or can't read, instead of refusing the file", async () => {
    const source = freshDb();
    await seed(source);
    await source.settings.bulkPut([
      { key: 'retiredSetting', value: true },
      { key: 'theme', value: 'sepia' },
    ]);
    const target = freshDb();
    await expect(importData(target, asFile(await exportData(source)))).resolves.toMatchObject({
      settings: 0,
      profiles: 1,
    });
  });

  it('reports a failing upgrade as an import problem', async () => {
    const source = freshDb();
    await seed(source);
    const failing = [
      ...MIGRATIONS,
      {
        version: CURRENT_SCHEMA_VERSION + 1,
        stores: {},
        upgrade: () => {
          throw new Error('cannot upgrade this');
        },
      },
    ];
    const target = freshDb();
    const error: unknown = await importData(target, asFile(await exportData(source)), {
      migrations: failing,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ImportError);
    expect(error).toMatchObject({ problem: 'invalid' });
  });

  describe('refuses, and changes nothing, when', () => {
    async function expectRefused(input: unknown, problem: ImportError['problem']) {
      const target = freshDb();
      await new ProfilesRepository(target).create({ name: 'Keep me' });
      const error: unknown = await importData(target, input).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ImportError);
      expect(error).toMatchObject({ problem });
      expect((await target.profiles.toArray()).map((profile) => profile.name)).toEqual(['Keep me']);
    }

    it('the file is not a fillfree export', async () => {
      await expectRefused({ hello: 'world' }, 'not-fillfree');
    });

    it('the file comes from a newer fillfree', async () => {
      const source = freshDb();
      const file = asFile(await exportData(source)) as object;
      await expectRefused({ ...file, schemaVersion: CURRENT_SCHEMA_VERSION + 1 }, 'newer');
    });

    it('a record is not valid', async () => {
      const source = freshDb();
      const { id } = await seed(source);
      const file = asFile(await exportData(source)) as { tables: { profiles: object[] } };
      file.tables.profiles = [{ ...file.tables.profiles[0], id, name: '' }];
      await expectRefused(file, 'invalid');
    });

    it('it has a table fillfree does not know', async () => {
      const source = freshDb();
      const file = asFile(await exportData(source)) as { tables: object };
      await expectRefused({ ...file, tables: { ...file.tables, spaceships: [{}] } }, 'invalid');
    });

    it.each([
      ['stops the write', writesStopWith],
      ['fails it', requestsFailWith],
    ])('the computer has no room for it, and says so, where the browser %s', async (_, fails) => {
      const source = freshDb();
      await seed(source);
      const file = asFile(await exportData(source));
      const target = freshDb();
      await new ProfilesRepository(target).create({ name: 'Keep me' });

      const back = fails('QuotaExceededError');
      await expect(importData(target, file)).rejects.toThrow(ImportError);
      await vi.waitFor(() => {
        expect(room.isFull()).toBe(true);
      });
      back();
      expect((await target.profiles.toArray()).map(({ name }) => name)).toEqual(['Keep me']);

      await importData(target, file);
      await vi.waitFor(() => {
        expect(room.isFull()).toBe(false);
      });
    });
  });
});

describe('reading a file as a backup', () => {
  it('reads back what a backup file holds, and changes nothing stored', async () => {
    const db = freshDb();
    await seed(db);
    const made = await exportData(db);
    const file = new File([JSON.stringify(made)], 'fillfree-backup.json');

    expect(await readBackup(file)).toEqual(made);
    expect(await exportData(db, new Date(made.exportedAt))).toEqual(made);
  });

  it('says a file isn’t a backup when it isn’t JSON, or isn’t in an export’s shape', async () => {
    for (const text of ['not json', '{"format":"something else"}', '[]', 'null']) {
      const failure = await readBackup(new File([text], 'notes.txt')).catch(
        (error: unknown) => error,
      );
      expect(failure).toBeInstanceOf(ImportError);
      expect((failure as ImportError).problem).toBe('not-fillfree');
    }
  });
});
