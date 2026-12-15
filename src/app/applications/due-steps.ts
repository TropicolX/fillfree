import type { Card, DueBy } from './board';
import { DOT } from '../../lib/text';

/*
 * Every next step due across applications, as the Applications page lists them (SPEC 4.11;
 * DESIGN 7, "Next steps, reminders and a weekly goal"): each not done with a day it's due by, the
 * soonest first, with the application it's for.
 */

/** How many show before "Show all next steps". */
export const DUE_SHOWN = 5;

/** A step due, with the application it's for. */
export interface DueStep {
  step: DueBy;
  application: Pick<Card, 'id' | 'title' | 'company'>;
}

/** The steps due across `cards`, the soonest first; of one day, the first added first. */
export function dueAcross(cards: readonly Card[]): DueStep[] {
  return cards
    .flatMap(({ id, title, company, due }) =>
      due.map((step) => ({
        step,
        application: { id, title, ...(company === undefined ? {} : { company }) },
      })),
    )
    .sort(byDay);
}

/** The soonest first; of one day, the first added first. */
export const byDay = (one: DueStep, other: DueStep): number =>
  one.step.due.localeCompare(other.step.due) || one.step.at - other.step.at;

/** The application a step is for, as its link says it: "Harbour Pilot · Practice Studio". */
export const applicationWords = ({ title, company }: DueStep['application']): string =>
  company === undefined ? title : `${title}${DOT}${company}`;
