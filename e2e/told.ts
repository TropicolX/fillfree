/*
 * How an AI's stand-in tells a story as an answer: the three versions a request for one asks for
 * (`src/writing/telling/telling.ts`), of which code takes the best.
 */

/** Whether a request asks for an answer told from a story, by its answer's schema as JSON. */
export const asksToTell = (schema: string): boolean => schema.includes('"versions"');

/** More facts than a story of a test's has: each sentence says it's from all of them. */
const EVERY_FACT = [1, 2, 3, 4, 5, 6];

/** The answer: each of `versions` in turn, or one of them three times over. */
export const toldAs = (...versions: readonly string[]) => ({
  fits: true,
  versions: [0, 1, 2].map((at) => ({
    sentences: (versions[at] ?? versions[0] ?? '').split(/(?<=[.!?]) /u).map((text) => ({
      text,
      from: EVERY_FACT,
      added: '',
      without: '',
      instead: [],
    })),
  })),
});
