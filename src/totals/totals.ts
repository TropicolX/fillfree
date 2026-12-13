import { Dexie, type Transaction } from 'dexie';
import { z } from 'zod';
import { dayOf } from '../app/applications/next-steps';
import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { countedHere } from './on';

/**
 * The anonymous daily totals (SPEC 2.9), counted on the device a day at a time. What's counted is
 * this closed list and nothing else: a count is a number under one of its names, never a word a
 * person typed or a page held.
 */
const COUNTED = ['applications sent', 'interviews', 'offers'] as const;
const Counted = z.enum(COUNTED);
export type Counted = z.infer<typeof Counted>;

/** A day's totals, by the day in the device's own time ("2026-12-13"). */
export const DayTotals = z.object({
  day: z.iso.date(),
  counts: z.partialRecord(Counted, z.number().int().positive()),
});
export type DayTotals = z.infer<typeof DayTotals>;

export interface TotalsOptions {
  now?: () => number;
  /** The browser fillfree was built for; its own build's where it isn't said. */
  build?: string;
}

export class Totals {
  private readonly now: () => number;
  private readonly build: string | undefined;

  constructor(
    private readonly db: AppDb,
    { now = Date.now, build }: TotalsOptions = {},
  ) {
    this.now = now;
    this.build = build;
  }

  /**
   * Adds `by` to what's counted today, while the totals are on; nothing while they're off, or in
   * a build that doesn't count them. Made inside a wider change, it's counted once that change is
   * kept, and not where it isn't. A count that can't be kept is logged and never thrown, so what
   * it counts goes on as it would.
   */
  async count(counted: Counted, by = 1): Promise<void> {
    // Dexie types it as always there, but it's null outside a transaction.
    const within = Dexie.currentTransaction as Transaction | null;
    if (within !== null) {
      within.on('complete', () => {
        void Dexie.ignoreTransaction(() => this.keep(counted, by));
      });
      return;
    }
    await this.keep(counted, by);
  }

  private async keep(counted: Counted, by: number): Promise<void> {
    try {
      if (by === 0 || !countedHere(this.build)) return;
      if (!(await new SettingsRepository(this.db).get('totalsOn'))) return;
      const day = dayOf(this.now());
      const { totals } = this.db;
      await this.db.transaction('rw', totals, async () => {
        const counts = (await totals.get(day))?.counts ?? {};
        const next = { ...counts, [counted]: (counts[counted] ?? 0) + by };
        await totals.put(DayTotals.parse({ day, counts: next }));
      });
    } catch (error) {
      logger.error('Totals: a count couldn’t be kept', error);
    }
  }
}
