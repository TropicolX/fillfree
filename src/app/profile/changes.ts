import type { Profile } from '../../profiles/profile';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { Unsure } from '../../resume/parse';
import type { ResumeSummary } from '../../resume/summary';
import type { SettingsRepository } from '../../storage/settings';
import { applyFix, removeEntry, restoreEntry, type Removed } from './fix-profile';

/** Where the profile in use is kept: the profile, and the summary of the resume read into it. */
export interface ProfileStores {
  settings: Pick<SettingsRepository, 'get' | 'update'>;
  profiles: Pick<ProfilesRepository, 'get' | 'update'>;
}

/** The profile in use, with what fillfree still doubts in it from the resume it was read from. */
export interface InUse {
  profile: Profile;
  unsure: readonly Unsure[];
}

/**
 * The profile in use, the one the resume was read into, and its doubts left open; null where no
 * resume was read, or the profile it filled is gone.
 */
export async function readInUse({ settings, profiles }: ProfileStores): Promise<InUse | null> {
  const summary = await settings.get('resumeImport');
  if (summary === null) return null;
  const profile = await profiles.get(summary.profileId);
  return profile === undefined ? null : { profile, unsure: summary.unsure };
}

/**
 * Keeps the person's change to one of a profile's fields, and drops what fillfree doubted in it, as
 * they've now said what it is, where the resume summary is this profile's. Resolves with the
 * profile and the summary as they now are.
 */
export async function fixProfile(
  { settings, profiles }: ProfileStores,
  profileId: string,
  field: string,
  values: Record<string, string>,
): Promise<{ profile: Profile; summary: ResumeSummary | null }> {
  const profile = await profiles.update(profileId, (current) => applyFix(current, field, values));
  // Only the summary of the resume read into this profile: the fields of every profile are named
  // alike, so another's doubt in "contact.phone" would go too.
  const summary = await settings.update('resumeImport', (stored) =>
    stored?.profileId === profileId
      ? { ...stored, unsure: stored.unsure.filter((each) => each.field !== field) }
      : stored,
  );
  return { profile, summary };
}

/**
 * Takes the entry a field names out of the profile, as it's stored right now. Resolves with the
 * profile without it and the entry, for "Undo"; nothing where it's already gone.
 */
export async function removeFromProfile(
  { profiles }: Pick<ProfileStores, 'profiles'>,
  profileId: string,
  field: string,
): Promise<{ profile: Profile; removed: Removed } | undefined> {
  const taken: { removed?: Removed } = {};
  const profile = await profiles.update(profileId, (current) => {
    const result = removeEntry(current, field);
    taken.removed = result?.removed;
    return result?.profile ?? current;
  });
  return taken.removed === undefined ? undefined : { profile, removed: taken.removed };
}

/** Puts a removed entry back where it was; resolves with the profile as it now is. */
export const restoreToProfile = (
  { profiles }: Pick<ProfileStores, 'profiles'>,
  profileId: string,
  removed: Removed,
): Promise<Profile> => profiles.update(profileId, (current) => restoreEntry(current, removed));
