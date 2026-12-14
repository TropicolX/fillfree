import { DAY_MS, dayOf } from './day';
import { FOLDED } from './fold';

/*
 * The running totals, for anyone to read (SPEC 2.9), so any number quoted from them can be
 * checked: everything added since the first report, and each of the last 30 days. They're as
 * installs reported them, and the answer says so.
 */

export interface PublicTotals {
  readonly as: 'reported by installs';
  /** Every name, with all that's been added to it. */
  readonly total: Readonly<Record<string, number>>;
  /** The last 30 days in UTC, today's among them, each with what was added that day. */
  readonly days: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

/** The days shown one by one. */
export const DAYS_SHOWN = 30;

/** How long an answer is kept at the edge, so reading the totals rarely reaches the database. */
export const KEPT_SECONDS = 300;

/** The days shown one by one at `now`, oldest first, as `2026-12-13`: today is the last. */
export const daysShownAt = (now: Date): string[] =>
  Array.from({ length: DAYS_SHOWN }, (_, i) =>
    dayOf(new Date(now.getTime() - (DAYS_SHOWN - 1 - i) * DAY_MS)),
  );

/** The totals as they stand at `now`. */
export async function readTotals(db: D1Database, now: Date): Promise<PublicTotals> {
  const [since = dayOf(now)] = daysShownAt(now);
  const [all, recent] = await db.batch<{ day?: string; name: string; n: number }>([
    // The running totals and the days not yet folded into them (fold.ts), in one statement, so
    // a fold can't land between reading the two and count a day twice.
    db.prepare(
      `SELECT name, SUM(n) AS n FROM (
        SELECT name, n FROM running UNION ALL SELECT name, n FROM totals WHERE day > ${FOLDED}
      ) GROUP BY name ORDER BY name`,
    ),
    db.prepare('SELECT day, name, n FROM totals WHERE day >= ?1 ORDER BY day, name').bind(since),
  ]);
  const total: Record<string, number> = {};
  for (const { name, n } of all?.results ?? []) total[name] = n;
  const days: Record<string, Record<string, number>> = {};
  for (const { day, name, n } of recent?.results ?? []) {
    if (day !== undefined) (days[day] ??= {})[name] = n;
  }
  return { as: 'reported by installs', total, days };
}

/**
 * Answers from the edge's cache where it has the answer, and otherwise makes it and keeps it there,
 * so reading the totals, in any form, rarely reaches the database. The key is the address without
 * its query, so no query string can make a request reach the database.
 */
export async function fromEdge(
  request: Request,
  headers: Record<string, string>,
  make: () => Promise<string>,
): Promise<Response> {
  const url = new URL(request.url);
  const key = new Request(`${url.origin}${url.pathname}`);
  const cache = caches.default;
  const kept = await cache.match(key);
  if (kept !== undefined) return kept;
  const response = new Response(await make(), {
    headers: { ...headers, 'Cache-Control': `public, max-age=${String(KEPT_SECONDS)}` },
  });
  await cache.put(key, response.clone());
  return response;
}

/** The totals as JSON. */
export const answerTotals = (
  request: Request,
  db: D1Database,
  now: Date,
  headers: Record<string, string>,
): Promise<Response> =>
  fromEdge(request, { ...headers, 'Content-Type': 'application/json; charset=utf-8' }, async () =>
    JSON.stringify(await readTotals(db, now)),
  );
