import { describe, expect, it } from 'vitest';
import { FREE_CONNECTION_ID, type Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import type { ApplicationUsage } from '../../ai/usage-log';
import { allowanceToday } from './allowance-today';

/* Today's free allowance for the queue, with stand-ins for the connections, the log and OpenRouter. */

const NOW = Date.UTC(2026, 11, 2, 15);
const DAY = 24 * 60 * 60 * 1000;

const connection = (id: string, kind: Connection['kind'], label?: string): Connection => ({
  id,
  kind,
  model: `${id}-model`,
  capabilities: DEFAULT_CAPABILITIES[kind],
  ...(label === undefined ? {} : { label }),
});

const worked = (address: string, requests: number): ApplicationUsage => ({
  address,
  title: '',
  requests,
  last: NOW - DAY,
});

function today(list: Connection[], applications: ApplicationUsage[]) {
  const asked: number[] = [];
  const sources = {
    connections: {
      connected: () => Promise.resolve(list),
      spent: () => Promise.resolve({}),
      limits: () => Promise.resolve({ home: 250 }),
    },
    usage: {
      summary: () => Promise.resolve([]),
      applications: (since: number) => {
        asked.push(since);
        return Promise.resolve(applications);
      },
    },
    freeRequests: () => Promise.resolve({ used: 25, limit: 50, remaining: 25 }),
    now: NOW,
  };
  return { result: allowanceToday(sources), asked };
}

describe('today’s free allowance for the queue', () => {
  it('names each free AI the agent can run on as Settings does, and leaves out one too light to', async () => {
    const { result } = today(
      [
        connection(FREE_CONNECTION_ID, 'openrouter'),
        connection('home', 'gemini', 'Home Gemini'),
        connection('nano', 'chrome-ai'),
      ],
      [],
    );

    expect(await result).toEqual({
      allowances: [
        {
          id: FREE_CONNECTION_ID,
          name: 'the free AI with OpenRouter',
          used: 0,
          limit: 50,
          left: 25,
        },
        { id: 'home', name: 'Home Gemini', used: 0, limit: 250, left: 250 },
      ],
    });
  });

  it('says nothing where the agent can run on an AI on the person’s computer, which no allowance limits', async () => {
    const { result } = today(
      [connection(FREE_CONNECTION_ID, 'openrouter'), connection('ollama', 'ollama')],
      [],
    );

    expect(await result).toEqual({ allowances: [] });
  });

  it('averages the requests an application has taken over the last 30 days, of those that took any', async () => {
    const { result, asked } = today(
      [connection(FREE_CONNECTION_ID, 'openrouter')],
      [
        worked('https://a.example/1', 9),
        worked('https://b.example/2', 0),
        worked('https://c.example/3', 12),
      ],
    );

    expect((await result).average).toBe(10.5);
    expect(asked).toEqual([NOW - 30 * DAY]);
  });
});
