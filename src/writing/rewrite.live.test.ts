import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anthropic } from '../ai/adapters/anthropic';
import { runTask } from '../ai/run-task';
import { rewriteTask, withRewrites } from './rewrite';
import { claiming } from './claims';
import { alsoTripped, tellTalesIn } from './tell-tales';

/**
 * A live check of the tell-tale rewrite (SPEC 4.14), opt-in as the others are: LIVE_CHECKS=1 runs
 * it, with the key read from LIVE_ENV_FILE (or .env at the repo root), never printed.
 */
function liveKey(): string | undefined {
  if (process.env['LIVE_CHECKS'] !== '1') return undefined;
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

const key = liveKey();

/** A made-up deckhand's draft with each tell-tale in it, between two sentences with none. */
const FIRST = 'I ran the night rota at Harbour Ferries for a year.';
const LAST = 'Every crossing that winter sailed on time.';
const DRAFT = [
  FIRST,
  'I’m passionate about safe crossings, and I thrive in a fast-paced harbour!',
  'When two deckhands left, I not only redrew the rota but also trained the new starters.',
  'I checked the radar, the lights and the radio.',
  'I briefed the crew, the cook and the mate.',
  LAST,
].join(' ');

describe.runIf(key)('tell-tale sentences rewritten live', () => {
  it(
    'takes a rewrite for each, so nothing trips, and every other sentence is as it was',
    { timeout: 120_000 },
    async () => {
      const tripped = tellTalesIn(DRAFT);
      expect(tripped).toHaveLength(4);
      const claude = anthropic({ id: 'live', apiKey: key ?? '' });
      const { sentences } = await runTask(rewriteTask(DRAFT, tripped), {
        connected: [claude],
        log: { record: () => Promise.resolve() },
      });
      const result = withRewrites(DRAFT, tripped, sentences);
      // A buzzword or a list of three can't be mended in code: gone, its rewrite was taken.
      expect(tellTalesIn(result)).toEqual([]);
      expect(result.startsWith(`${FIRST} `)).toBe(true);
      expect(result.endsWith(` ${LAST}`)).toBe(true);
    },
  );

  it(
    'takes a rewrite of a sentence that claims more than they told fillfree, held to their words',
    { timeout: 120_000 },
    async () => {
      const theirs = 'The skipper was ill, so I helped the mate bring the night crossing in.';
      const draft = `I led the night crossing when the skipper was ill. ${LAST}`;
      const claims = claiming(draft, theirs);
      const tripped = alsoTripped(tellTalesIn(draft, theirs), claims, 'a stronger claim');
      expect(tripped).toHaveLength(1);
      const claude = anthropic({ id: 'live', apiKey: key ?? '' });
      const { sentences } = await runTask(rewriteTask(draft, tripped, theirs), {
        connected: [claude],
        log: { record: () => Promise.resolve() },
      });
      const result = withRewrites(draft, tripped, sentences, theirs);
      // Code can't mend a claim: gone, the rewrite was taken.
      expect(claiming(result, theirs)).toEqual([]);
      expect(result.endsWith(` ${LAST}`)).toBe(true);
    },
  );
});
