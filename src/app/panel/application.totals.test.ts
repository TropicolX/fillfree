import { describe, expect, it } from 'vitest';
import { panel, settled } from './application-world';

/* Each run of "Fill it" in the day's totals (SPEC 2.9), by its site, beside a made-up form. */

const BOARD = 'https://job-boards.greenhouse.io/harbour-ferries/jobs/4100';

/** The panel beside the made-up form, on a page at `address` where one is given. */
async function beside(address?: string) {
  const made = panel();
  const { world } = made;
  if (address !== undefined && world.beside.is === 'application') {
    world.beside = { ...world.beside, address };
  }
  made.app.start();
  await settled();
  return made;
}

describe('a run of “Fill it” in the day’s totals', () => {
  it('counts it by its site: started, finished, the fields it filled and those it left', async () => {
    const { app, world } = await beside(BOARD);

    await app.fill();

    expect(world.counted).toEqual([
      ['fills started: Greenhouse', 1],
      ['fields filled: Greenhouse', 3],
      ['fills finished: Greenhouse', 1],
      ['fields left: Greenhouse', 2],
    ]);
  });

  it('counts one that’s stopped with what it filled, not as finished, and the rest as a run of its own', async () => {
    const { app, world } = await beside(BOARD);
    world.beforeFill = (id) => {
      if (id === 'e2') app.stop();
    };

    await app.fill();
    expect(world.counted).toEqual([
      ['fills started: Greenhouse', 1],
      ['fields filled: Greenhouse', 2],
    ]);

    world.beforeFill = () => undefined;
    world.counted = [];
    await app.fill();
    expect(world.counted).toEqual([
      ['fills started: Greenhouse', 1],
      ['fields filled: Greenhouse', 1],
      ['fills finished: Greenhouse', 1],
      ['fields left: Greenhouse', 2],
    ]);
  });

  it('counts one on a page whose address isn’t known as on another site', async () => {
    const { app, world } = await beside();

    await app.fill();

    expect(world.counted.map(([name]) => name)).toEqual([
      'fills started: another site',
      'fields filled: another site',
      'fills finished: another site',
      'fields left: another site',
    ]);
  });
});
