import { expect, it, vi } from 'vitest';
import { once } from './once';

it('works something out the first time it’s asked for, and no other, even where it’s nothing', () => {
  const work = vi.fn((): number | undefined => undefined);
  const ask = once(work);
  expect(work).not.toHaveBeenCalled();
  expect([ask(), ask()]).toEqual([undefined, undefined]);
  expect(work).toHaveBeenCalledTimes(1);
});
