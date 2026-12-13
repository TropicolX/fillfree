import { z } from 'zod';
import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';

/*
 * The interviews found in the person's calendars, each kept with the application it's for (SPEC
 * 4.12; DESIGN 7, "Interviews"). Only what an interview's card shows is kept, never its notes or
 * the rest of the calendar. Backed up with their applications, as what's found is theirs.
 */

const Moment = z.number().int().nonnegative();

/*
 * Each is kept by the event's own id (RFC 5545's UID), which is its own the world over and stays
 * the same as it's read again, so an event in two of their calendars, or in a calendar removed and
 * added again, is one interview.
 */
export const KeptInterview = z.object({
  uid: z.string().min(1).max(1000),
  /** The calendar it was last read from. */
  calendarId: z.string().min(1).max(100),
  /** The application it's for. */
  recordId: z.string().min(1),
  /** The event's own title. */
  title: z.string().max(1000),
  start: Moment,
  end: Moment,
  /** Where, as the event says: words, or a web address. */
  place: z.string().max(2000),
  /** Its call's address, where the calendar keeps one apart from its place. */
  call: z.string().max(2000).optional(),
  /** Who's in it besides the person, by email. */
  people: z.array(z.string().min(1).max(320)).max(100),
  /** When it was first found. */
  foundAt: Moment,
});
export type KeptInterview = z.infer<typeof KeptInterview>;

function readable(rows: readonly unknown[]): KeptInterview[] {
  return rows.flatMap((row) => {
    const read = KeptInterview.safeParse(row);
    if (read.success) return [read.data];
    logger.warn('Interviews: a kept interview couldn’t be read', read.error);
    return [];
  });
}

export class KeptInterviews {
  constructor(private readonly db: AppDb) {}

  /** The interviews kept for an application; one that can't be read is left out, and logged. */
  async forRecord(recordId: string): Promise<KeptInterview[]> {
    return readable(await this.db.interviews.where('recordId').equals(recordId).toArray());
  }

  /** Every interview kept, for the Interviews page; one that can't be read is left out, logged. */
  async all(): Promise<KeptInterview[]> {
    return readable(await this.db.interviews.toArray());
  }

  /**
   * Keeps what a read of a calendar found between `from` and `to`, each from when it was first
   * found, by that calendar or another. One it found before in that stretch and not now is gone:
   * moved out of it, cancelled or deleted. One from before the stretch stays as it was.
   */
  keep(
    calendarId: string,
    found: readonly Omit<KeptInterview, 'foundAt'>[],
    from: number,
    to: number,
    now: number,
  ): Promise<void> {
    const { interviews } = this.db;
    return this.db.transaction('rw', interviews, async () => {
      const before = await interviews.where('calendarId').equals(calendarId).toArray();
      const still = new Set(found.map(({ uid }) => uid));
      const gone = before
        .filter(({ uid, start, end }) => end >= from && start <= to && !still.has(uid))
        .map(({ uid }) => uid);
      const already = await interviews.bulkGet([...still]);
      const first = new Map(already.flatMap((row) => (row ? [[row.uid, row.foundAt]] : [])));
      await interviews.bulkDelete(gone);
      await interviews.bulkPut(
        found.map((each) => KeptInterview.parse({ ...each, foundAt: first.get(each.uid) ?? now })),
      );
    });
  }
}
