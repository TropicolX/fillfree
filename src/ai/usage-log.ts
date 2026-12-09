import { z } from 'zod';
import type { AppDb } from '../storage/db';
import { PROVIDER_ERROR_KINDS } from './errors';
import { PROVIDER_KINDS } from './providers';

/**
 * The application a request was for, where it was the agent's (SPEC 4.9: "The usage log counts
 * model requests per application"): its page, as the tracker keys it (`pageOf`), and its title.
 */
export const UsageApplication = z.object({
  address: z.string().min(1),
  title: z.string().max(300),
});
export type UsageApplication = z.infer<typeof UsageApplication>;

/** One request fillfree made to a provider (SPEC 3: a local per-provider usage log). */
export const UsageEntry = z.object({
  /** Assigned by the database, in the order requests were made. */
  seq: z.number().int().positive(),
  at: z.number().int().nonnegative(),
  connectionId: z.string().min(1),
  kind: z.enum(PROVIDER_KINDS),
  /** The model that answered; empty when the request failed before one did. */
  model: z.string(),
  /** Which task asked, as the log names it ("tailor resume"). */
  task: z.string().min(1),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  outcome: z.enum(['ok', ...PROVIDER_ERROR_KINDS]),
  application: UsageApplication.optional(),
});
export type UsageEntry = z.infer<typeof UsageEntry>;

/** How long the log keeps a request. */
export const KEEP_MS = 90 * 24 * 60 * 60 * 1000;

export interface ConnectionUsage {
  connectionId: string;
  /** What kind of connection it is, from its latest request: it may have been removed since. */
  kind: UsageEntry['kind'];
  requests: number;
  inputTokens: number;
  outputTokens: number;
  /** Failed requests by what went wrong. */
  failures: Partial<Record<UsageEntry['outcome'], number>>;
}

/** The requests made for one application, with when the last was. */
export interface ApplicationUsage extends UsageApplication {
  requests: number;
  last: number;
}

/** The usage log, kept in the main database (so export, import and delete-all cover it). */
export class UsageLog {
  constructor(
    private readonly db: AppDb,
    private readonly now: () => number = Date.now,
  ) {}

  /** Adds one request, and forgets requests older than 90 days. */
  async record(entry: Omit<UsageEntry, 'seq' | 'at'>): Promise<void> {
    const at = this.now();
    await this.db.transaction('rw', this.db.usage, async () => {
      await this.db.usage.add({ ...entry, at });
      await this.db.usage
        .where('at')
        .below(at - KEEP_MS)
        .delete();
    });
  }

  /**
   * The latest requests since `since`, newest first, for the log in settings. Old requests are
   * forgotten only when a new one is recorded, so after a long break some are still stored: the
   * time asked for keeps them out, as it does from `summary`.
   */
  recent(since: number, limit = 50): Promise<UsageEntry[]> {
    return this.db.usage.where('at').aboveOrEqual(since).reverse().limit(limit).toArray();
  }

  /** Each connection's requests, tokens and failures since `since`. */
  async summary(since: number): Promise<ConnectionUsage[]> {
    const byConnection = new Map<string, ConnectionUsage>();
    await this.db.usage
      .where('at')
      .aboveOrEqual(since)
      .each((entry) => {
        const usage = byConnection.get(entry.connectionId) ?? {
          connectionId: entry.connectionId,
          kind: entry.kind,
          requests: 0,
          inputTokens: 0,
          outputTokens: 0,
          failures: {},
        };
        usage.kind = entry.kind;
        usage.requests += 1;
        usage.inputTokens += entry.inputTokens;
        usage.outputTokens += entry.outputTokens;
        if (entry.outcome !== 'ok') {
          usage.failures[entry.outcome] = (usage.failures[entry.outcome] ?? 0) + 1;
        }
        byConnection.set(entry.connectionId, usage);
      });
    return [...byConnection.values()];
  }

  /** Each application's requests since `since`, the one worked on last first. */
  async applications(since: number): Promise<ApplicationUsage[]> {
    const byPage = new Map<string, ApplicationUsage>();
    await this.db.usage
      .where('at')
      .aboveOrEqual(since)
      .each(({ application, at }) => {
        if (application === undefined) return;
        const usage = byPage.get(application.address) ?? { ...application, requests: 0, last: at };
        usage.requests += 1;
        usage.last = at;
        // The title as it was last shown: a run carried on later may know it better.
        if (application.title !== '') usage.title = application.title;
        byPage.set(application.address, usage);
      });
    return [...byPage.values()].sort((a, b) => b.last - a.last);
  }
}
