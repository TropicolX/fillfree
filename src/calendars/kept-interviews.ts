import { z } from 'zod';
import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';
import { Totals } from '../totals/totals';

/*
 * The interviews found in the person's calendars, and those they add themselves
 * (interviews-by-hand.ts), each kept with the application it's for (SPEC 4.12; DESIGN 7,
 * "Interviews"). Only what an interview's card shows is kept, never its notes or the rest of the
 * calendar. Backed up with their applications, as what's found is theirs.
 */

const Moment = z.number().int().nonnegative();

/** The most steps of their own an interview's "Get ready" keeps. */
export const OWN_STEPS_MOST = 20;
/** The most a step of their own's words hold, as next steps' do. */
export const OWN_WORDS_MOST = 500;

/** The most "What to remember" keeps about an interview. */
export const REMEMBER_MOST = 5_000;

/** How an interview went, as they say once it's over ("How did it go?"), in the order offered. */
export const WENT = ['well', 'unsure', 'badly'] as const;
export type Went = (typeof WENT)[number];

/** A step of their own in an interview's "Get ready", after the steps it gives. */
export const OwnStep = z.object({
  /** "own-" and a random id, never one of the steps it gives. */
  id: z.string().min(1).max(100),
  words: z.string().trim().min(1).max(OWN_WORDS_MOST),
});
export type OwnStep = z.infer<typeof OwnStep>;

/** A step of their own taken off an interview's "Get ready", with what puts it back as it was. */
export interface TakenStep {
  uid: string;
  step: OwnStep;
  /** Its place among their own steps. */
  at: number;
  ticked: boolean;
}

/*
 * Each is kept by the event's own id (RFC 5545's UID), which is its own the world over and stays
 * the same as it's read again, so an event in two of their calendars, or in a calendar removed and
 * added again, is one interview.
 */
export const KeptInterview = z.object({
  uid: z.string().min(1).max(1000),
  /** The calendar it was last read from, or `BY_HAND` where they added it themselves. */
  calendarId: z.string().min(1).max(100),
  /** The application it's for; none where its title only says it's an interview. */
  recordId: z.string().min(1).optional(),
  /**
   * Its application was chosen by the person ("Which application?"): a later read keeps it there
   * while that application is on the board, whatever the finder would choose.
   */
  chosen: z.literal(true).optional(),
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
  /**
   * Dismissed as "Not an interview": shown nowhere, and kept so a later read doesn't bring it
   * back.
   */
  dismissed: z.literal(true).optional(),
  /** The steps of its "Get ready" ticked, by their ids. */
  ready: z.array(z.string().min(1).max(100)).max(50).optional(),
  /** Their own steps in its "Get ready", in the order they were added. */
  own: z.array(OwnStep).max(OWN_STEPS_MOST).optional(),
  /** How it went, as they said once it was over. */
  went: z.enum(WENT).optional(),
  /** What they wrote to remember about it, once it was over. */
  remember: z.string().max(REMEMBER_MOST).optional(),
  /**
   * Had by the day's totals (SPEC 2.9) once it was on an application, so it's counted once
   * however often its match comes and goes.
   */
  counted: z.literal(true).optional(),
});
export type KeptInterview = z.infer<typeof KeptInterview>;

/** The rows that can be read and aren't dismissed; one that can't be read is logged. */
function shown(rows: readonly unknown[]): KeptInterview[] {
  return rows.flatMap((row) => {
    const read = KeptInterview.safeParse(row);
    if (!read.success) {
      logger.warn('Interviews: a kept interview couldn’t be read', read.error);
      return [];
    }
    return read.data.dismissed === true ? [] : [read.data];
  });
}

export class KeptInterviews {
  constructor(
    private readonly db: AppDb,
    private readonly totals = new Totals(db),
  ) {}

  /**
   * The interviews kept for an application, but those dismissed; one that can't be read is left
   * out, and logged.
   */
  async forRecord(recordId: string): Promise<KeptInterview[]> {
    return shown(await this.db.interviews.where('recordId').equals(recordId).toArray());
  }

  /** Every interview kept but those dismissed, for the Interviews page; as `forRecord` reads. */
  async all(): Promise<KeptInterview[]> {
    return shown(await this.db.interviews.toArray());
  }

  /** "Not an interview": it's shown nowhere from now on. False where it's gone meanwhile. */
  async dismiss(uid: string): Promise<boolean> {
    return (await this.db.interviews.update(uid, { dismissed: true })) === 1;
  }

  /** Undoes a dismissal: it's shown again. */
  async undismiss(uid: string): Promise<void> {
    await this.db.interviews.update(uid, { dismissed: undefined });
  }

  /**
   * "Which application?" or "Change application": puts it on the one chosen. False where it's
   * gone meanwhile. One on no application till now is counted in the day's totals (SPEC 2.9).
   */
  async choose(uid: string, recordId: string): Promise<boolean> {
    const { interviews } = this.db;
    const was = await this.db.transaction('rw', interviews, async () => {
      const row = await interviews.get(uid);
      if (row !== undefined)
        await interviews.update(uid, { recordId, chosen: true, counted: true });
      return row;
    });
    if (was === undefined) return false;
    if (was.counted !== true && was.recordId === undefined) await this.totals.count('interviews');
    return true;
  }

  /**
   * Undoes a choice: it's where `was` says it was, on the application the finder or the person
   * chose; with nothing said, on none.
   */
  async unchoose(uid: string, was: Pick<KeptInterview, 'recordId' | 'chosen'> = {}): Promise<void> {
    await this.db.interviews.update(uid, { recordId: was.recordId, chosen: was.chosen });
  }

  /**
   * Adds a step of their own to its "Get ready", last: its id, or none where the interview is gone
   * or keeps as many as it can.
   */
  addStep(uid: string, words: string): Promise<string | undefined> {
    const { interviews } = this.db;
    return this.db.transaction('rw', interviews, async () => {
      const row = await interviews.get(uid);
      const own = row?.own ?? [];
      if (row === undefined || own.length >= OWN_STEPS_MOST) return undefined;
      const step = OwnStep.parse({ id: `own-${crypto.randomUUID()}`, words });
      await interviews.update(uid, { own: [...own, step] });
      return step.id;
    });
  }

  /**
   * Changes the words of a step of their own: false where it or the interview is gone meanwhile.
   * Words it can't keep are refused, as an add's are.
   */
  editStep(uid: string, step: string, words: string): Promise<boolean> {
    const { interviews } = this.db;
    return this.db.transaction('rw', interviews, async () => {
      const row = await interviews.get(uid);
      const own = row?.own ?? [];
      if (row === undefined || !own.some(({ id }) => id === step)) return false;
      const changed = OwnStep.parse({ id: step, words });
      await interviews.update(uid, { own: own.map((each) => (each.id === step ? changed : each)) });
      return true;
    });
  }

  /**
   * Takes a step of their own off, and its tick: what was taken, to put back, or none where it or
   * the interview is gone already.
   */
  deleteStep(uid: string, step: string): Promise<TakenStep | undefined> {
    const { interviews } = this.db;
    return this.db.transaction('rw', interviews, async () => {
      const row = await interviews.get(uid);
      const own = row?.own ?? [];
      const at = own.findIndex(({ id }) => id === step);
      const taken = own[at];
      if (row === undefined || taken === undefined) return undefined;
      const ready = row.ready ?? [];
      await interviews.update(uid, {
        own: own.filter(({ id }) => id !== step),
        ready: ready.filter((each) => each !== step),
      });
      return { uid, step: taken, at, ticked: ready.includes(step) };
    });
  }

  /**
   * Puts a step taken off back where it stood, ticked as it was: false where the interview is
   * gone, has it again, or keeps as many as it can.
   */
  restoreStep(taken: TakenStep): Promise<boolean> {
    const { interviews } = this.db;
    return this.db.transaction('rw', interviews, async () => {
      const row = await interviews.get(taken.uid);
      const own = row?.own ?? [];
      const { id } = taken.step;
      if (row === undefined || own.some((each) => each.id === id) || own.length >= OWN_STEPS_MOST) {
        return false;
      }
      const ready = (row.ready ?? []).filter((each) => each !== id);
      await interviews.update(taken.uid, {
        own: [...own.slice(0, taken.at), taken.step, ...own.slice(taken.at)],
        ready: taken.ticked ? [...ready, id] : ready,
      });
      return true;
    });
  }

  /** "How did it go?": keeps how it went. False where it's gone meanwhile, as a read took it off. */
  async rate(uid: string, went: Went): Promise<boolean> {
    return (await this.db.interviews.update(uid, { went })) === 1;
  }

  /**
   * "What to remember": keeps what they wrote. False where it's gone meanwhile, as a read took it
   * off; words it can't keep are refused.
   */
  async remember(uid: string, words: string): Promise<boolean> {
    const remember = KeptInterview.shape.remember.parse(words);
    return (await this.db.interviews.update(uid, { remember })) === 1;
  }

  /**
   * "Get ready": ticks a step, or unticks it. False where it's gone meanwhile, as a read took it
   * off.
   */
  tick(uid: string, step: string, on: boolean): Promise<boolean> {
    const { interviews } = this.db;
    return this.db.transaction('rw', interviews, async () => {
      const row = await interviews.get(uid);
      if (row === undefined) return false;
      const others = (row.ready ?? []).filter((each) => each !== step);
      await interviews.update(uid, { ready: on ? [...others, step] : others });
      return true;
    });
  }

  /**
   * Keeps what a read of a calendar found between `from` and `to`, each from when it was first
   * found, by that calendar or another, dismissed where it was, its "Get ready" as it was (ticked,
   * and with their own steps), how it went and what to remember where they said, and on the
   * application they chose where that's still on the board.
   * One it found before in that stretch and not now is gone: moved out of it, cancelled or
   * deleted. One from before the stretch stays as it was. Says how many it kept that aren't
   * dismissed. Each on an application for the first time is counted in the day's totals (SPEC
   * 2.9).
   */
  async keep(
    calendarId: string,
    found: readonly Omit<KeptInterview, 'foundAt'>[],
    from: number,
    to: number,
    now: number,
  ): Promise<number> {
    const { interviews, records } = this.db;
    const read = await this.db.transaction('rw', interviews, records, async () => {
      const before = await interviews.where('calendarId').equals(calendarId).toArray();
      const still = new Set(found.map(({ uid }) => uid));
      const gone = before
        .filter(({ uid, start, end }) => end >= from && start <= to && !still.has(uid))
        .map(({ uid }) => uid);
      const already = new Map(
        (await interviews.bulkGet([...still])).flatMap((row) => (row ? [[row.uid, row]] : [])),
      );
      // A choice of theirs stays while its application is on the board.
      const choices = [...already.values()].flatMap(({ chosen, recordId }) =>
        chosen === true && recordId !== undefined ? [recordId] : [],
      );
      const onBoard = new Set(
        (await records.bulkGet([...new Set(choices)])).flatMap((row) => (row ? [row.id] : [])),
      );
      const kept = found.map((each) => {
        const before = already.get(each.uid);
        const choice =
          before?.chosen === true && before.recordId !== undefined && onBoard.has(before.recordId)
            ? before.recordId
            : undefined;
        const row = KeptInterview.parse({
          ...each,
          ...(choice !== undefined && { recordId: choice, chosen: true }),
          foundAt: before?.foundAt ?? now,
          ...(before?.dismissed === true && { dismissed: true }),
          ...(before?.ready !== undefined && { ready: before.ready }),
          ...(before?.own !== undefined && { own: before.own }),
          ...(before?.went !== undefined && { went: before.went }),
          ...(before?.remember !== undefined && { remember: before.remember }),
          ...(before?.counted === true && { counted: true }),
        });
        return row.recordId !== undefined && row.dismissed !== true
          ? { ...row, counted: true as const }
          : row;
      });
      await interviews.bulkDelete(gone);
      await interviews.bulkPut(kept);
      return {
        shown: kept.filter(({ dismissed }) => dismissed !== true).length,
        // Counted now and not before, and on no application till now: one already on an
        // application when it was first marked isn't new.
        onApplication: kept.filter(({ uid, counted }) => {
          const was = already.get(uid);
          return counted === true && was?.counted !== true && was?.recordId === undefined;
        }).length,
      };
    });
    await this.totals.count('interviews', read.onApplication);
    return read.shown;
  }
}
