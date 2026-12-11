import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anthropic } from '../ai/adapters/anthropic';
import { runTask } from '../ai/run-task';
import { Profile } from '../profiles/profile';
import { jobsLikeTask } from './jobs-like-the-role';

/**
 * Their AI naming the resume's jobs like the role applied for, from a real model: run with
 * LIVE_CHECKS=1 and an Anthropic key in LIVE_ENV_FILE (or the repo's .env). Skipped otherwise.
 */
function liveKey(): string | undefined {
  if (process.env['LIVE_CHECKS'] !== '1') return undefined;
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

const key = liveKey();

/** A made-up person who has kept a ship's watch, and done other work. */
const PROFILE = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  experience: [
    {
      id: 'j1',
      title: 'Deck Officer',
      company: 'Harbour Ferries',
      start: '2021-03',
      current: true,
      highlights: ['Officer of the watch on the night crossings'],
    },
    {
      id: 'j2',
      title: 'Second Mate',
      company: 'Northwind Freight',
      start: '2018-01',
      end: '2021-02',
      highlights: ['Kept the bridge watch on coastal cargo runs'],
    },
    {
      id: 'j3',
      title: 'Barista',
      company: 'Quayside Coffee',
      start: '2015-06',
      end: '2017-12',
    },
    {
      id: 'j4',
      title: 'Operations Coordinator',
      company: 'Brightwater Haulage',
      start: '2014-01',
      end: '2015-05',
      highlights: ['Booked crews and berths for the fleet'],
    },
  ],
});

describe.runIf(key)('jobs like the role named live', () => {
  const claude = anthropic({ id: 'live', apiKey: key ?? '' });

  it(
    'names the watchkeeping jobs for a watchkeeping role, and not the others',
    { timeout: 120_000 },
    async () => {
      const task = jobsLikeTask({
        profile: PROFILE,
        job: 'Deck Officer',
        company: 'Practice Studio',
      });
      if (task === undefined) throw new Error('No request.');

      const named = await runTask(task, {
        connected: [claude],
        log: { record: () => Promise.resolve() },
      });

      expect([...named].sort()).toEqual(['j1', 'j2']);
    },
  );
});
