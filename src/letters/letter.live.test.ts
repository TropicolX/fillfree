import { existsSync, readFileSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anthropic } from '../ai/adapters/anthropic';
import type { Usage } from '../ai/provider';
import { FLOOD, PARTS, PLANNER } from '../tailoring/tailor.fixture';
import { writeLetter } from './letter';
import { LETTER_OUTPUT_TOKENS } from './request';

/**
 * A live cover letter, opt-in as the adapters' checks are: LIVE_CHECKS=1 runs it, with the key
 * read from LIVE_ENV_FILE (or .env at the repo root). The key is never printed or put on a
 * command line. It checks the letter's shape and length, and that it stays within the tokens
 * what a letter costs is worked out from.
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

describe.runIf(key)('a cover letter, live', () => {
  it(
    'is three or four paragraphs, opening to closing, within its tokens',
    { timeout: 180_000 },
    async () => {
      const claude = anthropic({ id: 'live', apiKey: key ?? '' });
      let usage: Usage | undefined;
      let estimate = 0;
      const letter = await writeLetter(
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
      const paragraphs = letter?.paragraphs ?? [];
      const words = paragraphs.flatMap((paragraph) => paragraph.words.split(/\s+/)).length;
      expect(paragraphs.length).toBeGreaterThanOrEqual(3);
      expect(paragraphs.length).toBeLessThanOrEqual(4);
      expect(paragraphs[0]?.from).toEqual({ part: 'opening' });
      expect(paragraphs.at(-1)?.from).toEqual({ part: 'closing' });
      // A paragraph between tells a job, a project or a story it was sent.
      for (const { from } of paragraphs.slice(1, -1)) {
        expect(['job', 'project', 'story']).toContain(from.part);
      }
      expect(words).toBeGreaterThan(150);
      expect(words).toBeLessThan(400);
      expect(usage?.inputTokens).toBeLessThanOrEqual(estimate);
      expect(usage?.outputTokens).toBeLessThanOrEqual(LETTER_OUTPUT_TOKENS);
    },
  );
});
