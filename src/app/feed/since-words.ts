import { asOne } from '../../lib/text';
import { writtenIn } from '../../lib/written-in';

/*
 * What came by itself since the dashboard was last open on an earlier day, as the Jobs head says
 * it under its sentence (DESIGN 7, "What changed since the last visit, on Jobs"): "Since
 * yesterday: 14 new jobs, 2 sent from your queue, 1 interview found."
 */

/** What came since a moment: jobs first kept, applications fillfree sent, interviews found. */
export interface CameSince {
  since: number;
  jobs: number;
  sent: number;
  interviews: number;
}

/** One part of the line, with the page it links to where it has one. */
export interface SincePart {
  words: string;
  to?: 'applications' | 'interviews';
}

/** The line: when it counts from ("Since yesterday:"), and each part that isn't none, in order. */
export interface SinceWords {
  when: string;
  parts: SincePart[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The start of the day a moment is in, in the device's own time. */
const dayStart = (at: number): number => {
  const day = new Date(at);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

/**
 * When the line counts from: "yesterday", the day's name within the week ("Monday"), else its
 * date ("3 December"), with the year where it isn't this one.
 */
function whenOf(since: number, days: number, now: number, locale: string): string {
  if (days === 1) return 'yesterday';
  const then = new Date(since);
  if (days < 7) return then.toLocaleDateString(locale, { weekday: 'long' });
  const thisYear = then.getFullYear() === new Date(now).getFullYear();
  return asOne(
    then.toLocaleDateString(locale, {
      day: 'numeric',
      month: 'long',
      ...(thisYear ? {} : { year: 'numeric' }),
    }),
  );
}

/** The line, or none where nothing came or what it counts from isn't an earlier day. */
export function sinceWords(
  came: CameSince,
  now: number,
  locale = writtenIn(),
): SinceWords | undefined {
  const count = (figure: number) => figure.toLocaleString(locale);
  const parts: SincePart[] = [];
  if (came.jobs > 0)
    parts.push({ words: `${count(came.jobs)} new ${came.jobs === 1 ? 'job' : 'jobs'}` });
  if (came.sent > 0)
    parts.push({ words: `${count(came.sent)} sent from your queue`, to: 'applications' });
  if (came.interviews > 0) {
    const interviews = came.interviews === 1 ? 'interview' : 'interviews';
    parts.push({ words: `${count(came.interviews)} ${interviews} found`, to: 'interviews' });
  }
  const days = Math.round((dayStart(now) - dayStart(came.since)) / DAY_MS);
  if (parts.length === 0 || days < 1) return undefined;
  return { when: `Since ${whenOf(came.since, days, now, locale)}:`, parts };
}
