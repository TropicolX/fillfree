import type { Profile } from '../../profiles/profile';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { SettingsRepository } from '../../storage/settings';

/** What someone with no resume to hand types instead of one (SPEC 4.1): enough for most forms. */
export interface Basics {
  name: string;
  /** What they do, as the line under their name. */
  headline: string;
  /** Their last job. */
  title: string;
  company: string;
}

/** The basics a profile already has, to start from. */
export const basicsOf = (profile: Profile | undefined): Basics => ({
  name: profile?.contact.fullName ?? '',
  headline: profile?.headline ?? '',
  title: profile?.experience[0]?.title ?? '',
  company: profile?.experience[0]?.company ?? '',
});

/**
 * Keeps the basics in the profile forms get, or the one named, and leaves the rest of it as it is.
 * With no profile yet, it makes one, and that's the one forms get.
 */
export async function keepBasics(
  {
    profiles,
    settings,
    into,
  }: {
    profiles: Pick<ProfilesRepository, 'get' | 'update' | 'create'>;
    settings: Pick<SettingsRepository, 'get' | 'set'>;
    into?: string | undefined;
  },
  { name, headline, title, company }: Basics,
): Promise<Profile> {
  const withBasics = <T extends Pick<Profile, 'contact' | 'headline' | 'experience'>>(
    had: T,
  ): T => {
    const [latest, ...earlier] = had.experience;
    const isNone = title.trim() === '' && company.trim() === '';
    return {
      ...had,
      contact: { ...had.contact, fullName: name },
      headline,
      experience: isNone
        ? earlier
        : [
            latest === undefined
              ? {
                  id: 'experience-0',
                  ...{ company, title, location: '', start: null, end: null },
                  ...{ current: false, summary: '', highlights: [] },
                }
              : { ...latest, company, title },
            ...earlier,
          ],
    };
  };
  const target = into ?? (await settings.get('profileInUse'));
  const existing = target === null ? undefined : await profiles.get(target);
  if (existing !== undefined) return profiles.update(existing.id, withBasics);
  const profile = await profiles.create({
    name: ([headline, title].find((each) => each.trim() !== '') ?? 'my profile')
      .trim()
      .slice(0, 80),
    ...withBasics({ contact: NOBODY, headline: '', experience: [] }),
  });
  if (into === undefined) await settings.set('profileInUse', profile.id);
  return profile;
}

const NOBODY: Profile['contact'] = {
  fullName: '',
  email: '',
  phone: '',
  location: { city: '', region: '', country: '', postalCode: '' },
};
