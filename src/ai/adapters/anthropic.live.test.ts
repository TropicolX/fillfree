import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { StreamEvent } from '../provider';
import { anthropic } from './anthropic';

/**
 * Live checks against Anthropic's API (SPEC 6), opt-in: LIVE_CHECKS=1 runs them, with the key read
 * from LIVE_ENV_FILE (or .env at the repo root). The key is never printed or put on a command line.
 */
function liveKey(): string | undefined {
  if (process.env['LIVE_CHECKS'] !== '1') return undefined;
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../../../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

const key = liveKey();
const ask = (content: string) => ({ messages: [{ role: 'user' as const, content }] });

describe.runIf(key)('the Anthropic adapter, live', () => {
  const claude = anthropic({ id: 'live', apiKey: key ?? '' });

  it('answers in text', { timeout: 120_000 }, async () => {
    const answer = await claude.text({
      ...ask('Reply with the single word: ready'),
      maxOutputTokens: 2_000,
    });
    expect(answer.text.toLowerCase()).toContain('ready');
    expect(answer.usage?.outputTokens).toBeGreaterThan(0);
  });

  it('fills a schema', { timeout: 120_000 }, async () => {
    const answer = await claude.structured({
      ...ask(
        'The job posting asks for 5 years of Figma and some Kotlin. List the skills it names.',
      ),
      name: 'skills',
      schema: z.object({ skills: z.array(z.string()) }),
    });
    expect(answer.value.skills.join(' ').toLowerCase()).toContain('figma');
  });

  it('streams', { timeout: 120_000 }, async () => {
    const events: StreamEvent[] = [];
    for await (const event of claude.stream(ask('Count from 1 to 5, digits only.')))
      events.push(event);
    expect(events.some((event) => event.type === 'text')).toBe(true);
    const last = events.at(-1);
    expect(last?.type).toBe('done');
    expect(last?.type === 'done' ? last.model : '').toContain('claude');
  });

  it('searches the web, and gives the pages it found', { timeout: 180_000 }, async () => {
    // No employer named: any posting on a board fillfree reads will do (a cent or two a search).
    const answer = await claude.search?.({
      ...ask(
        'Search the web for one software engineering job posted on job-boards.greenhouse.io, ' +
          'and reply with its address only.',
      ),
      maxSearches: 2,
    });
    expect(answer?.searches).toBeGreaterThan(0);
    expect(answer?.sources.some(({ url }) => url.includes('greenhouse.io'))).toBe(true);
  });

  it('says a wrong key is a sign-in problem', { timeout: 60_000 }, async () => {
    const wrong = anthropic({ id: 'wrong', apiKey: 'sk-ant-api03-not-a-real-key' });
    await expect(wrong.text(ask('hi'))).rejects.toMatchObject({ kind: 'auth' });
  });
});
