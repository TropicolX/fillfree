import { type Level, levelFrom, type SaidOfLevel, saidOfLevel } from '../jobs/search';

/*
 * What each of a table's titles says of its job's level. Reading it from all of them takes seconds,
 * so it's kept with the table, as the words its jobs are found by are.
 */

/** What a title can say, by the number it's kept as. Another order is another form (`FORM`). */
const SAID: readonly (SaidOfLevel | undefined)[] = [
  ...([undefined, 'intern', 'graduate', 'junior', 'senior', 'lead', 'director'] as const),
  'past the first',
];

/** What titles say of their jobs' levels, each as its number. */
export const saidByTitles = (titles: readonly string[]) =>
  Uint8Array.from(titles, (title) => SAID.indexOf(saidOfLevel(title)));

/** A job's level, from what its title says as that's kept. */
export const levelKept = (said = 0, years: number | undefined, isOnTheList: boolean): Level =>
  levelFrom(SAID[said], years, isOnTheList);
