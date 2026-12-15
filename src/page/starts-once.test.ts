import { describe, expect, it } from 'vitest';
import { startsOnce } from './starts-once';

/* fillfree's page script starts once in a frame, however many times it's put in. */

describe('starting the page script in a frame', () => {
  it('starts where none runs yet', () => {
    expect(startsOnce(() => true, {})).toBe(true);
  });

  it('doesn’t start again where a copy of fillfree’s runs', () => {
    const world = {};
    startsOnce(() => true, world);

    expect(startsOnce(() => true, world)).toBe(false);
    expect(startsOnce(() => true, world)).toBe(false);
  });

  it('starts where the copy running is fillfree’s no longer, as after an update', () => {
    const world = {};
    let first = true;
    startsOnce(() => first, world);
    first = false;

    expect(startsOnce(() => true, world)).toBe(true);
    // The new copy is the one asked from then on.
    expect(startsOnce(() => true, world)).toBe(false);
  });
});
