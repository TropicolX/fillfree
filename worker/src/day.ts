/** A time's day in UTC, as `2026-12-13`: the totals' days, which sort as they fall. */
export const dayOf = (time: Date): string => time.toISOString().slice(0, 10);

/** A day in milliseconds. */
export const DAY_MS = 24 * 60 * 60 * 1000;
