import type { GivenInterview } from '../../calendars/interviews-by-hand';
import type { ByHand } from '../../tracker/records-repository';
import { dayOf } from '../applications/next-steps';
import { PAST_DAYS } from './head-words';

/*
 * What "Add an interview" takes (DESIGN 7, "What's next leads: Interviews and an application"):
 * the application it's for, or the job's title and company where that's not on the board, the day
 * and the time, how long it takes, and where it is if they say.
 */

/** Chosen where the job isn't on the board: its application is added with the interview. */
export const ELSEWHERE = 'elsewhere';

/** How long one can take, in minutes, as they're offered. */
export const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240] as const;

/** Those offered for one that takes `minutes`, that among them. */
export const lengthsWith = (minutes: number): readonly number[] =>
  [...new Set([...LENGTHS, minutes])].sort((one, other) => one - other);

/** As long as an interview keeps where it is. */
export const LONGEST_PLACE = 2000;

/** What the dialog's fields hold, as typed. */
export interface Given {
  /** An application's id, `ELSEWHERE`, or empty while none is chosen. */
  application: string;
  title: string;
  company: string;
  /** `YYYY-MM-DD`, or empty. */
  day: string;
  /** `HH:MM`, or empty. */
  time: string;
  minutes: number;
  place: string;
}

/** As the dialog opens: nothing chosen for them but how long, an hour. */
export const BLANK: Given = {
  application: '',
  title: '',
  company: '',
  day: '',
  time: '',
  minutes: 60,
  place: '',
};

/** What the dialog's fields hold for one they added, on the application it's on. */
export function givenOf(
  { start, end, place }: Pick<GivenInterview, 'start' | 'end' | 'place'>,
  application: string,
): Given {
  const at = new Date(start);
  const two = (part: number) => String(part).padStart(2, '0');
  return {
    ...BLANK,
    application,
    day: dayOf(start),
    time: `${two(at.getHours())}:${two(at.getMinutes())}`,
    minutes: Math.round((end - start) / 60_000),
    place,
  };
}

/** What's wrong with each field, in its words; none where it can be added. */
export interface Problems {
  application?: string;
  title?: string;
  day?: string;
  time?: string;
}

/** How long, in words: "45 minutes", "1 hour", "1 hour 30 minutes". */
export function lengthWords(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [
    ...(hours === 0 ? [] : [`${String(hours)} ${hours === 1 ? 'hour' : 'hours'}`]),
    ...(rest === 0 ? [] : [`${String(rest)} minutes`]),
  ].join(' ');
}

const dayFrom = (now: number, days: number, years = 0) => {
  const today = new Date(now);
  return dayOf(
    new Date(today.getFullYear() + years, today.getMonth(), today.getDate() + days).getTime(),
  );
};

/**
 * The days it can be on: as far back as the page shows one that's over, and a year on, past which
 * it's a slip; and the day it was on, where that's outside them.
 */
export function daysFor(now: number, was = ''): { first: string; last: string } {
  const [first, last] = [dayFrom(now, 1 - PAST_DAYS), dayFrom(now, 0, 1)];
  return { first: was !== '' && was < first ? was : first, last: was > last ? was : last };
}

/** What's wrong with what was given, field by field, for one that was on the day `was`. */
export function problemsOf(
  { application, title, day, time }: Pick<Given, 'application' | 'title' | 'day' | 'time'>,
  now: number,
  was = '',
): Problems {
  const { first, last } = daysFor(now);
  const dayProblem =
    day === ''
      ? 'Enter the day it’s on.'
      : day === was
        ? undefined
        : day < first
          ? `Pick a day in the last ${String(PAST_DAYS)} days, or later.`
          : day > last
            ? 'Pick a day in the next year.'
            : undefined;
  return {
    ...(application === '' ? { application: 'Choose an application.' } : {}),
    ...(application === ELSEWHERE && title.trim() === ''
      ? { title: 'Enter the job’s title.' }
      : {}),
    ...(dayProblem === undefined ? {} : { day: dayProblem }),
    ...(time === '' ? { time: 'Enter the time it starts.' } : {}),
  };
}

/** The interview on an application, from what was given with nothing wrong with it. */
export function interviewOf(
  { day, time, minutes, place }: Omit<Given, 'application' | 'title' | 'company'>,
  recordId: string,
): GivenInterview {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  const start = new Date(year, month - 1, date, hour, minute).getTime();
  return { recordId, start, end: start + minutes * 60_000, place: place.trim() };
}

/** The application added with it, for a job that's not on the board: at Interviewing. */
export const applicationOf = ({ title, company }: Pick<Given, 'title' | 'company'>): ByHand => ({
  title: title.trim(),
  ...(company.trim() === '' ? {} : { company: company.trim() }),
  stage: 'interviewing',
});
