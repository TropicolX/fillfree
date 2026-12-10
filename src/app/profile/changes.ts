import type { Profile } from '../../profiles/profile';
import type { BankRepository } from '../../bank/repository';
import type { NewProfile, ProfilesRepository, TakenOut } from '../../profiles/profiles-repository';
import type { Unsure } from '../../resume/parse';
import type { ResumeSummary } from '../../resume/summary';
import type { SettingsRepository } from '../../storage/settings';
import { applyFix, removeEntry, restoreEntry, type Removed } from './fix-profile';

/** Where profiles are kept: the profiles, which is in use, and the last resume read. */
export interface ProfileStores {
  settings: Pick<SettingsRepository, 'get' | 'update'>;
  profiles: Pick<ProfilesRepository, 'get' | 'update'>;
}

/** A profile, with what fillfree still doubts in it from the resume it was read from. */
export interface ProfileWithDoubts {
  profile: Profile;
  unsure: readonly Unsure[];
}

/** A profile as it's listed to choose from. */
export interface ProfileName {
  id: string;
  name: string;
}

/**
 * Setup's doubts on a profile: they're about the last resume read, so only on the profile it was
 * read into.
 */
export const doubtsOn = (summary: ResumeSummary | null, profileId: string): readonly Unsure[] =>
  summary?.profileId === profileId ? summary.unsure : [];

/** A profile and the doubts left open on it; null where it's gone. */
export async function readProfile(
  { settings, profiles }: Pick<ProfileStores, 'settings' | 'profiles'>,
  profileId: string,
): Promise<ProfileWithDoubts | null> {
  const [profile, summary] = await Promise.all([
    profiles.get(profileId),
    settings.get('resumeImport'),
  ]);
  return profile === undefined ? null : { profile, unsure: doubtsOn(summary, profileId) };
}

/** Every profile's id and name, in the order they were made, so the list doesn't move. */
export async function profileNames({
  profiles,
}: {
  profiles: Pick<ProfilesRepository, 'list'>;
}): Promise<ProfileName[]> {
  return (await profiles.list())
    .sort((one, other) => one.createdAt - other.createdAt)
    .map(({ id, name }) => ({ id, name }));
}

/** Makes a profile the one forms get. */
export const putInUse = (
  { settings }: { settings: Pick<SettingsRepository, 'set'> },
  profileId: string,
) => settings.set('profileInUse', profileId);

/** Gives a profile a new name; resolves with the profile as it now is. */
export const renameProfile = (
  { profiles }: { profiles: Pick<ProfilesRepository, 'update'> },
  profileId: string,
  name: string,
): Promise<Profile> => profiles.update(profileId, { name });

/**
 * Deletes a profile and what's kept to it alone, handing forms another where they got it; resolves
 * with all of it, for "Undo", and nothing where it's already gone.
 */
export const deleteProfile = (
  { profiles }: { profiles: Pick<ProfilesRepository, 'takeOut'> },
  profileId: string,
): Promise<TakenOut | undefined> => profiles.takeOut(profileId);

/** What they said they want next, as a new profile can keep it too. */
export type NextRole = NonNullable<NewProfile['nextRole']>;

/**
 * What they said they want next under this profile alone, for "New profile" to offer; nothing where
 * they haven't, or where the answer is every profile's already, the new one's included.
 */
export async function lookingFor(
  { bank }: { bank: Pick<BankRepository, 'nextRoleFor'> },
  profileId: string,
): Promise<NextRole | undefined> {
  const said = await bank.nextRoleFor(profileId);
  if (said?.profileId !== profileId) return undefined;
  const source = said.source === 'edited-draft' ? 'edited-draft' : 'typed';
  return { words: said.words, taps: said.taps, source };
}

/** Makes a profile, empty or a copy of another, with what they want next where they gave it. */
export const makeProfile = (
  { profiles }: { profiles: Pick<ProfilesRepository, 'make'> },
  made: NewProfile,
): Promise<Profile> => profiles.make(made);

/** Puts back a profile "Delete" took out, as it was. */
export const undeleteProfile = (
  { profiles }: { profiles: Pick<ProfilesRepository, 'putBack'> },
  taken: TakenOut,
): Promise<void> => profiles.putBack(taken);

/** The profile in use, the one forms get, with its doubts; null where none is, or it's gone. */
export async function readInUse(
  stores: Pick<ProfileStores, 'settings' | 'profiles'>,
): Promise<ProfileWithDoubts | null> {
  const id = await stores.settings.get('profileInUse');
  return id === null ? null : readProfile(stores, id);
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
