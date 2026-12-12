import { existsSync, readFileSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anthropic } from '../ai/adapters/anthropic';
import type { Usage } from '../ai/provider';
import { TAILOR_OUTPUT_TOKENS, tailor } from './tailor';
import { FLOOD, PARTS, PLANNER } from './tailor.fixture';

/**
 * A live tailoring, opt-in as the adapters' checks are: LIVE_CHECKS=1 runs it, with the key read
 * from LIVE_ENV_FILE (or .env at the repo root). The key is never printed or put on a command line.
 * It checks the answer holds up, and stays within the tokens what a tailoring costs is worked out
 * from.
 */
function liveKey(): string | undefined {
  if (process.env['LIVE_CHECKS'] !== '1') return undefined;
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

const key = liveKey();

// Node gives each of a server's addresses 250 ms to connect before trying the next, and a slow
// first connection can run out on all of them. The browser's fetch has no such limit.
setDefaultAutoSelectFamilyAttemptTimeout(2_000);

describe.runIf(key)('a tailoring, live', () => {
  it('holds up, within the tokens its price is worked out from', { timeout: 180_000 }, async () => {
    const claude = anthropic({ id: 'live', apiKey: key ?? '' });
    let usage: Usage | undefined;
    let estimate = 0;
    const { changes } = await tailor(
      {
        job: { title: 'Transport Planner', company: 'Practice Studio', place: 'Leeds' },
        parts: PARTS,
        profile: PLANNER,
        profiles: [PLANNER],
        entries: [FLOOD],
        now: new Date('2026-12-12T12:00:00Z'),
      },
      async (task) => {
        estimate = task.needs.inputTokens ?? 0;
        const answer = await task.run(claude);
        usage = answer.usage;
        return answer.value;
      },
    );
    expect(changes.filter(({ kind }) => kind === 'rewrite').length).toBeGreaterThan(0);
    expect(usage?.inputTokens).toBeLessThanOrEqual(estimate);
    expect(usage?.outputTokens).toBeLessThanOrEqual(TAILOR_OUTPUT_TOKENS);
  });
});
