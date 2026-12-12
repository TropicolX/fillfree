import type { Profile } from '../profiles/profile';

/*
 * The parts of a cover letter code writes, so they're always right: the date, the employer and
 * the place under it, the greeting and the sign-off. Their AI writes only the paragraphs between.
 */

/** What a letter is to: the job's title, its employer and where it is. */
export interface LetterJob {
  title: string;
  company: string;
  place: string;
}

/** A letter's frame, each part theirs to change. */
export interface Frame {
  /** Today, as a letter dates itself: "12 December 2026". */
  date: string;
  /** The employer and the place, a line each, those the job names. */
  to: string[];
  greeting: string;
  signOff: string;
  /** Their name under the sign-off, as their profile gives it: empty where it doesn't. */
  name: string;
}

const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/**
 * The frame of a letter to `job` from `profile`, dated `now`. No name of a person to greet, as a
 * posting rarely gives one and a guess would be wrong.
 */
export function frameOf(job: LetterJob, profile: Profile, now: Date): Frame {
  const company = job.company.trim();
  return {
    date: DATE.format(now),
    to: [company, job.place.trim()].filter((line) => line !== ''),
    greeting: company === '' ? 'Dear hiring team,' : `Dear hiring team at ${company},`,
    signOff: 'Kind regards,',
    name: profile.contact.fullName.trim(),
  };
}
