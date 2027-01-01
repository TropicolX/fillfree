import { Dexie, type Table } from 'dexie';
import type { UsageEntry } from '../ai/usage-log';
import type { BankEntry } from '../bank/entry';
import type { KeptFile } from '../files/kept-file';
import type { KeptBoard } from '../job-board/kept';
import type { KeptShelves } from '../job-board/kept-shelves';
import type { KeptAsLeft } from '../job-board/list-as-left';
import type { KeptStartupJob } from '../job-board/startup-jobs';
import type { Job } from '../jobs/job';
import type { KeptRead } from '../jobs/fit/kept-reads';
import type { KeptPosting } from '../jobs/postings';
import type { KeptLetter } from '../letters/kept-letters';
import type { KeptInterview } from '../calendars/kept-interviews';
import type { Profile } from '../profiles/profile';
import type { QueueItem } from '../queue/item';
import type { KeptTailoring } from '../tailoring/kept-tailorings';
import type { SentReport } from '../totals/send';
import type { CountedOnce, DayTotals } from '../totals/totals';
import type { ApplicationRecord } from '../tracker/record';
import type { DraftChange } from '../writing/draft-change';
import { room } from './room';
import { applyMigrations, MIGRATIONS, type Migration } from './migrations';

/** The one IndexedDB database every extension page and the background share. */
export const DB_NAME = 'fillfree';

export interface SettingRow {
  key: string;
  value: unknown;
}

export class AppDb extends Dexie {
  // `declare` rather than a field: a class field would overwrite the table Dexie attaches in super().
  declare settings: Table<SettingRow, string>;
  declare profiles: Table<Profile, string>;
  declare bank: Table<BankEntry, string>;
  declare files: Table<KeptFile, string>;
  declare jobs: Table<Job, string>;
  declare postings: Table<KeptPosting, string>;
  declare board: Table<KeptBoard | KeptAsLeft, string>;
  declare shelves: Table<KeptShelves, string>;
  declare startupJobs: Table<KeptStartupJob, string>;
  declare reads: Table<KeptRead, string>;
  declare tailorings: Table<KeptTailoring, string>;
  declare letters: Table<KeptLetter, string>;
  declare interviews: Table<KeptInterview, string>;
  declare records: Table<ApplicationRecord, string>;
  declare queue: Table<QueueItem, string>;
  declare changes: Table<DraftChange, string>;
  declare totals: Table<DayTotals, string>;
  declare countedOnce: Table<CountedOnce, string>;
  declare sentReports: Table<SentReport, number>;
  // Rows go in without `seq`; the database assigns it.
  declare usage: Table<UsageEntry, number, Omit<UsageEntry, 'seq'>>;

  constructor(name: string = DB_NAME, migrations: readonly Migration[] = MIGRATIONS) {
    super(name);
    applyMigrations(this, migrations);
  }
}

let shared: AppDb | undefined;

/** The database for this extension context, opened on first use. */
export function getDb(): AppDb {
  if (shared === undefined) {
    shared = new AppDb();
    room.watch(shared);
  }
  return shared;
}
