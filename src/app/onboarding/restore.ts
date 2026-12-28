import type { Shelf } from '../../bank/entry';
import { importData, ImportError, readBackup } from '../../storage/backup';
import type { AppDb } from '../../storage/db';
import { ERRORS } from '../../errors/errors';

/**
 * Why a backup wasn't restored, said on the welcome, all in lower case as its words are, with the
 * error's code where it's one: a file that isn't a backup, or is from a newer fillfree, is theirs
 * to change, and has none.
 */
export class RefusedBackup extends Error {
  override name = 'RefusedBackup';
  readonly code: string | undefined;
  constructor({ words, code }: { words: string; code?: string }) {
    super(words);
    this.code = code;
  }
}

/** What the person is told when a backup can't be restored, in fillfree's voice. */
const REFUSED: Record<ImportError['problem'], { words: string; code?: string }> = {
  'not-fillfree': { words: 'that file isn’t a fillfree backup. nothing changed.' },
  newer: { words: 'that backup comes from a newer fillfree. update fillfree, then try again.' },
  invalid: { ...ERRORS.backupRead, words: ERRORS.backupRead.words.toLowerCase() },
};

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
 * or changes nothing and throws with what to tell the person. Gives what's here now it has.
 */
export async function restoreBackup(db: AppDb, file: File): Promise<Restored> {
  try {
    await importData(db, await readBackup(file));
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
