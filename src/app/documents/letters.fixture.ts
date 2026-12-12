import type { Letters } from './letters';

/* For tests of the Documents page that don't open a letter: any letter asked for isn't there. */

const unasked = () => Promise.reject(new Error('No letter is asked for in this test.'));

export const NO_LETTERS: Letters = {
  open: () => Promise.resolve(undefined),
  write: unasked,
  again: unasked,
  edit: () => Promise.resolve(false),
  putBack: () => Promise.resolve(false),
  restore: () => Promise.resolve(false),
  wayIn: () => Promise.resolve(undefined),
  forJobs: () => Promise.resolve([]),
};
