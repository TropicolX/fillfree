import { latest } from '../../engine/profile-values';
import type { Profile } from '../../profiles/profile';

/** The practice run's employer (SPEC 4.1, step 7): made up, and its name says so. */
export const PRACTICE_EMPLOYER = 'Practice Studio';

/**
 * What the practice job is like, as an employer's form shows its posting above the questions, so
 * the why card's answer can tie a want to something true of the job. Made up like the company,
 * and plain about what it offers on each common want, so most people's picks find an answer; a
 * mission it doesn't serve finds none, as it should.
 */
/** The form's own button, where what's next is named: a control goes by its ID. */
export const SUBMIT = 'submit';

export const PRACTICE_POSTING =
  'Practice Studio is a small team building tools for independent shops. You’d work closely with the people who design and build the product, ship something every week, and talk with customers every month. Leads rotate, so everyone gets to run a project and grow into bigger work, and there’s time each month to learn something outside your role. The team is remote-first, with flexible hours.';

/** The job when the profile names no role: an open application, as employers post one. */
const OPEN_APPLICATION = 'General application';

/**
 * The job the practice application is for: the role they're in now, or else their latest, so the
 * practice looks like their own next application.
 */
export function practiceJob(profile: Profile | undefined): string {
  const roles = profile?.experience ?? [];
  const role = roles.find((each) => each.current) ?? latest(roles);
  const title = role?.title.trim() ?? '';
  return title === '' ? OPEN_APPLICATION : title;
}
