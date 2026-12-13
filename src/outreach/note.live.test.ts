import { existsSync, readFileSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anthropic } from '../ai/adapters/anthropic';
import { OF } from '../letters/letter.fixture';
import type { Ask } from '../writing/rewrite';
import { writeNote } from './note';
import { NOTE_OUTPUT_TOKENS, type NoteOf } from './note-request';

/**
 * Live notes, opt-in as the letter's check is: LIVE_CHECKS=1 runs it, with the key read from
 * LIVE_ENV_FILE (or .env at the repo root). The key is never printed or put on a command line.
 * Three notes, to three people, each checked for its shape and length, an ask that names no
 * length of time (a figure their pages don't hold), and its tokens.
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

/** A length of time asked for: "15 minutes", "a 20-minute call", "half an hour". */
const LENGTH =
  /(?:\b\d+|\b(?:five|ten|fifteen|twenty|thirty|forty-five))[\s-]*min|\bhalf an hour\b|\ban hour\b/iu;

const TO: readonly NoteOf[] = [
  { ...OF, role: 'Recruiter', applied: true, why: 'I grew up on their deliveries.' },
  {
    ...OF,
    role: 'Head of Planning',
    applied: false,
    why: 'I’d like to hear how the planning team works before I apply.',
  },
  { ...OF, role: 'Hiring manager', applied: true, why: '' },
];

describe.runIf(key)('a note to someone at the company, live', () => {
  it(
    'is a few sentences between fillfree’s greeting and their name, its ask unmeasured',
    { timeout: 300_000 },
    async () => {
      const claude = anthropic({ id: 'live', apiKey: key ?? '' });
      const outputs: number[] = [];
      const ask: Ask = async (task) => {
        const answer = await task.run(claude);
        if (answer.usage !== undefined) outputs.push(answer.usage.outputTokens);
        return answer.value;
      };
      for (const of of TO) {
        const note = await writeNote(of, 'Ama Mensah', ask);
        expect(note).toBeDefined();
        const { subject = '', message = '' } = note ?? {};
        expect(message.startsWith('Hi Ama,\n\n')).toBe(true);
        expect(message.endsWith('\n\nInes')).toBe(true);
        const words = message.split(/\s+/u).length;
        expect(words).toBeLessThanOrEqual(130);
        expect(message).not.toMatch(/\[[A-Z]\d+\]/u);
        expect(subject.split(/\s+/u).length).toBeLessThanOrEqual(10);
        expect(`${subject}\n${message}`).not.toMatch(LENGTH);
      }
      expect(outputs.every((used) => used <= NOTE_OUTPUT_TOKENS)).toBe(true);
    },
  );
});
