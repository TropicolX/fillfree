import { type Stage, WebAddress } from '../../tracker/record';
import type { ByHand } from '../../tracker/records-repository';
import { STAGE_NAMES } from './board';
import { dayOf } from './next-steps';

/*
 * What "Add an application" takes (SPEC 4.11; DESIGN 7, "Adding an application by hand"): the
 * job's title, its company and the link to its posting where they have them, its stage, and the
 * day they applied for a stage that says they did.
 */

/** As long as the record keeps each. */
export const LONGEST = { title: 300, company: 300, link: 2000 } as const;

/** What the dialog's fields hold, as typed. */
export interface Given {
  title: string;
  company: string;
  link: string;
  stage: Stage;
  /** The day they applied, `YYYY-MM-DD`, or empty. */
  day: string;
}

/** Whether a stage asks the day they applied: every one but Saved says they did. */
export const asksDay = (stage: Stage): boolean => stage !== 'saved';

/**
 * A link as typed, as a web address: "https://" put before one typed without a scheme. None where
 * nothing's typed; false where it still isn't a web page's address with a domain.
 */
export function linkOf(typed: string): string | undefined | false {
  const link = typed.trim();
  if (link === '') return undefined;
  const whole = /^[a-z][a-z\d+.-]*:\/\//iu.test(link) ? link : `https://${link}`;
  if (!WebAddress.safeParse(whole).success) return false;
  return new URL(whole).hostname.includes('.') && whole;
}

/**
 * When it was sent, as the record keeps it, from the day they applied: now where that's today;
 * else midday on it, so it reads as that day however the clocks change.
 */
export function sentAtOn(day: string, now: number): number {
  if (day === dayOf(now)) return now;
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 12).getTime();
}

/** What's wrong with each field, in its words; none where it can be added. */
export interface Problems {
  title?: string;
  link?: string;
  day?: string;
}

/**
 * What the dialog starts with where something of theirs says some of it, as an interview in their
 * calendar does: what it's for, said over the fields, and what fills them. They applied some day
 * before it, which nothing here knows, so the day is left empty and isn't asked for.
 */
export interface Start {
  lead: string;
  title?: string;
  company?: string;
  stage: Stage;
}

/** The fields as the dialog opens: today's application, or what `start` says of an earlier one. */
export const givenAt = (start: Start | undefined, today: string): Given => ({
  title: start?.title ?? '',
  company: start?.company ?? '',
  link: '',
  stage: start?.stage ?? 'applied',
  day: start === undefined ? today : '',
});

/** What's wrong with what was given, field by field; the day may be left out where it says so. */
export function problemsOf(
  { title, link, stage, day }: Given,
  now: number,
  { dayOptional = false }: { dayOptional?: boolean } = {},
): Problems {
  const wrongDay = (): string | undefined => {
    if (!asksDay(stage)) return undefined;
    if (day === '') return dayOptional ? undefined : 'Enter the day you applied.';
    return day > dayOf(now) ? 'Pick today or a day before.' : undefined;
  };
  const dayProblem = wrongDay();
  return {
    ...(title.trim() === '' ? { title: 'Enter the job’s title.' } : {}),
    ...(linkOf(link) === false
      ? { link: 'That isn’t a web address. Check it, or leave it empty.' }
      : {}),
    ...(dayProblem === undefined ? {} : { day: dayProblem }),
  };
}

/** What a link to a job already kept says, by where that one stands. */
export const alreadyWords = (stage: Stage): string =>
  `That job’s already in your applications, at ${STAGE_NAMES[stage]}.`;

/** What's added, from what was given with nothing wrong with it. */
export function byHandOf({ title, company, link, stage, day }: Given, now: number): ByHand {
  const address = linkOf(link);
  const named = company.trim();
  return {
    title: title.trim(),
    ...(named === '' ? {} : { company: named }),
    ...(address === undefined || address === false ? {} : { address }),
    stage,
    ...(asksDay(stage) && day !== '' ? { sentAt: sentAtOn(day, now) } : {}),
  };
}
