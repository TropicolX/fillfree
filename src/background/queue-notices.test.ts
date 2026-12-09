import { describe, expect, it } from 'vitest';
import type { Notice } from '../app/panel/agent-notice';
import { QueueItem } from '../queue/item';
import { sumUp } from './queue-notices';

/* The queue summed up once it's done, over stand-ins for its settings and its rows. */

const row = (title: string, why: string, updatedAt: number) =>
  QueueItem.parse({
    id: title,
    createdAt: 1,
    updatedAt,
    address: 'https://job-boards.greenhouse.io/northwind/jobs/7',
    title,
    state: why === 'bot-check' ? 'paused' : 'ended',
    why,
  });

describe('the queue summed up', () => {
  it('counts what it worked on since the last summing up, so one carried on after isn’t counted twice', async () => {
    let from = 1_000;
    const settings = {
      get: () => Promise.resolve(from) as never,
      set: (_key: string, value: unknown) => Promise.resolve((from = value as number)),
    };
    let rows = [
      row('Fleet Planner', 'sent', 1_500),
      row('Dock Scheduler', 'sent', 1_600),
      row('Route Analyst', 'bot-check', 1_700),
    ];
    const told: Notice[] = [];
    const queue = { all: () => Promise.resolve(rows) };

    await sumUp(
      settings as never,
      queue,
      (notice) => told.push(notice),
      () => 2_000,
    );
    // The person carries the paused one on, and it's sent.
    rows = [...rows.slice(0, 2), row('Route Analyst', 'sent', 2_500)];
    await sumUp(
      settings as never,
      queue,
      (notice) => told.push(notice),
      () => 3_000,
    );

    expect(told.map(({ message }) => message)).toEqual(['2 sent. 1 needs you.', '1 sent.']);
    expect(from).toBe(3_000);
  });
});
