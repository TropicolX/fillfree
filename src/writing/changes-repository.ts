import type { AppDb } from '../storage/db';
import { EntityRepository, type RepositoryOptions } from '../storage/entity-repository';
import { DraftChange, onSameKind, type KindOfQuestion, type NewDraftChange } from './draft-change';

/**
 * The drafts they changed (DESIGN 6, "Their changes teach it"), kept apart from the bank's
 * shelves: a change says how they write, never what's true about them, so it's never offered as
 * an answer or a story.
 */
export class ChangesRepository extends EntityRepository<DraftChange, NewDraftChange> {
  constructor(db: AppDb, options?: RepositoryOptions) {
    super(db.changes, DraftChange, options);
  }

  /** Every change kept under the profile in use, newest first: their writing, for the voice. */
  async under(profileId: string | null): Promise<DraftChange[]> {
    return (await this.list()).filter((change) => change.profileId === profileId);
  }

  /** Their changes on the same kind of question as one, under the profile in use, newest first. */
  async like(question: KindOfQuestion, profileId: string | null): Promise<DraftChange[]> {
    return (await this.under(profileId)).filter((change) => onSameKind(change, question));
  }

  /**
   * Keeps what they've made of a job's letter, one change a letter, in place of the one before;
   * none forgets it, as a letter back as it was written says nothing of how they write.
   */
  keepLetter(jobId: string, profileId: string, change: NewDraftChange | undefined): Promise<void> {
    const id = `letter ${jobId} ${profileId}`;
    return this.table.db.transaction('rw', this.table, async () => {
      if (change === undefined) {
        await this.table.delete(id);
        return;
      }
      const was = await this.table.get(id);
      const at = Math.max(this.now(), was?.updatedAt ?? 0);
      await this.table.put(
        DraftChange.parse({ ...change, id, createdAt: was?.createdAt ?? at, updatedAt: at }),
      );
    });
  }

  /** Forgets every change (DESIGN 7's "Forget them"), giving back what it forgot, for "Undo". */
  forget(): Promise<DraftChange[]> {
    return this.table.db.transaction('rw', this.table, async () => {
      const forgotten = await this.list();
      await this.table.clear();
      return forgotten;
    });
  }

  /** Puts back what "Forget them" forgot, as it was. */
  async putBack(changes: readonly DraftChange[]): Promise<void> {
    await this.table.bulkPut(changes.map((change) => DraftChange.parse(change)));
  }
}
