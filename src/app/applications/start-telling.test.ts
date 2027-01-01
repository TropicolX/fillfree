import { expect, it, vi } from 'vitest';
import type { StoryFields } from '../../bank/entry';
import { storyKeeping } from './start-telling';

/* Keeping what the story cards before the queue starts are told (DESIGN 7). */

const QUESTION = 'Tell us about a time a plan changed.';
const DRAFT = { words: 'The ferry was late, so I moved the loading to the evening.' };

/** A bank that fails as many times as it's told to, then keeps. */
function bank(failures: number) {
  let left = failures;
  const keep = vi.fn((_: StoryFields, id?: string) => {
    left -= 1;
    return left >= 0
      ? Promise.reject(new Error('The disk is full.'))
      : Promise.resolve({ id: id ?? 's1' });
  });
  return { keep, keeping: storyKeeping(keep) };
}

it('keeps one entry a card, changed by each keep after the first', async () => {
  const { keep, keeping } = bank(0);
  await keeping.keep('a', QUESTION, DRAFT);
  await keeping.keep('a', QUESTION, { words: 'The ferry was late.' });
  await keeping.kept('a');
  expect(keep.mock.calls.map(([, id]) => id)).toEqual([undefined, 's1']);
});

it('tries a keep that failed once more as the card is done', async () => {
  const { keep, keeping } = bank(1);
  await keeping.keep('a', QUESTION, DRAFT);
  await keeping.kept('a');
  expect(keep).toHaveBeenCalledTimes(2);
  expect(keep.mock.calls[1]).toEqual(keep.mock.calls[0]);
  // Kept by then, so nothing's left to try.
  await keeping.kept('a');
  expect(keep).toHaveBeenCalledTimes(2);
});

it('says so where it can’t be kept, and keeps it at the next try', async () => {
  const { keep, keeping } = bank(2);
  await keeping.keep('a', QUESTION, DRAFT);
  await expect(keeping.kept('a')).rejects.toThrow('The disk is full.');
  await keeping.kept('a');
  expect(keep).toHaveBeenCalledTimes(3);
});

it('has nothing to wait for on a card told nothing', async () => {
  const { keep, keeping } = bank(0);
  await keeping.kept('b');
  expect(keep).not.toHaveBeenCalled();
});
