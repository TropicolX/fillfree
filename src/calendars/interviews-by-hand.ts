import type { AppDb } from '../storage/db';
import { Totals } from '../totals/totals';
import { KeptInterview } from './kept-interviews';

/*
 * The interviews a person adds themselves (DESIGN 7, "What's next leads: Interviews and an
 * application"), kept beside those found in their calendars, with the same card and steps. Each is
 * under a calendar id no calendar has, so no calendar's read moves one or takes one away, and is
 * always on an application.
 */

/** The calendar id those added by hand are kept under. */
export const BY_HAND = 'by-hand';

/** Whether they added it themselves. */
export const isByHand = ({ calendarId }: Pick<KeptInterview, 'calendarId'>): boolean =>
  calendarId === BY_HAND;

/** What they say of one: its application, when it is, and where. */
export interface GivenInterview {
  recordId: string;
  start: number;
  end: number;
  /** Words, or a web address; empty where they didn't say. */
  place: string;
}

export class InterviewsByHand {
  constructor(
    private readonly db: AppDb,
    private readonly totals = new Totals(db),
    private readonly now = Date.now,
  ) {}

  /**
   * Keeps one, counted in the day's totals as one found is (SPEC 2.9): its id. Rejects where its
   * application is gone meanwhile, as in another tab.
   */
  async add(given: GivenInterview): Promise<string> {
    const { interviews, records } = this.db;
    const row = KeptInterview.parse({
      ...given,
      uid: `${BY_HAND}-${crypto.randomUUID()}`,
      calendarId: BY_HAND,
      title: '',
      people: [],
      foundAt: this.now(),
      counted: true,
    });
    await this.db.transaction('rw', interviews, records, async () => {
      await this.#onBoard(given.recordId);
      await interviews.add(row);
    });
    await this.totals.count('interviews');
    return row.uid;
  }

  /**
   * Changes what they said of one, its steps and what they wrote about it as they were: false where
   * it's gone meanwhile. Rejects where the application it's put on is.
   */
  edit(uid: string, given: GivenInterview): Promise<boolean> {
    const { interviews, records } = this.db;
    return this.db.transaction('rw', interviews, records, async () => {
      const was = await this.#one(uid);
      if (was === undefined) return false;
      await this.#onBoard(given.recordId);
      await interviews.put(KeptInterview.parse({ ...was, ...given }));
      return true;
    });
  }

  /** Deletes one: all that was kept of it, to put back, or none where it's gone already. */
  delete(uid: string): Promise<KeptInterview | undefined> {
    const { interviews } = this.db;
    return this.db.transaction('rw', interviews, async () => {
      const was = await this.#one(uid);
      if (was !== undefined) await interviews.delete(uid);
      return was;
    });
  }

  /** Puts one back as it was. Rejects where its application is gone meanwhile. */
  async putBack(interview: KeptInterview): Promise<void> {
    const { interviews, records } = this.db;
    await this.db.transaction('rw', interviews, records, async () => {
      await this.#onBoard(interview.recordId);
      await interviews.put(interview);
    });
  }

  /** One they added, never one a calendar has. */
  async #one(uid: string): Promise<KeptInterview | undefined> {
    const row = await this.db.interviews.get(uid);
    return row !== undefined && isByHand(row) ? row : undefined;
  }

  async #onBoard(recordId: string | undefined): Promise<void> {
    if (recordId === undefined || (await this.db.records.get(recordId)) === undefined)
      throw new Error('The application an interview was put on is gone.');
  }
}
