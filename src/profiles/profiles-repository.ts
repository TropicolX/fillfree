import type { BankEntry } from '../bank/entry';
import { BankRepository } from '../bank/repository';
import type { KeptFile } from '../files/kept-file';
import { LIST_AS_LEFT } from '../job-board/list-as-left';
import type { KeptLetter } from '../letters/kept-letters';
import type { AppDb } from '../storage/db';
import {
  EntityRepository,
  RecordNotFoundError,
  type RepositoryOptions,
} from '../storage/entity-repository';
import { SettingsRepository } from '../storage/settings';
import type { DraftChange } from '../writing/draft-change';
import { Profile, type ProfileInput } from './profile';

/** A profile taken out, with what was kept to it alone, to put back as it was. */
export interface TakenOut {
  profile: Profile;
  /** The answer-bank entries kept to it alone. */
  entries: readonly BankEntry[];
  /** The resume file kept for it. */
  files: readonly KeptFile[];
  /** The drafts they changed under it, which say how they write there. */
  changes: readonly DraftChange[];
  /** The cover letters kept under it. */
  letters: readonly KeptLetter[];
  /**
   * Where forms got it, the one they get now: the one made most recently of the rest, or null with
   * none left. Left out where forms got another.
   */
  inUseNow?: Profile | null;
}

/** What a new profile starts from (DESIGN.md section 7, "New profile"). */
export interface NewProfile {
  name: string;
  /**
   * The profile it copies: every detail and the resume file kept for it, but nothing told under
   * that one alone. Left out, it starts empty.
   */
  copyOf?: string;
  /**
   * What they want next, kept under it as setup's practice run keeps it. Left out, a form that
   * asks has it asked again.
   */
  nextRole?: { words: string; taps: readonly string[]; source: 'typed' | 'edited-draft' };
}

export class ProfilesRepository extends EntityRepository<Profile, ProfileInput> {
  constructor(
    private readonly db: AppDb,
    options?: RepositoryOptions,
  ) {
    super(db.profiles, Profile, options);
  }

  /** Deletes the profile and what was kept to it alone, as `takeOut` does. */
  override async delete(id: string): Promise<void> {
    await this.takeOut(id);
  }

  /**
   * Deletes the profile, the answer-bank entries kept to it alone, the resume file kept for it, the
   * drafts they changed under it and its cover letters, all at once; entries offered under every
   * profile stay. The Jobs list as it was left goes too, as it can say why a job fits them. Where
   * forms got it, they get the one made most recently of the rest, in the same go, so forms never
   * get a profile that's gone.
   * Resolves with all of it, to put back; nothing where it's already gone.
   */
  async takeOut(id: string): Promise<TakenOut | undefined> {
    const { profiles, bank, files, changes, letters, board, settings } = this.db;
    const kept = new SettingsRepository(this.db);
    const tables = [profiles, bank, files, changes, letters, board, settings];
    return this.db.transaction('rw', tables, async () => {
      const profile = await profiles.get(id);
      if (profile === undefined) return undefined;
      const mine = (row: { profileId: string | null }) => row.profileId === id;
      const entries = await bank.filter(mine).toArray();
      const itsFiles = await files.where({ profileId: id }).toArray();
      const itsChanges = await changes.filter(mine).toArray();
      const itsLetters = await letters.where({ profileId: id }).toArray();
      await bank.bulkDelete(entries.map((entry) => entry.id));
      await files.bulkDelete(itsFiles.map((file) => file.id));
      await changes.bulkDelete(itsChanges.map((change) => change.id));
      await letters.bulkDelete(itsLetters.map((letter) => letter.key));
      await board.delete(LIST_AS_LEFT);
      await profiles.delete(id);
      const taken = {
        profile,
        entries,
        files: itsFiles,
        changes: itsChanges,
        letters: itsLetters,
      };
      if ((await kept.get('profileInUse')) !== id) return taken;
      const latest = (await profiles.toArray()).reduce<Profile | undefined>(
        (made, each) => (made === undefined || each.createdAt > made.createdAt ? each : made),
        undefined,
      );
      await kept.set('profileInUse', latest?.id ?? null);
      return { ...taken, inUseNow: latest ?? null };
    });
  }

  /** Puts back a profile taken out, and what was kept to it, as they were, forms' one included. */
  async putBack(taken: TakenOut): Promise<void> {
    const { profiles, bank, files, changes, letters, settings } = this.db;
    const kept = new SettingsRepository(this.db);
    await this.db.transaction(
      'rw',
      [profiles, bank, files, changes, letters, settings],
      async () => {
        await profiles.put(taken.profile);
        await bank.bulkPut([...taken.entries]);
        await files.bulkPut([...taken.files]);
        await changes.bulkPut([...taken.changes]);
        await letters.bulkPut([...taken.letters]);
        if (taken.inUseNow !== undefined) await kept.set('profileInUse', taken.profile.id);
      },
    );
  }

  /**
   * Makes a profile, empty or a copy of another with its resume file, and keeps what they want
   * next under it, all at once: a profile is never made without what they chose for it.
   */
  async make({ name, copyOf, nextRole }: NewProfile): Promise<Profile> {
    const { profiles, files, bank } = this.db;
    return this.db.transaction('rw', [profiles, files, bank], async () => {
      const made =
        copyOf === undefined ? await this.create({ name }) : await this.duplicate(copyOf, name);
      const file =
        copyOf === undefined ? undefined : await files.where({ profileId: copyOf }).first();
      if (file !== undefined) {
        const at = this.now();
        await files.add({
          ...file,
          id: crypto.randomUUID(),
          profileId: made.id,
          createdAt: at,
          updatedAt: at,
        });
      }
      if (nextRole !== undefined) {
        await new BankRepository(this.db).saveNextRole({ profileId: made.id, ...nextRole });
      }
      return made;
    });
  }

  /** A new profile with the same content, named `name` or "<original> (copy)". */
  async duplicate(id: string, name?: string): Promise<Profile> {
    const original = await this.get(id);
    if (!original) throw new RecordNotFoundError(this.table.name, id);
    const { id: _id, createdAt, updatedAt, ...content } = original;
    return this.create({ ...content, name: name ?? copyName(original.name) });
  }
}

/** "Designer" becomes "Designer (copy)", kept inside the 80-character name limit. */
function copyName(name: string): string {
  const suffix = ' (copy)';
  return name.slice(0, 80 - suffix.length) + suffix;
}
