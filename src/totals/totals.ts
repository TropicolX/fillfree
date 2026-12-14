import { Dexie, type Transaction } from 'dexie';
import { z } from 'zod';
import { PROVIDER_KINDS } from '../ai/providers';
import { AI_ERRORS } from '../errors/ai';
import { ERRORS, NAMED_ERRORS } from '../errors/errors';
import { dayOf } from '../app/applications/next-steps';
import { STEPS } from '../app/onboarding/steps';
import { logger } from '../lib/logger';
import { SITE_NAMES } from '../report/report';
import type { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { asksFirefox, FIREFOX_TOTALS, firefoxPermissions } from './on';

/**
 * The anonymous daily totals (SPEC 2.9), counted on the device a day at a time. What's counted is
 * this closed list and nothing else: a count is a number under one of its names, never a word a
 * person typed or a page held.
 */
export const COUNTED = [
  'applications sent',
  'interviews',
  'offers',
  // Setup (SPEC 4.1): each step reached and finished, how the resume went, and each kind of AI
  // connected, each counted once on a browser.
  ...STEPS.flatMap(({ id }) => [`setup reached: ${id}`, `setup finished: ${id}`] as const),
  'resume read',
  'resume not read',
  'resume skipped',
  ...PROVIDER_KINDS.map((kind) => `AI connected: ${kind}` as const),
  // Fills on each application site, by the name a report gives it: each run a fill started, and
  // finished where it reaches the end; the fields it filled, and those it left for the person.
  ...SITE_NAMES.flatMap(
    (site) =>
      [
        `fills started: ${site}`,
        `fills finished: ${site}`,
        `fields filled: ${site}`,
        `fields left: ${site}`,
      ] as const,
  ),
  // Errors by their codes (SPEC 4.15), each as it's shown, and on each site where there's one.
  ...[
    ...Object.values(ERRORS),
    ...Object.values(NAMED_ERRORS),
    ...Object.values(AI_ERRORS),
  ].flatMap(({ code }) => [
    `error ${code}` as const,
    ...SITE_NAMES.map((site) => `error ${code} on ${site}` as const),
  ]),
] as const;
const Counted = z.enum(COUNTED);
export type Counted = z.infer<typeof Counted>;

/** A name counted once on this browser, kept so it's never counted again here. */
export const CountedOnce = z.object({ name: Counted });
export type CountedOnce = z.infer<typeof CountedOnce>;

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
  /** Whether Firefox allows the totals, in its build; asked of Firefox where it isn't said. */
  allowed?: () => Promise<boolean>;
}

export class Totals {
  private readonly now: () => number;
  private readonly build: string | undefined;
  private readonly allowed: () => Promise<boolean>;

  constructor(
    private readonly db: AppDb,
    {
      now = Date.now,
      build,
      allowed = () => firefoxPermissions().contains(FIREFOX_TOTALS),
    }: TotalsOptions = {},
  ) {
    this.now = now;
    this.build = build;
    this.allowed = allowed;
  }

  /**
   * Adds `by` to what's counted today, while the totals are on, and nothing while they're off.
   * Made inside a wider change, it's counted once that change is kept, and not where it isn't. A
   * count that can't be kept is logged and never thrown, so what it counts goes on as it would.
   */
  count(counted: Counted, by = 1): Promise<void> {
    return this.whenKept(() =>
      this.logged(async () => {
        if (by === 0 || !(await this.on())) return;
        await this.db.transaction('rw', this.db.totals, () => this.add(counted, by));
      }),
    );
  }

  /**
   * Counts `counted` the first time it happens on this browser and never again here, as
   * `count` does: a setup step reached, say, however often it's reached. One that happens while
   * the totals are off is counted the first time it happens while they're on.
   */
  countOnce(counted: Counted): Promise<void> {
    return this.whenKept(() =>
      this.logged(async () => {
        if (!(await this.on())) return;
        const { countedOnce, totals } = this.db;
        // The name is kept as counted with its count, in one change, so it's never kept without it.
        await this.db.transaction('rw', countedOnce, totals, async () => {
          if ((await countedOnce.get(counted)) !== undefined) return;
          await countedOnce.add(CountedOnce.parse({ name: counted }));
          await this.add(counted, 1);
        });
      }),
    );
  }

  /** Runs a count now, or once a wider change it's made inside is kept, and not where it isn't. */
  private async whenKept(run: () => Promise<void>): Promise<void> {
    // Dexie types it as always there, but it's null outside a transaction.
    const within = Dexie.currentTransaction as Transaction | null;
    if (within !== null) {
      within.on('complete', () => {
        void Dexie.ignoreTransaction(run);
      });
      return;
    }
    await run();
  }

  /**
   * Turns the totals on or off, as settings' switch does in Chrome and Edge. Off, the days
   * counted and not sent go with it, in one change; the reports already sent stay, as they're
   * what went.
   */
  async turn(on: boolean): Promise<void> {
    const { settings, totals } = this.db;
    await this.db.transaction('rw', settings, totals, async () => {
      await new SettingsRepository(this.db).set('totalsOn', on);
      if (!on) await totals.clear();
    });
  }

  /**
   * Deletes the days counted and not sent, as Firefox's permission for the totals goes; the
   * reports already sent stay.
   */
  async forgetUnsent(): Promise<void> {
    await this.db.totals.clear();
  }

  /**
   * Whether the totals are counted, and so sent: in Firefox while Firefox allows them, and
   * elsewhere while fillfree's setting has them on.
   */
  async on(): Promise<boolean> {
    if (asksFirefox(this.build)) return this.allowed();
    return new SettingsRepository(this.db).get('totalsOn');
  }

  /** Runs a count, and logs it if it can't be kept rather than throwing. */
  private async logged(run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error) {
      logger.error('Totals: a count couldn’t be kept', error);
    }
  }

  /** Adds `by` to today's row, inside a change to the totals. */
  private async add(counted: Counted, by: number): Promise<void> {
    const day = dayOf(this.now());
    const { totals } = this.db;
    const counts = (await totals.get(day))?.counts ?? {};
    const next = { ...counts, [counted]: (counts[counted] ?? 0) + by };
    await totals.put(DayTotals.parse({ day, counts: next }));
  }
}
