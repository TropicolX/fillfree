import { describe, expect, it } from 'vitest';
import { bring } from './bring';

const NAMES = Array.from({ length: 10 }, (_, at) => `file-${String(at)}`);

/** Brings files three at once from a host that hasn't some of them. */
async function brought(lost: readonly string[] = [], names: readonly string[] = NAMES) {
  const asked: string[] = [];
  let open = 0;
  let most = 0;
  const failed = await bring(names, 3, async (name) => {
    asked.push(name);
    open += 1;
    most = Math.max(most, open);
    await Promise.resolve();
    open -= 1;
    if (lost.includes(name)) throw new Error(`no ${name}`);
  });
  return { asked, most, why: new Map([...failed].map(([name, why]) => [name, String(why)])) };
}

describe('files that are brought', () => {
  it('are asked for so many at once, in order', async () => {
    expect(await brought()).toEqual({ asked: NAMES, most: 3, why: new Map() });
    expect(await brought([], [])).toEqual({ asked: [], most: 0, why: new Map() });
  });

  it('are still asked for where others can’t be had, which are given with why', async () => {
    const [one = '', two = ''] = [NAMES[1], NAMES[4]];
    const { asked, why } = await brought([one, two]);
    expect(asked).toEqual(NAMES);
    expect(why).toEqual(
      new Map([
        [one, `Error: no ${one}`],
        [two, `Error: no ${two}`],
      ]),
    );
  });

  it('aren’t all asked for where the host is down, and none is left out of what’s missing', async () => {
    const { asked, why } = await brought(NAMES);
    expect(asked).toEqual(NAMES.slice(0, 3));
    expect([...why.keys()].sort()).toEqual(NAMES);
    expect(why.get(NAMES[9] ?? '')).toBe(`Error: no ${NAMES[0] ?? ''}`);
  });
});
