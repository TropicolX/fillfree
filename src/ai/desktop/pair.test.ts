import { expect, it } from 'vitest';
import { pairOf } from './pair';

const ORIGIN = 'chrome-extension://fillfree';

function secrets() {
  const kept = new Map<string, string>();
  return {
    kept,
    get: (name: string) => Promise.resolve(kept.get(name)),
    set: (name: string, value: string) => Promise.resolve(void kept.set(name, value)),
  };
}

it('is made once and kept with the other keys, so a file downloaded again has the same', async () => {
  const mine = secrets();
  const first = await pairOf(mine, ORIGIN);
  expect(first).toMatchObject({ origin: ORIGIN });
  expect(await pairOf(mine, ORIGIN)).toEqual(first);
  // Not where a connection's own key is: with one there, it's taken for one that works.
  expect([...mine.kept]).toEqual([['desktop:pair', first.key]]);
});

it('is another for every browser, with 32 random bytes the id says nothing of', async () => {
  const [first, second] = [await pairOf(secrets(), ORIGIN), await pairOf(secrets(), ORIGIN)];
  expect(first.id).not.toBe(second.id);
  expect(first.key).not.toBe(second.key);
  const [id, random] = first.key.split('.');
  expect(id).toBe(first.id);
  expect(random).toMatch(/^[\w-]{43}$/);
});
