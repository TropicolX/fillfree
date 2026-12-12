import { existsSync, readFileSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anthropic } from '../ai/adapters/anthropic';
import type { Usage } from '../ai/provider';
import { FLOOD, PARTS, PLANNER } from '../tailoring/tailor.fixture';
import type { Ask } from '../writing/rewrite';
import { writeAgain, writeLetter } from './letter';
import { AGAIN_OUTPUT_TOKENS, LETTER_OUTPUT_TOKENS } from './request';

/**
 * A live cover letter, opt-in as the adapters' checks are: LIVE_CHECKS=1 runs it, with the key
 * read from LIVE_ENV_FILE (or .env at the repo root). The key is never printed or put on a
 * command line. It checks the letter's shape and length, writes one of its paragraphs again,
 * and that each request stays within the tokens what it costs is worked out from.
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
    'has three or four paragraphs, and one again, within their tokens',
    { timeout: 300_000 },
    async () => {
      const claude = anthropic({ id: 'live', apiKey: key ?? '' });
      // Each request's tokens by its name, as a letter's tell-tales are rewritten in another.
      const used = new Map<string, { usage?: Usage; estimate: number }>();
      const ask: Ask = async (task) => {
        const answer = await task.run(claude);
        used.set(task.name, {
          ...(answer.usage === undefined ? {} : { usage: answer.usage }),
          estimate: task.needs.inputTokens ?? 0,
        });
        return answer.value;
      };
      const of = {
        job: { title: 'Transport Planner', company: 'Practice Studio', place: 'Leeds' },
        parts: PARTS,
        profile: PLANNER,
        profiles: [PLANNER],
        entries: [FLOOD],
        now: new Date('2026-12-12T12:00:00Z'),
      };
      const paragraphs = (await writeLetter(of, ask))?.paragraphs ?? [];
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
      const wrote = used.get('write a cover letter');
      expect(wrote?.usage?.inputTokens).toBeLessThanOrEqual(wrote?.estimate ?? 0);
      expect(wrote?.usage?.outputTokens).toBeLessThanOrEqual(LETTER_OUTPUT_TOKENS);

      const again = await writeAgain(of, paragraphs, 1, ask);
      expect(again?.from).toEqual(paragraphs[1]?.from);
      expect(again?.words.split(/\s+/).length).toBeGreaterThan(20);
      const rewrote = used.get('write a cover letter’s paragraph again');
      expect(rewrote?.usage?.inputTokens).toBeLessThanOrEqual(rewrote?.estimate ?? 0);
      expect(rewrote?.usage?.outputTokens).toBeLessThanOrEqual(AGAIN_OUTPUT_TOKENS);
    },
  );
});
