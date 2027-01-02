import type { Connection } from './connection';
import { FREE_CONNECTION_ID } from './connection';
import type { Connections } from './connections';
import { lastMidnight } from './errors';
import type { FreeRequests } from './models';
import type { ProviderKind } from './providers';
import { isFree, isSpent } from './spent';
import type { UsageLog } from './usage-log';

/*
 * What's left of each free AI's allowance today (SPEC 4.9's "Show what's left"): from the
 * provider where it says (OpenRouter's key record), else from fillfree's own count and the limit
 * the provider publishes or named as it last refused, and where neither is known, only today's
 * count, with nothing made up.
 */

/** A free AI's allowance today, as far as it's known. */
export interface Allowance {
  /** The connection's id. */
  id: string;
  /** Requests fillfree sent it today, by its own count, since its provider's day began. */
  used: number;
  /** How many requests its day holds, where that's known. */
  limit?: number;
  /** How many are left today, where that's known. */
  left?: number;
}

/**
 * Kinds with no daily allowance to run out of: those that run on the person's own computer, and a
 * Claude plan, whose limit isn't by the day.
 */
const NOT_BY_THE_DAY: ReadonlySet<ProviderKind> = new Set([
  'desktop',
  'chrome-ai',
  'ollama',
  'lm-studio',
  'local',
]);

/** Whether a connection has a daily allowance at all. */
export const hasAllowance = ({ kind }: Pick<Connection, 'kind'>): boolean =>
  !NOT_BY_THE_DAY.has(kind);

/** Where each provider's day begins; any other's, by the person's own clock. */
const DAY_ZONE: Partial<Record<ProviderKind, string>> = {
  openrouter: 'UTC',
  gemini: 'America/Los_Angeles',
};

/**
 * OpenRouter's free models' published limit a day before any credits are bought (its docs, read
 * 2026-12-02: 50, or 1,000 with 10 bought), for when its own record can't be read and it hasn't
 * named another.
 */
const OPENROUTER_FREE_DAY = 50;

export interface AllowanceSources {
  connections: Pick<Connections, 'connected' | 'spent' | 'limits'>;
  usage: Pick<UsageLog, 'summary'>;
  /** OpenRouter's record of the free connection's requests today (`freeRequestsToday`). */
  freeRequests: () => Promise<FreeRequests>;
  /** The time now; fixed in tests. */
  now?: number;
}

/**
 * Each free AI the person connected that has a daily allowance, with what's known of it today, in
 * the order they connected them.
 */
export async function allowancesToday({
  connections,
  usage,
  freeRequests,
  now = Date.now(),
}: AllowanceSources): Promise<Allowance[]> {
  const [list, spent, limits] = await Promise.all([
    connections.connected(),
    connections.spent(),
    connections.limits(),
  ]);
  // An AI on the person's computer has no allowance: it isn't one to count.
  const free = list.filter(
    (connection) =>
      isFree({ id: connection.id, ref: { kind: connection.kind } }) && hasAllowance(connection),
  );
  // Each provider's requests since its own day began, read once a day's start.
  const counted = new Map<number, Promise<Map<string, number>>>();
  const usedSince = (since: number) => {
    let byConnection = counted.get(since);
    if (byConnection === undefined) {
      byConnection = usage
        .summary(since)
        .then(
          (totals) => new Map(totals.map(({ connectionId, requests }) => [connectionId, requests])),
        );
      counted.set(since, byConnection);
    }
    return byConnection;
  };
  return Promise.all(
    free.map(async (connection): Promise<Allowance> => {
      const used = (await usedSince(dayBegan(connection, now))).get(connection.id) ?? 0;
      const allowance = await told(connection.id, used, limits[connection.id], freeRequests);
      // A used-up one has none left till it comes back, whatever was counted.
      return isSpent(spent, connection.id, now) ? { ...allowance, left: 0 } : allowance;
    }),
  );
}

/** When the connection's provider's day began. */
export function dayBegan({ kind }: Pick<Connection, 'kind'>, now: number): number {
  const zone = DAY_ZONE[kind];
  if (zone !== undefined) return lastMidnight(zone, now);
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  return midnight.getTime();
}

/** What's known of one AI's allowance: what its provider says, or else its limit less the count. */
async function told(
  id: string,
  used: number,
  named: number | undefined,
  freeRequests: () => Promise<FreeRequests>,
): Promise<Allowance> {
  if (id === FREE_CONNECTION_ID) {
    try {
      const { limit, remaining } = await freeRequests();
      return { id, used, limit, left: remaining };
    } catch {
      // Its own record couldn't be read: fillfree's count, against what it knows of the limit.
    }
  }
  const limit = named ?? (id === FREE_CONNECTION_ID ? OPENROUTER_FREE_DAY : undefined);
  return limit === undefined ? { id, used } : { id, used, limit, left: Math.max(0, limit - used) };
}
