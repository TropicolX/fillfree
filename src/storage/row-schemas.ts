import { z } from 'zod';
import { UsageEntry } from '../ai/usage-log';
import { BankEntry } from '../bank/entry';
import { KeptFile } from '../files/kept-file';
import { KeptBoard } from '../job-board/kept';
import { KeptShelves } from '../job-board/kept-shelves';
import { KeptStartupJob } from '../job-board/startup-jobs';
import { Job } from '../jobs/job';
import { KeptRead } from '../jobs/fit/kept-reads';
import { KeptPosting } from '../jobs/postings';
import { KeptLetter } from '../letters/kept-letters';
import { KeptInterview } from '../calendars/kept-interviews';
import { Profile } from '../profiles/profile';
import { QueueItem } from '../queue/item';
import { KeptTailoring } from '../tailoring/kept-tailorings';
import { SentReport } from '../totals/send';
import { CountedOnce, DayTotals } from '../totals/totals';
import { ApplicationRecord } from '../tracker/record';
import { DraftChange } from '../writing/draft-change';
import { isValidSetting, SETTING_KEYS } from './settings';

const SettingRow = z
  .object({ key: z.enum(SETTING_KEYS), value: z.unknown() })
  .refine((row) => isValidSetting(row.key, row.value), {
    error: 'This setting has a value fillfree does not accept.',
  });

/**
 * Tables whose invalid rows are dropped on import instead of refusing the file. Settings can change
 * without a migration and read as their defaults when stale, so a user's own export may hold
 * settings fillfree no longer has; losing those is harmless.
 */
export const DROP_INVALID_ROWS: ReadonlySet<string> = new Set(['settings']);

/**
 * The current shape of a row in each table. Imports check every row against these after migrating
 * it, so a file can never put data fillfree can't read into the database. Every table needs an entry.
 */
export const ROW_SCHEMAS: Readonly<Record<string, z.ZodType>> = {
  settings: SettingRow,
  profiles: Profile,
  bank: BankEntry,
  files: KeptFile,
  jobs: Job,
  postings: KeptPosting,
  board: KeptBoard,
  shelves: KeptShelves,
  startupJobs: KeptStartupJob,
  reads: KeptRead,
  tailorings: KeptTailoring,
  letters: KeptLetter,
  interviews: KeptInterview,
  records: ApplicationRecord,
  queue: QueueItem,
  changes: DraftChange,
  usage: UsageEntry,
  totals: DayTotals,
  countedOnce: CountedOnce,
  sentReports: SentReport,
};
