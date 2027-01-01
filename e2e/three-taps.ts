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

/**
 * What their AI suggests could be tapped, for the same question and work: two moments, each with
 * what they may have done and how it may have ended.
 */
export const SUGGESTED = {
  moments: [
    {
      moment: 'Two teams were drawing the same screen and neither knew',
      did: [
        'I put both drawings side by side and asked both teams in',
        'I asked my manager whose screen it was meant to be',
        'I took the parts people liked and drew one version',
        'I waited to see which one the developers picked up',
      ],
      ended: [
        'We built one version and both teams used it',
        'We kept one screen and dropped half of the other',
        'They agreed on most of it and argued about the rest',
        'Both got built and we had to take one out later',
      ],
    },
    {
      moment: 'Nobody had asked the support team what people were stuck on',
      did: [
        'I sat with the support team and wrote down what came up',
        'I asked to read the messages people had sent in',
        'I asked a teammate to come and listen with me',
        'I sent round a short list of what I’d heard',
      ],
      ended: [
        'The worst one got fixed and people stopped writing in about it',
        'We fixed two of them and left the rest for later',
        'Some of it turned out to be our help page',
        'It was on the list for a while and never got done',
      ],
    },
  ],
} as const;

/** Whether a request asks what could be tapped, by its answer's schema as JSON. */
export const asksWhatToTap = (schema: string): boolean => schema.includes('"moments"');

/** Taps each step's choice, one after another. */
export async function tapStory(card: Locator): Promise<void> {
  for (const words of Object.values(TAPS)) {
    await card.getByRole('button', { name: words, exact: true }).click();
  }
}
