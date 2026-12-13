import type { CalendarRead } from './ical';
import { interviewsIn, type Matched } from './found';
import type { KeptInterviews } from './kept-interviews';

/**
 * Finds and keeps the interviews in what a calendar's read between `from` and `to` says, and says
 * how many it kept that aren't dismissed.
 */
export type FindInterviews = (
  calendarId: string,
  read: CalendarRead,
  from: number,
  to: number,
) => Promise<number>;

export interface FindingDeps {
  /** The applications on the board (`RecordsRepository`). */
  records: { list: () => Promise<readonly Matched[]> };
  /** The person's profiles (`ProfilesRepository`), for their own addresses. */
  profiles: { list: () => Promise<readonly { contact: { email?: string | undefined } }[]> };
  kept: Pick<KeptInterviews, 'keep'>;
  now: () => number;
}

/**
 * Finding a calendar's interviews against the applications on the board now. The person's own
 * addresses, in every event of theirs, are their profiles' emails, and a calendar named by an
 * address, as Google names someone's main calendar.
 */
export function finding({ records, profiles, kept, now }: FindingDeps): FindInterviews {
  return async (calendarId, read, from, to) => {
    const [applications, theirs] = await Promise.all([records.list(), profiles.list()]);
    const own = new Set(
      [...theirs.map(({ contact }) => contact.email), read.name].flatMap((email) =>
        email?.includes('@') === true ? [email.trim().toLowerCase()] : [],
      ),
    );
    return kept.keep(
      calendarId,
      interviewsIn(calendarId, read, applications, own),
      from,
      to,
      now(),
    );
  };
}
