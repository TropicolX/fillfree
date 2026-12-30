import type { Dexie, Transaction, Version } from 'dexie';
import { postingAt } from '../boards/posting';
import { jobOfTitle, WORKABLE_FORM } from '../companies/job-named';
import { type Employer, isSameEmployer } from '../feed/employer-board';
import { STARTER_EMPLOYERS } from '../feed/starter';
import { listedKey } from '../jobs/job';
import { matchOf } from '../jobs/match';
import { invariant } from '../lib/invariant';

/**
 * One schema version. `stores` lists each table's primary key and indexes in Dexie's syntax
 * (https://dexie.org/docs/Version/Version.stores()); `null` deletes a table. `upgrade` moves existing
 * data into the new shape and runs once, inside the version change, when a user's database is older.
 */
export interface Migration {
  version: number;
  stores: Readonly<Record<string, string | null>>;
  upgrade?: Parameters<Version['upgrade']>[0];
}

/**
 * Names each application kept from its page by its job and company, as its page's title has them:
 * the one `pageTitle` finds in what was kept, or none where that's right already. A company it has
 * stays, unless it was read from that title too. Not one they added or imported, which has the
 * title they gave it, nor one saved from the feed, which has its job's own.
 */
async function nameByJob(
  tx: Transaction,
  pageTitle: (title: string, address: string, company: string) => string | undefined,
): Promise<void> {
  const jobs = new Map<unknown, unknown>();
  await tx.table('jobs').each((job: { id: unknown; title: unknown }) => {
    jobs.set(job.id, job.title);
  });
  await tx
    .table('records')
    .toCollection()
    .modify(
      (record: {
        jobId?: unknown;
        address?: unknown;
        title?: unknown;
        company?: unknown;
        byHand?: unknown;
        imported?: unknown;
      }) => {
        const { address, title, company } = record;
        if (typeof address !== 'string' || typeof title !== 'string') return;
        if (record.byHand !== undefined || record.imported !== undefined) return;
        if (record.jobId !== undefined && jobs.get(record.jobId) === title) return;
        const page = pageTitle(title, address, typeof company === 'string' ? company : '');
        if (page === undefined) return;
        const named = jobOfTitle(page, address);
        record.title = named.title;
        const itsOwn = typeof company === 'string' && !page.includes(company);
        if (named.company !== undefined && !itsOwn) record.company = named.company;
      },
    );
}

/** A saved answer as versions 3 and 4 kept it, before the answer bank. */
interface SavedAnswerRow {
  id: string;
  createdAt: number;
  updatedAt: number;
  profileId: string | null;
  question: string;
  answer: string;
  category: string;
}

/**
 * Every version fillfree's database has had, oldest first. Never edit a version that has shipped: add
 * the next one. Each change gets its own version even before release, so the upgrade path is always
 * the one real users will take.
 */
export const MIGRATIONS: readonly Migration[] = [
  { version: 1, stores: { settings: 'key' } },
  { version: 2, stores: { profiles: 'id, updatedAt' } },
  { version: 3, stores: { answers: 'id, updatedAt, category' } },
  { version: 4, stores: { usage: '++seq, at, connectionId' } },
  {
    // The answer bank (SPEC 4.14). Saved answers become its first shelf, as they were.
    version: 5,
    stores: { bank: 'id, updatedAt, shelf' },
    upgrade: async (tx) => {
      const saved = (await tx.table('answers').toArray()) as SavedAnswerRow[];
      // The entry is written out as version 5 has it, not through today's schema, so a later change
      // to entries can't change what this upgrade does. Nothing is dropped.
      await tx.table('bank').bulkAdd(
        saved.map((row) => ({
          id: row.id,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          shelf: 'answers',
          profileId: row.profileId,
          question: row.question,
          words: row.answer,
          category: row.category,
          label: '',
          facts: [],
          taps: [],
          when: null,
          where: null,
          questionKinds: [],
          private: false,
          source: 'typed',
          uses: [],
        })),
      );
    },
  },
  // Its own version, so the old table goes only once its rows are in the bank.
  { version: 6, stores: { answers: null } },
  // The files fillfree keeps to attach to applications (SPEC 4.7): a resume a profile.
  { version: 7, stores: { files: 'id, updatedAt, profileId' } },
  // The jobs fillfree knows of: a listing a source and its own name for it, kept once.
  { version: 8, stores: { jobs: 'id, updatedAt, [source+sourceId]' } },
  // The tracker's records of applications (SPEC 4.11), one an application's page: unique, so a
  // restored backup can't hold two for one page.
  { version: 9, stores: { records: 'id, updatedAt, &address' } },
  {
    // The same job from two sources kept as one: each job found by every listing
    // it's kept as, and by its key for the same job elsewhere. Both are worked out from the job
    // on every write (`Job`); here, once, for the jobs already kept, each on its one source.
    version: 10,
    stores: { jobs: 'id, updatedAt, *listed, match' },
    upgrade: async (tx) => {
      await tx
        .table('jobs')
        .toCollection()
        .modify((job: { source: string; sourceId: string; company: string; title: string }) => {
          Object.assign(job, {
            alsoOn: [],
            listed: [listedKey(job)],
            match: matchOf(job),
          });
        });
    },
  },
  // The jobs first kept since a moment, for the new-jobs count (SPEC 4.3).
  { version: 11, stores: { jobs: 'id, updatedAt, *listed, match, createdAt' } },
  // The agent's queue of applications (SPEC 4.9), by where each stands.
  { version: 12, stores: { queue: 'id, updatedAt, state, createdAt' } },
  // The drafts they changed, which teach fillfree how they write (DESIGN 6, SPEC 4.14).
  { version: 13, stores: { changes: 'id, updatedAt' } },
  {
    // Who the people in each entry's words are, as the person said (SPEC 4.14): none yet for an
    // entry kept before, as the bank's reads aren't parsed and every reader takes it as there.
    version: 14,
    stores: {},
    upgrade: async (tx) => {
      await tx
        .table('bank')
        .toCollection()
        .modify((entry: { people?: unknown }) => {
          entry.people ??= [];
        });
    },
  },
  {
    // Whether an entry's sums go to a request as told (SPEC 4.14): not for one kept before.
    version: 15,
    stores: {},
    upgrade: async (tx) => {
      await tx
        .table('bank')
        .toCollection()
        .modify((entry: { exactFigures?: unknown }) => {
          entry.exactFigures ??= false;
        });
    },
  },
  {
    // The company a saved answer names as the one it was for (SPEC 4.14): none marked on one
    // kept before, so its words are reused as they are.
    version: 16,
    stores: {},
    upgrade: async (tx) => {
      await tx
        .table('bank')
        .toCollection()
        .modify((entry: { shelf?: unknown; company?: unknown }) => {
          if (entry.shelf === 'answers') entry.company ??= null;
        });
    },
  },
  {
    // The profile forms get, a setting of its own apart from the last resume read (SPEC 4.2):
    // until now, the one that resume was read into.
    version: 17,
    stores: {},
    upgrade: async (tx) => {
      const settings = tx.table('settings');
      const read = (await settings.get('resumeImport')) as
        { value?: { profileId?: unknown } | null } | undefined;
      const profileId = read?.value?.profileId;
      if (typeof profileId === 'string' && (await settings.get('profileInUse')) === undefined) {
        await settings.put({ key: 'profileInUse', value: profileId });
      }
    },
  },
  // Each job's posting, read into parts, for its fit and its detail: none until the feed's next
  // refresh.
  { version: 18, stores: { postings: 'jobId' } },
  // Their AI's closer read of a job, by the job and the profile it read: none until one's asked.
  { version: 19, stores: { reads: 'key' } },
  // A resume tailored to a job, by the job and the profile, listed by the profile: none until one's
  // tailored.
  { version: 20, stores: { tailorings: 'key, profileId' } },
  // A cover letter for a job, by the job and the profile, listed by the profile: none until one's
  // written.
  { version: 21, stores: { letters: 'key, profileId' } },
  {
    // Each move the person makes on the tracker's board, kept on its record: none for those kept
    // before, so every record has its list.
    version: 22,
    stores: {},
    upgrade: async (tx) => {
      await tx
        .table('records')
        .toCollection()
        .modify((record: { moves?: unknown }) => {
          record.moves ??= [];
        });
    },
  },
  {
    // What the person keeps on an application's page: its note, next steps and contacts. None for
    // those kept before, so every record has them.
    version: 23,
    stores: {},
    upgrade: async (tx) => {
      await tx
        .table('records')
        .toCollection()
        .modify((record: { notes?: unknown; steps?: unknown; contacts?: unknown }) => {
          record.notes ??= '';
          record.steps ??= [];
          record.contacts ??= [];
        });
    },
  },
  // The interviews found in the person's calendars, by the event's own id, listed by the
  // application each is for and by calendar: none until a calendar is read.
  { version: 24, stores: { interviews: 'uid, recordId, calendarId' } },
  // The anonymous daily totals (SPEC 2.9), a row a day by the day in the device's own time.
  { version: 25, stores: { totals: 'day' } },
  // What the totals count once on a browser (SPEC 2.9), by its name: a setup step reached, say.
  { version: 26, stores: { countedOnce: 'name' } },
  // The reports of the totals this browser sent (SPEC 2.9), by when, kept 30 days for settings.
  { version: 27, stores: { sentReports: 'sentAt' } },
  {
    // An application kept from its page is named by its job, where it had the page's whole title,
    // "Job Application for Harbour Pilot at Practice Studio", and no company.
    version: 28,
    stores: {},
    upgrade: (tx) => nameByJob(tx, (title) => title),
  },
  // The job board's files for the places the person chose (SPEC 4.3b), and their index, by name.
  { version: 29, stores: { board: 'name' } },
  {
    // Those kept from a form on Workable had its page's whole title too, "Harbour Pilot - Practice
    // Studio - Application", or had it cut in two at the wrong dash, which a form in Greek did: its
    // last word went with the company, or was taken for the job. Only those, as a name that's right
    // already can have a dash of its own.
    version: 30,
    stores: {},
    upgrade: (tx) =>
      nameByJob(tx, (title, address, company) =>
        postingAt(address)?.board === 'workable'
          ? [title, `${title} - ${company}`, `${company} - ${title}`].find((whole) =>
              WORKABLE_FORM.test(whole.trim()),
            )
          : undefined,
      ),
  },
  // Startup Jobs' jobs in the countries they chose (SPEC 4.3b), by each one's number there.
  { version: 31, stores: { startupJobs: 'id' } },
  // The job board's jobs of every country, on their shelves (SPEC 4.3b): what's here, and each file by
  // its name.
  { version: 32, stores: { shelves: 'name' } },
  {
    // The feed no longer starts with employers of fillfree's choosing, as the job board has their
    // jobs (SPEC 4.3b), so they go from a list kept with them in it. With the board off they're
    // where the person's jobs come from, so there they become the person's own.
    version: 33,
    stores: {},
    upgrade: async (tx) => {
      const settings = tx.table<{ key: string; value: unknown }>('settings');
      const [places, employers] = await settings.bulkGet(['boardPlaces', 'feedEmployers']);
      if (Array.isArray(places?.value) && places.value.length === 0) {
        const theirs = employers ?? { key: 'feedEmployers', value: [...STARTER_EMPLOYERS] };
        await settings.put(theirs);
      } else if (Array.isArray(employers?.value)) {
        const value = (employers.value as readonly Employer[]).filter(
          (each) => !STARTER_EMPLOYERS.some((starter) => isSameEmployer(starter, each)),
        );
        await settings.put({ key: 'feedEmployers', value });
      }
    },
  },
];

/** Declares every version on `db`, oldest first. Call it in the constructor, before the db opens. */
export function applyMigrations(db: Dexie, migrations: readonly Migration[]): void {
  let previous = 0;
  for (const migration of migrations) {
    invariant(
      Number.isInteger(migration.version) && migration.version > previous,
      `Migration versions must be whole numbers in increasing order; ${migration.version} follows ${previous}`,
    );
    previous = migration.version;
    const version = db.version(migration.version).stores({ ...migration.stores });
    if (migration.upgrade) version.upgrade(migration.upgrade);
  }
}
