import { describe, expect, it } from 'vitest';
import { oneAtATime } from './one-at-a-time';

/** Work held at each run until the test ends it, in turn. */
function held() {
  const runs: PromiseWithResolvers<string>[] = [];
  const ask = oneAtATime(() => {
    const run = Promise.withResolvers<string>();
    runs.push(run);
    return run.promise;
  });
  return { runs, ask };
}

describe('work one run at a time', () => {
  it('runs at once, and once more after for all who asked while it ran', async () => {
    const { runs, ask } = held();
    const first = ask();
    const [second, third] = [ask(), ask()];
    expect(runs).toHaveLength(1);

    runs[0]?.resolve('one');
    await expect(first).resolves.toBe('one');
    await expect.poll(() => runs.length).toBe(2);
    runs[1]?.resolve('two');

    await expect(second).resolves.toBe('two');
    await expect(third).resolves.toBe('two');
    expect(runs).toHaveLength(2);
  });

  it('runs again after one that failed, whether or not anyone was waiting', async () => {
    const { runs, ask } = held();
    const [first, second] = [ask(), ask()];
    runs[0]?.reject(new Error('Offline.'));
    await expect(first).rejects.toThrow('Offline.');
    await expect.poll(() => runs.length).toBe(2);
    runs[1]?.resolve('two');
    await expect(second).resolves.toBe('two');

    const third = ask();
    expect(runs).toHaveLength(3);
    runs[2]?.resolve('three');
    await expect(third).resolves.toBe('three');
  });
});
