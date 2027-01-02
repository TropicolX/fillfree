import { describe, expect, it } from 'vitest';
import { allowancesToday, type AllowanceSources } from './allowance';
import { FREE_CONNECTION_ID, type Connection } from './connection';
import { DEFAULT_CAPABILITIES } from './connections';
import { ProviderError } from './errors';
import type { ConnectionUsage } from './usage-log';

/* What's left of each free AI's allowance today, with stand-ins for the log and the provider. */

/** 2 December 2026, 15:00 UTC: 07:00 in Pacific time, so Gemini's day began at 08:00 UTC. */
const NOW = Date.UTC(2026, 11, 2, 15);
const UTC_DAY = Date.UTC(2026, 11, 2);
const PACIFIC_DAY = Date.UTC(2026, 11, 2, 8);

const connection = (id: string, kind: Connection['kind']): Connection => ({
  id,
  kind,
  model: `${id}-model`,
  capabilities: DEFAULT_CAPABILITIES[kind],
});
const free = connection(FREE_CONNECTION_ID, 'openrouter');
const google = connection('google', 'gemini');

const total = (connectionId: string, requests: number): ConnectionUsage => ({
  connectionId,
  kind: 'gemini',
  requests,
  inputTokens: 0,
  outputTokens: 0,
  failures: {},
});

/** The sources, with each day's counts by when it began, and what OpenRouter's record says. */
function sources(
  list: Connection[],
  {
    counts = {},
    limits = {},
    spent = {},
    record = () => Promise.reject(new ProviderError('network', 'Offline.')),
  }: {
    counts?: Record<number, ConnectionUsage[]>;
    limits?: Record<string, number>;
    spent?: Record<string, number>;
    record?: AllowanceSources['freeRequests'];
  } = {},
) {
  const asked: number[] = [];
  const given: AllowanceSources = {
    connections: {
      connected: () => Promise.resolve(list),
      spent: () => Promise.resolve(spent),
      limits: () => Promise.resolve(limits),
    },
    usage: {
      summary: (since) => {
        asked.push(since);
        return Promise.resolve(counts[since] ?? []);
      },
    },
    freeRequests: record,
    now: NOW,
  };
  return { given, asked };
}

describe('what’s left of each free AI’s allowance today', () => {
  it('takes it from OpenRouter’s own record for the free models, as it says', async () => {
    const { given } = sources([free], {
      counts: { [UTC_DAY]: [total(FREE_CONNECTION_ID, 9)] },
      record: () => Promise.resolve({ used: 12, limit: 50, remaining: 38 }),
    });

    expect(await allowancesToday(given)).toEqual([
      { id: FREE_CONNECTION_ID, used: 9, limit: 50, left: 38 },
    ]);
  });

  it('counts the rest from fillfree’s own log, against the limit the provider named as it refused', async () => {
    const { given, asked } = sources([google], {
      counts: { [PACIFIC_DAY]: [total('google', 40)] },
      limits: { google: 250 },
    });

    expect(await allowancesToday(given)).toEqual([
      { id: 'google', used: 40, limit: 250, left: 210 },
    ]);
    // Gemini's day begins at midnight Pacific.
    expect(asked).toEqual([PACIFIC_DAY]);
  });

  it('counts OpenRouter’s against its published 50 a day where its record can’t be read and it named none', async () => {
    const counts = { [UTC_DAY]: [total(FREE_CONNECTION_ID, 12)] };

    expect(await allowancesToday(sources([free], { counts }).given)).toEqual([
      { id: FREE_CONNECTION_ID, used: 12, limit: 50, left: 38 },
    ]);
    // Once it has named its limit (1,000, with credits bought), that's the one.
    expect(
      await allowancesToday(
        sources([free], { counts, limits: { [FREE_CONNECTION_ID]: 1_000 } }).given,
      ),
    ).toEqual([{ id: FREE_CONNECTION_ID, used: 12, limit: 1_000, left: 988 }]);
  });

  it('gives only today’s count where no limit is known, as for a Gemini key that hasn’t refused yet', async () => {
    const plan = connection('chatgpt', 'chatgpt');
    const { given } = sources([google, plan], {
      counts: { [PACIFIC_DAY]: [total('google', 3)] },
    });

    expect(await allowancesToday(given)).toEqual([
      { id: 'google', used: 3 },
      { id: 'chatgpt', used: 0 },
    ]);
  });

  it('leaves out an AI on the person’s own computer and a Claude plan, which have no daily allowance', async () => {
    const { given } = sources(
      [
        ...[connection('ollama', 'ollama'), connection('nano', 'chrome-ai')],
        ...[connection('desktop', 'desktop'), google],
      ],
      {
        counts: { [PACIFIC_DAY]: [total('google', 3)] },
      },
    );

    expect(await allowancesToday(given)).toEqual([{ id: 'google', used: 3 }]);
  });

  it('has none left on one used up till it comes back, and leaves out keys the person pays for', async () => {
    const { given } = sources([connection('mine', 'anthropic'), google], {
      counts: { [PACIFIC_DAY]: [total('google', 20)] },
      limits: { google: 250 },
      spent: { google: Date.UTC(2026, 11, 3, 8) },
    });

    expect(await allowancesToday(given)).toEqual([{ id: 'google', used: 20, limit: 250, left: 0 }]);
  });
});
