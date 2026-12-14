import { DAY_MS, dayOf } from './day';

/*
 * Once a day, the days before today are folded into the running totals, so reading the totals
 * sums each name once and only the days not yet folded, not every day since the first report. A
 * day's totals stop changing when it ends: a report is added to the day it arrives.
 *
 * The fold and its marker are one transaction, and the fold reads the marker itself, so a fold run
 * twice, or two at once, adds each day once, and the days a missed run left go in with the next.
 */

/** The last day folded, or '' before the first fold, which every day comes after. */
export const FOLDED = "COALESCE((SELECT through FROM folded WHERE id = 1), '')";

const FOLD = `INSERT INTO running (name, n)
  SELECT name, SUM(n) FROM totals WHERE day > ${FOLDED} AND day < ?1 GROUP BY name
  ON CONFLICT (name) DO UPDATE SET n = n + excluded.n`;

// Never moved back, so a run with an earlier clock can't fold a day again.
const MARK = `INSERT INTO folded (id, through) VALUES (1, ?1)
  ON CONFLICT (id) DO UPDATE SET through = MAX(through, excluded.through)`;

/** Folds every day before `now`'s into the running totals, once each. */
export async function fold(db: D1Database, now: Date): Promise<void> {
  const today = dayOf(now);
  const yesterday = dayOf(new Date(now.getTime() - DAY_MS));
  await db.batch([db.prepare(FOLD).bind(today), db.prepare(MARK).bind(yesterday)]);
}
