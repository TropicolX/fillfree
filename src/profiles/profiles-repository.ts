import type { AppDb } from '../storage/db';
import {
  EntityRepository,
  RecordNotFoundError,
  type RepositoryOptions,
} from '../storage/entity-repository';
import { Profile, type ProfileInput } from './profile';

export class ProfilesRepository extends EntityRepository<Profile, ProfileInput> {
  constructor(
    private readonly db: AppDb,
    options?: RepositoryOptions,
  ) {
    super(db.profiles, Profile, options);
  }

  /**
   * Deletes the profile, the answer-bank entries kept to it alone, and the resume file kept for
   * it. Entries offered under every profile stay.
   */
  override async delete(id: string): Promise<void> {
    const { profiles, bank, files } = this.db;
    await this.db.transaction('rw', [profiles, bank, files], async () => {
      await bank.filter((entry) => entry.profileId === id).delete();
      await files.where({ profileId: id }).delete();
      await profiles.delete(id);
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
