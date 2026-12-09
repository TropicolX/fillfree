import { describe, expect, it } from 'vitest';
import { REASONS, taughtBy } from './not-quite';
import type { Voice } from './voice';

/* What each "Not quite me" reason teaches fillfree (DESIGN 6). */

/** Writing whose sentences run about this many words. */
const running = (words: number): Voice => ({ sentences: { words } });

describe('what “Not quite me” teaches', () => {
  it('offers four reasons, in the card’s order', () => {
    expect(REASONS).toEqual(['formal', 'long', 'untrue', 'much']);
  });

  it('takes “too formal” as everyday words, whatever they chose before', () => {
    expect(taughtBy('formal', { tone: 'formal' }, {})).toEqual({ chosen: { tone: 'everyday' } });
  });

  it('takes “too long” as sentences a band shorter than they are now, chosen over found', () => {
    expect(taughtBy('long', { sentences: 'long' }, running(6))).toEqual({
      chosen: { sentences: 'medium' },
    });
    expect(taughtBy('long', { sentences: 'medium' }, running(30))).toEqual({
      chosen: { sentences: 'short' },
    });
    // Found in their writing where they haven't chosen: long sentences, then nothing to go on.
    expect(taughtBy('long', {}, running(30))).toEqual({ chosen: { sentences: 'medium' } });
    expect(taughtBy('long', {}, {})).toEqual({ chosen: { sentences: 'short' } });
  });

  it('takes “too much” and “not true” as keeping closer to how they said it', () => {
    expect(taughtBy('much', {}, {})).toEqual({ polish: 'close' });
    expect(taughtBy('untrue', { tone: 'formal' }, running(30))).toEqual({ polish: 'close' });
  });
});
