import { foundIn, type Polish, type Voice, type VoiceChoice } from './voice';

/*
 * "Not quite me" (SPEC 4.14; DESIGN 6): the one reason someone who won't rewrite a draft gives
 * for it, and what each teaches fillfree, kept as their choice as a pick between two versions is.
 */

/** The reasons, in the order the card shows them. */
export const REASONS = ['formal', 'long', 'untrue', 'much'] as const;
export type NotQuite = (typeof REASONS)[number];

/** The reasons a draft is written again for: "Not true" puts their own words in the box. */
export type Rewritten = Exclude<NotQuite, 'untrue'>;

/** What a reason teaches: the end of a trait, or how much a draft changes their words. */
export type Taught = { chosen: VoiceChoice } | { polish: Polish };

/**
 * What a reason teaches fillfree. "Too formal" is everyday words. "Too long" is sentences a band
 * shorter than they are now, as they chose or as their writing shows: long to medium, else short.
 * "Too much" and "Not true" keep their words closer to how they said them.
 */
export function taughtBy(reason: NotQuite, chosen: VoiceChoice, voice: Voice): Taught {
  if (reason === 'formal') return { chosen: { tone: 'everyday' } };
  if (reason === 'long') {
    const now = chosen.sentences ?? foundIn(voice).sentences;
    return { chosen: { sentences: now === 'long' ? 'medium' : 'short' } };
  }
  return { polish: 'close' };
}
