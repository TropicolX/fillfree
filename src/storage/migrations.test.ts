import 'fake-indexeddb/auto';
import { Dexie, type Table } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { STARTER_EMPLOYERS } from '../feed/starter';
import { AppDb } from './db';
import { applyMigrations, MIGRATIONS, type Migration } from './migrations';

/** The version a database opens at today. */
const LATEST = MIGRATIONS.at(-1)?.version;

interface Note {
  id: string;
  text: string;
  title?: string;
}

class NotesDb extends Dexie {
  declare notes: Table<Note, string>;
  constructor(name: string, migrations: readonly Migration[]) {
    super(name);
    applyMigrations(this, migrations);
  }
}

const V1: Migration = { version: 1, stores: { notes: 'id' } };
const V2: Migration = {
  version: 2,
  stores: { notes: 'id, title' },
  upgrade: (tx) =>
    tx
      .table<Note, string>('notes')
      .toCollection()
      .modify((note) => {
        note.title = note.text.split('\n')[0] ?? '';
      }),
};

const opened: Dexie[] = [];
function track<T extends Dexie>(db: T): T {
  opened.push(db);
  return db;
}
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

describe('applyMigrations', () => {
  it('refuses versions out of order', () => {
    expect(() => new NotesDb(crypto.randomUUID(), [V2, V1])).toThrow(/increasing order/);
    expect(() => new NotesDb(crypto.randomUUID(), [V1, V1])).toThrow(/increasing order/);
  });

  it('upgrades an older database once and keeps its data', async () => {
    const name = crypto.randomUUID();
    const old = new NotesDb(name, [V1]);
    await old.notes.put({ id: 'n1', text: 'Follow up with Fernway\nAsk about the timeline' });
    old.close();

    const upgraded = track(new NotesDb(name, [V1, V2]));
    expect(await upgraded.notes.get('n1')).toEqual({
      id: 'n1',
      text: 'Follow up with Fernway\nAsk about the timeline',
      title: 'Follow up with Fernway',
    });
    expect(await upgraded.notes.where('title').equals('Follow up with Fernway').count()).toBe(1);
    expect(upgraded.verno).toBe(2);
  });

  it('creates a new database at the latest version without running old upgrades', async () => {
    let ran = 0;
    const counted: Migration = {
      ...V2,
      upgrade: () => {
        ran++;
      },
    };
    const fresh = track(new NotesDb(crypto.randomUUID(), [V1, counted]));
    await fresh.open();
    expect(fresh.verno).toBe(2);
    expect(ran).toBe(0);
  });
});

describe('AppDb', () => {
  it('gives each bank entry kept before version 14 no people yet, and keeps any it has', async () => {
    const name = crypto.randomUUID();
    const v13 = new AppDb(name, MIGRATIONS.slice(0, 13));
    const kept = { id: 's1', createdAt: 1, updatedAt: 1, shelf: 'stories', words: 'I ran it.' };
    await v13
      .table('bank')
      .bulkAdd([kept, { ...kept, id: 's2', people: [{ name: 'Tunde', as: 'a colleague' }] }]);
    v13.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(await upgraded.bank.get('s1')).toEqual({ ...kept, people: [], exactFigures: false });
    expect((await upgraded.bank.get('s2'))?.people).toEqual([{ name: 'Tunde', as: 'a colleague' }]);
  });

  it('sends the sums of each bank entry kept before version 15 by how big they are', async () => {
    const name = crypto.randomUUID();
    const v14 = new AppDb(name, MIGRATIONS.slice(0, 14));
    const kept = { id: 's1', createdAt: 1, updatedAt: 1, shelf: 'stories', words: 'I saved £30k.' };
    await v14.table('bank').bulkAdd([kept, { ...kept, id: 's2', exactFigures: true }]);
    v14.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect((await upgraded.bank.get('s1'))?.exactFigures).toBe(false);
    expect((await upgraded.bank.get('s2'))?.exactFigures).toBe(true);
  });

  it('marks no company on each saved answer kept before version 16, and leaves the rest', async () => {
    const name = crypto.randomUUID();
    const v15 = new AppDb(name, MIGRATIONS.slice(0, 15));
    const kept = { id: 'a1', createdAt: 1, updatedAt: 1, shelf: 'answers', words: 'The tides.' };
    await v15
      .table('bank')
      .bulkAdd([
        kept,
        { ...kept, id: 'a2', company: 'Harbour Ferries' },
        { ...kept, id: 's1', shelf: 'stories' },
      ]);
    v15.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(await upgraded.bank.get('a1')).toEqual({ ...kept, company: null });
    expect(await upgraded.bank.get('a2')).toMatchObject({ company: 'Harbour Ferries' });
    expect(await upgraded.bank.get('s1')).not.toHaveProperty('company');
  });

  it('keeps the profile the last resume went into as the one in use, from version 17', async () => {
    const name = crypto.randomUUID();
    const v16 = new AppDb(name, MIGRATIONS.slice(0, 16));
    await v16.table('settings').add({ key: 'resumeImport', value: { profileId: 'p1' } });
    v16.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(await upgraded.settings.get('profileInUse')).toEqual({
      key: 'profileInUse',
      value: 'p1',
    });
  });

  it('gives each record kept before version 22 no moves, and keeps one that has them', async () => {
    const name = crypto.randomUUID();
    const v21 = new AppDb(name, MIGRATIONS.slice(0, 21));
    const record = {
      id: 'r1',
      createdAt: 1,
      updatedAt: 1,
      address: 'https://jobs.lever.co/northwind/1/apply',
      title: 'Fleet Planner',
      stage: 'applied',
      by: 'agent',
      documents: [],
      answers: [],
    };
    await v21.table('records').bulkAdd([
      record,
      {
        ...record,
        id: 'r2',
        address: 'https://jobs.lever.co/northwind/2/apply',
        moves: [{ to: 'applied', at: 3 }],
      },
    ]);
    v21.close();

    const upgraded = track(new AppDb(name, MIGRATIONS.slice(0, 22)));
    await upgraded.open();

    expect(await upgraded.records.get('r1')).toEqual({ ...record, moves: [] });
    expect((await upgraded.records.get('r2'))?.moves).toEqual([{ to: 'applied', at: 3 }]);
  });

  it('gives each record kept before version 23 no note, steps or contacts, and keeps those it has', async () => {
    const name = crypto.randomUUID();
    const v22 = new AppDb(name, MIGRATIONS.slice(0, 22));
    const record = {
      id: 'r1',
      createdAt: 1,
      updatedAt: 1,
      address: 'https://jobs.lever.co/northwind/1/apply',
      title: 'Fleet Planner',
      stage: 'applied',
      moves: [],
      by: 'agent',
      documents: [],
      answers: [],
    };
    const theirs = {
      notes: 'Call back on Tuesday.',
      steps: [{ id: 's1', words: 'Send the references', at: 2 }],
      contacts: [{ id: 'c1', name: 'Ada Okafor' }],
    };
    await v22
      .table('records')
      .bulkAdd([
        record,
        { ...record, id: 'r2', address: 'https://jobs.lever.co/northwind/2/apply', ...theirs },
      ]);
    v22.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(await upgraded.records.get('r1')).toEqual({
      ...record,
      notes: '',
      steps: [],
      contacts: [],
    });
    expect(await upgraded.records.get('r2')).toMatchObject(theirs);
  });

  it('leaves the profile in use unset where no resume was read', async () => {
    const name = crypto.randomUUID();
    const v16 = new AppDb(name, MIGRATIONS.slice(0, 16));
    await v16.open();
    v16.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(await upgraded.settings.get('profileInUse')).toBeUndefined();
  });

  it('opens with the current schema', async () => {
    const db = track(new AppDb(crypto.randomUUID()));
    await db.open();
    expect(db.tables.map((table) => table.name).sort()).toEqual([
      'bank',
      'board',
      'changes',
      'countedOnce',
      'files',
      'interviews',
      'jobs',
      'letters',
      'postings',
      'profiles',
      'queue',
      'reads',
      'records',
      'sentReports',
      'settings',
      'shelves',
      'startupJobs',
      'tailorings',
      'totals',
      'usage',
    ]);
  });

  it('gains the table of kept files on upgrade, with everything else as it was', async () => {
    const name = crypto.randomUUID();
    const v6 = new AppDb(name, MIGRATIONS.slice(0, 6));
    await v6.table('settings').put({ key: 'theme', value: 'dark' });
    expect(v6.tables.map((table) => table.name)).not.toContain('files');
    v6.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(upgraded.verno).toBe(LATEST);
    expect(await upgraded.files.count()).toBe(0);
    expect(await upgraded.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
  });

  it("gains the table of each job's posting on upgrade, with everything else as it was", async () => {
    const name = crypto.randomUUID();
    const v17 = new AppDb(name, MIGRATIONS.slice(0, 17));
    await v17.table('settings').put({ key: 'theme', value: 'dark' });
    expect(v17.tables.map((table) => table.name)).not.toContain('postings');
    v17.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(upgraded.verno).toBe(LATEST);
    expect(await upgraded.postings.count()).toBe(0);
    expect(await upgraded.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
  });

  it('gains the table of closer reads on upgrade, with everything else as it was', async () => {
    const name = crypto.randomUUID();
    const v18 = new AppDb(name, MIGRATIONS.slice(0, 18));
    await v18.table('settings').put({ key: 'theme', value: 'dark' });
    expect(v18.tables.map((table) => table.name)).not.toContain('reads');
    v18.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(upgraded.verno).toBe(LATEST);
    expect(await upgraded.reads.count()).toBe(0);
    expect(await upgraded.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
  });

  it('gains the table of tailorings on upgrade, with everything else as it was', async () => {
    const name = crypto.randomUUID();
    const v19 = new AppDb(name, MIGRATIONS.slice(0, 19));
    await v19.table('settings').put({ key: 'theme', value: 'dark' });
    expect(v19.tables.map((table) => table.name)).not.toContain('tailorings');
    v19.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(upgraded.verno).toBe(LATEST);
    expect(await upgraded.tailorings.count()).toBe(0);
    expect(await upgraded.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
  });

  it('gains the table of cover letters on upgrade, with everything else as it was', async () => {
    const name = crypto.randomUUID();
    const v20 = new AppDb(name, MIGRATIONS.slice(0, 20));
    await v20.table('settings').put({ key: 'theme', value: 'dark' });
    expect(v20.tables.map((table) => table.name)).not.toContain('letters');
    v20.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(upgraded.verno).toBe(LATEST);
    expect(await upgraded.letters.count()).toBe(0);
    expect(await upgraded.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
  });

  it('gains the table of interviews on upgrade, with everything else as it was', async () => {
    const name = crypto.randomUUID();
    const v23 = new AppDb(name, MIGRATIONS.slice(0, 23));
    await v23.table('settings').put({ key: 'theme', value: 'dark' });
    expect(v23.tables.map((table) => table.name)).not.toContain('interviews');
    v23.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(upgraded.verno).toBe(LATEST);
    expect(await upgraded.interviews.count()).toBe(0);
    expect(await upgraded.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
  });

  it('gains the table of jobs on upgrade, with everything else as it was', async () => {
    const name = crypto.randomUUID();
    const v7 = new AppDb(name, MIGRATIONS.slice(0, 7));
    await v7.table('settings').put({ key: 'theme', value: 'dark' });
    expect(v7.tables.map((table) => table.name)).not.toContain('jobs');
    v7.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(upgraded.verno).toBe(LATEST);
    expect(await upgraded.jobs.count()).toBe(0);
    expect(await upgraded.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
  });

  it('gives each job kept before version 10 its listing and its key for the same job elsewhere', async () => {
    const name = crypto.randomUUID();
    const v9 = new AppDb(name, MIGRATIONS.slice(0, 9));
    await v9.table('jobs').add({
      id: 'j1',
      createdAt: 1,
      updatedAt: 1,
      source: 'remote-harbour',
      sourceId: 'rh-90412',
      title: 'Sr. Fleet Planner (Remote)',
      company: 'Northwind Freight, Inc.',
      place: 'Ystad, Sweden',
      listing: 'https://remote-harbour.example/jobs/rh-90412',
      application: { state: 'unknown' },
    });
    v9.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(await upgraded.jobs.get('j1')).toMatchObject({
      alsoOn: [],
      listed: ['remote-harbour|rh-90412'],
      match: 'northwind freight|senior fleet planner',
    });
    expect(await upgraded.jobs.where('listed').equals('remote-harbour|rh-90412').count()).toBe(1);
  });

  it('finds the jobs kept since a moment by when each was first kept, from version 11', async () => {
    const name = crypto.randomUUID();
    const v10 = new AppDb(name, MIGRATIONS.slice(0, 10));
    await v10.table('jobs').add({
      id: 'j1',
      createdAt: 5,
      updatedAt: 5,
      source: 'remote-harbour',
      sourceId: 'rh-1',
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      place: '',
      listing: 'https://remote-harbour.example/jobs/rh-1',
      application: { state: 'unknown' },
      alsoOn: [],
      listed: ['remote-harbour|rh-1'],
      match: 'northwind freight|fleet planner',
    });
    v10.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(await upgraded.jobs.where('createdAt').above(4).count()).toBe(1);
    expect(await upgraded.jobs.where('createdAt').above(5).count()).toBe(0);
  });

  it('gains the agent’s queue on upgrade, with everything else as it was', async () => {
    const name = crypto.randomUUID();
    const v11 = new AppDb(name, MIGRATIONS.slice(0, 11));
    await v11.table('settings').put({ key: 'theme', value: 'dark' });
    expect(v11.tables.map((table) => table.name)).not.toContain('queue');
    v11.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(upgraded.verno).toBe(LATEST);
    expect(await upgraded.queue.count()).toBe(0);
    expect(await upgraded.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
  });

  it('gains the drafts they changed on upgrade, with everything else as it was', async () => {
    const name = crypto.randomUUID();
    const v12 = new AppDb(name, MIGRATIONS.slice(0, 12));
    await v12.table('settings').put({ key: 'theme', value: 'dark' });
    expect(v12.tables.map((table) => table.name)).not.toContain('changes');
    v12.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(upgraded.verno).toBe(LATEST);
    expect(await upgraded.changes.count()).toBe(0);
    expect(await upgraded.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
  });

  it('gains the table of the tracker’s records on upgrade, with everything else as it was', async () => {
    const name = crypto.randomUUID();
    const v8 = new AppDb(name, MIGRATIONS.slice(0, 8));
    await v8.table('settings').put({ key: 'theme', value: 'dark' });
    expect(v8.tables.map((table) => table.name)).not.toContain('records');
    v8.close();

    const upgraded = track(new AppDb(name));
    await upgraded.open();

    expect(upgraded.verno).toBe(LATEST);
    expect(await upgraded.records.count()).toBe(0);
    expect(await upgraded.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
  });

  it('names an application kept from its page by its job, not one they named', async () => {
    const name = crypto.randomUUID();
    const v27 = new AppDb(name, MIGRATIONS.slice(0, 27));
    const page = 'https://job-boards.greenhouse.io/practicestudio/jobs/';
    const title = 'Job Application for Harbour Pilot at Practice Studio';
    const kept = [
      { id: 'panel', address: `${page}1`, title, by: 'panel' },
      { id: 'known', address: `${page}2`, title, company: 'Practice Studio Ltd' },
      { id: 'saved', address: `${page}3`, title: 'Harbour Pilot', company: 'Practice Studio' },
      { id: 'hand', address: `${page}4`, title, byHand: { stage: 'applied' } },
      { id: 'sheet', address: `${page}5`, title, imported: { stage: 'applied' } },
      { id: 'away', title },
      { id: 'feed', address: `${page}6`, title: `${title} Ltd`, jobId: 'job-1' },
      { id: 'filled', address: `${page}7`, title, jobId: 'job-1' },
      { id: 'elsewhere', address: 'https://harbour.example/pilot', title: 'Harbour Pilot' },
    ];
    await v27.table('jobs').put({ id: 'job-1', title: `${title} Ltd` });
    await v27.table('records').bulkPut(kept.map((each) => ({ ...each, updatedAt: 1 })));
    v27.close();

    const upgraded = track(new AppDb(name));
    const named = Object.fromEntries(
      (await upgraded.records.toArray()).map((record) => [record.id, record]),
    );

    expect(upgraded.verno).toBe(LATEST);
    const job = { title: 'Harbour Pilot', company: 'Practice Studio' };
    expect(named['panel']).toEqual({ ...kept[0], ...job, updatedAt: 1 });
    expect(named['known']).toMatchObject({ title: job.title, company: 'Practice Studio Ltd' });
    expect(named['saved']).toMatchObject(job);
    // Saved from the feed, under its job's own title, until its page's took its place.
    expect(named['feed']).toEqual({ ...kept[6], updatedAt: 1 });
    expect(named['filled']).toMatchObject(job);
    // Where the title says no company, it has none, not an empty one.
    expect(named['elsewhere']).toStrictEqual({ ...kept[8], updatedAt: 1 });
    for (const id of ['hand', 'sheet', 'away']) {
      expect(named[id]?.title, id).toBe(title);
      expect(named[id]?.company, id).toBeUndefined();
    }
  });

  it('names an application kept from a form on Workable by its job, and leaves a name that’s right', async () => {
    const name = crypto.randomUUID();
    const v29 = new AppDb(name, MIGRATIONS.slice(0, 29));
    const page = 'https://apply.workable.com/practice-studio/j/';
    const title = 'SG - Harbour Pilot - Practice Studio - Application';
    const kept = [
      { id: 'form', address: `${page}1/apply/`, title },
      { id: 'known', address: `${page}2/apply/`, title, company: 'Practice Studio Ltd' },
      { id: 'right', address: `${page}3`, title: 'SG - Harbour Pilot', company: 'Practice Studio' },
      { id: 'hand', address: `${page}4/apply/`, title, byHand: { stage: 'applied' } },
      {
        id: 'elsewhere',
        address: 'https://practice-studio.teamtailor.com/jobs/4417702-harbour-pilot',
        title: 'Harbour Pilot - Night - Application',
      },
      // In Greek, the page's title was cut in two at the wrong dash.
      {
        id: 'in the company',
        address: `${page}5/apply/`,
        title: 'SG - Harbour Pilot',
        company: 'Practice Studio - Αίτηση',
      },
      {
        id: 'for the job',
        address: `${page}6/apply/`,
        title: 'Αίτηση',
        company: 'Πλοηγός - Practice Studio',
      },
      {
        id: 'a part of the job',
        address: `${page}7/apply/`,
        title: 'Harbour Pilot - Αθήνα - Practice Studio - Application',
        company: 'Αθήνα - Practice Studio',
      },
    ];
    await v29.table('records').bulkPut(kept.map((each) => ({ ...each, updatedAt: 1 })));
    v29.close();

    const upgraded = track(new AppDb(name));
    const named = Object.fromEntries(
      (await upgraded.records.toArray()).map((record) => [record.id, record]),
    );

    expect(upgraded.verno).toBe(LATEST);
    const job = { title: 'SG - Harbour Pilot', company: 'Practice Studio' };
    expect(named['form']).toEqual({ ...kept[0], ...job, updatedAt: 1 });
    expect(named['known']).toMatchObject({ title: job.title, company: 'Practice Studio Ltd' });
    expect(named['in the company']).toMatchObject(job);
    expect(named['for the job']).toMatchObject({ title: 'Πλοηγός', company: 'Practice Studio' });
    expect(named['a part of the job']).toMatchObject({
      title: 'Harbour Pilot - Αθήνα',
      company: 'Practice Studio',
    });
    for (const [at, id] of [
      [2, 'right'],
      [3, 'hand'],
      [4, 'elsewhere'],
    ] as const) {
      expect(named[id], id).toEqual({ ...kept[at], updatedAt: 1 });
    }
  });

  it('moves saved answers into the answer bank as they were, then drops their old table', async () => {
    const name = crypto.randomUUID();
    const v4 = new AppDb(name, MIGRATIONS.slice(0, 4));
    const saved = {
      id: 'a1',
      createdAt: 1_764_000_000_000,
      updatedAt: 1_764_000_060_000,
      profileId: 'p1',
      question: 'Expected salary',
      answer: '£85,000',
      category: 'salary',
      origin: 'learned',
      useCount: 2,
      lastUsedAt: 1_764_000_060_000,
    };
    await v4.table('answers').put(saved);
    v4.close();

    const db = track(new AppDb(name));
    expect(await db.bank.toArray()).toEqual([
      {
        id: 'a1',
        createdAt: 1_764_000_000_000,
        updatedAt: 1_764_000_060_000,
        shelf: 'answers',
        profileId: 'p1',
        question: 'Expected salary',
        words: '£85,000',
        category: 'salary',
        company: null,
        label: '',
        facts: [],
        taps: [],
        when: null,
        where: null,
        questionKinds: [],
        people: [],
        exactFigures: false,
        private: false,
        source: 'typed',
        uses: [],
      },
    ]);
    expect(db.tables.map((table) => table.name)).not.toContain('answers');
  });

  it("moves every saved answer, even one today's entry rules would refuse", async () => {
    const name = crypto.randomUUID();
    const v4 = new AppDb(name, MIGRATIONS.slice(0, 4));
    // Longer than an entry's question may be today: the upgrade must not depend on today's rules.
    const question = 'Why do you want to work here? '.repeat(40);
    await v4.table('answers').put({
      id: 'a1',
      createdAt: 1,
      updatedAt: 1,
      profileId: null,
      question,
      answer: 'The mission.',
      category: 'general',
      origin: 'user',
      useCount: 0,
      lastUsedAt: null,
    });
    v4.close();

    const db = track(new AppDb(name));
    expect((await db.bank.toArray()).map((entry) => entry.id)).toEqual(['a1']);
  });

  it('keeps only the employers they added, or all the feed read where the job board is off', async () => {
    const kelpline = { board: 'ashby', name: 'kelpline', company: 'Kelpline' };
    // One of those fillfree chose that they added again, on the board as its address was typed.
    const [first, ...others] = STARTER_EMPLOYERS;
    const all = [{ ...first, name: first?.name.toUpperCase() }, ...others, kelpline];
    const after = async (rows: Record<string, unknown>) => {
      const name = crypto.randomUUID();
      const v32 = new AppDb(name, MIGRATIONS.slice(0, 32));
      await v32.settings.bulkPut(Object.entries(rows).map(([key, value]) => ({ key, value })));
      v32.close();
      const db = track(new AppDb(name));
      return (await db.settings.get('feedEmployers'))?.value;
    };
    expect(await after({ feedEmployers: all })).toEqual([kelpline]);
    expect(await after({ feedEmployers: all, boardPlaces: ['SE'] })).toEqual([kelpline]);
    expect(await after({ feedEmployers: others })).toEqual([]);
    expect(await after({ theme: 'dark' })).toBeUndefined();
    expect(await after({ feedEmployers: all, boardPlaces: [] })).toEqual(all);
    expect(await after({ feedEmployers: [], boardPlaces: [] })).toEqual([]);
    expect(await after({ boardPlaces: [] })).toEqual(STARTER_EMPLOYERS);
    // One that can't be read doesn't stop the rest.
    expect(await after({ feedEmployers: 'Kelpline' })).toBe('Kelpline');
  });

  it('upgrades a version 1 database without losing settings', async () => {
    const name = crypto.randomUUID();
    const v1 = new AppDb(name, MIGRATIONS.slice(0, 1));
    await v1.settings.put({ key: 'theme', value: 'dark' });
    v1.close();

    const db = track(new AppDb(name));
    expect(await db.settings.get('theme')).toEqual({ key: 'theme', value: 'dark' });
    expect(await db.profiles.count()).toBe(0);
  });
});
