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
