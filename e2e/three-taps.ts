import type { Locator } from '@playwright/test';

/*
 * A story told on the side panel's card in three taps (SPEC 4.14, "Taps first, and the answer
 * straight after"), on a question about taking the lead and by a designer, as Alex Rivera's resume
 * has it: what's tapped at each step.
 */
export const TAPS = {
  about: 'Nobody checked how things looked once they were built',
  did: 'I asked the people it affected what they’d want, and wrote it down',
  ended: 'It worked, and it’s been done like that since',
} as const;

/** What an AI makes of it, with one thought of its own. */
export const TAPPED_TOLD =
  'Nobody at Parcel checked how things looked once they were built. I asked the people it affected what they’d want and wrote it down, because I thought we’d forget otherwise. It worked, and it’s been done like that since.';

/** Taps each step's choice, one after another. */
export async function tapStory(card: Locator): Promise<void> {
  for (const words of Object.values(TAPS)) {
    await card.getByRole('button', { name: words, exact: true }).click();
  }
}
