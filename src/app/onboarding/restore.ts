import type { Shelf } from '../../bank/entry';
import { figure } from '../../lib/written-in';
import { type Importing, importData, ImportError, readBackup } from '../../storage/backup';
import type { AppDb } from '../../storage/db';
import { ERRORS } from '../../errors/errors';
import type { Profile } from '../../profiles/profile';

interface Refusal {
  words: string;
  code?: string;
  isNewer?: boolean;
}

/**
 * Why a backup wasn't restored, said on the welcome, all in lower case as its words are, with the
 * error's code where it's one: a file that isn't a backup, or is from a newer fillfree, is theirs
 * to change, and has none.
 */
export class RefusedBackup extends Error {
  override name = 'RefusedBackup';
  readonly code: string | undefined;
  /** It's from a newer fillfree than this, so updating is what would open it. */
  readonly isNewer: boolean;
  constructor({ words, code, isNewer = false }: Refusal) {
    super(words);
    this.code = code;
    this.isNewer = isNewer;
  }
}

/** What the person is told when a backup can't be restored, in fillfree's voice. */
const REFUSED: Record<ImportError['problem'], Refusal> = {
  'not-fillfree': {
    words: 'That file isn’t a fillfree backup. Nothing on this device has changed.',
  },
  newer: {
    words:
      'It comes from a newer fillfree than this one. Update fillfree, then try it again. Nothing on this device has changed.',
    isNewer: true,
  },
  invalid: {
    ...ERRORS.backupRead,
    words: 'It may be damaged. Nothing on this device has changed.',
  },
};

/** How far a restore is, for the screen that shows it. */
export interface Restoring {
  /** How much is back, 0 to 1. */
  done: number;
  /** What's coming back now: "38 applications". */
  part: string;
  /** Their profile, once it's the one coming, for their own sheet. */
  profile?: Profile | undefined;
}

const count = (rows: number, one: string, more = `${one}s`) =>
  `${figure(rows)} ${rows === 1 ? one : more}`;

/** What each part of a backup is called as it comes back; the small ones go without a word. */
const PARTS: Readonly<Record<string, (rows: number) => string>> = {
  profiles: (rows) => (rows === 1 ? 'Your profile' : `Your ${figure(rows)} profiles`),
  bank: (rows) => count(rows, 'answer and story', 'answers and stories'),
  records: (rows) => count(rows, 'application'),
  interviews: (rows) => count(rows, 'interview'),
  files: (rows) => count(rows, 'file'),
  letters: (rows) => count(rows, 'letter'),
  jobs: (rows) => count(rows, 'job'),
};

/** A backup's own profile for forms, as its sheet shows it. */
function profileOf({ settings = [], profiles = [] }: Importing['every']): Profile | undefined {
  const inUse = (settings as readonly { key: string; value: unknown }[]).find(
    ({ key }) => key === 'profileInUse',
  )?.value;
  return (profiles as readonly Profile[]).find(({ id }) => id === inUse);
}

/** How many of each a restore brought back, for the screen that says so. */
export interface Restored {
  applications: number;
  answers: number;
  stories: number;
  documents: number;
  jobs: number;
}

/**
 * Restores a backup file from the welcome's "restore a backup" (SPEC 4.1), replacing what's stored,
 * or changes nothing and throws with what to tell the person. Gives what's here now it has. `tell`
 * hears each part as it's put back.
 */
export async function restoreBackup(
  db: AppDb,
  file: File,
  tell?: (now: Restoring) => void,
): Promise<Restored> {
  let now: Restoring | undefined;
  try {
    await importData(db, await readBackup(file), {
      tell: ({ table, rows, done, every }) => {
        const part = PARTS[table]?.(rows.length) ?? now?.part;
        if (part === undefined) return;
        const profile = now?.profile ?? (table === 'profiles' ? profileOf(every) : undefined);
        now = { done, part, ...(profile !== undefined && { profile }) };
        tell?.(now);
      },
    });
  } catch (error) {
    throw new RefusedBackup(
      error instanceof ImportError ? REFUSED[error.problem] : REFUSED.invalid,
    );
  }
  const onShelves = (...shelves: Shelf[]) => db.bank.where('shelf').anyOf(shelves).count();
  const [applications, answers, stories, documents, jobs] = await Promise.all([
    db.records.count(),
    onShelves('answers', 'why'),
    onShelves('stories'),
    db.files.count(),
    db.jobs.count(),
  ]);
  return { applications, answers, stories, documents, jobs };
}
