import { describe, expect, it } from 'vitest';
import { mostFor } from '../../worker/src/names';
import { COUNTED } from './totals';

/*
 * The names the day's totals count, against the totals Worker's (SPEC 2.9), which drops a name it
 * doesn't take. A step, a kind of AI or a site added here and not there fails this.
 */

describe('the names counted', () => {
  it('are every one a name the Worker takes', () => {
    expect(COUNTED.filter((name) => mostFor(name) === undefined)).toEqual([]);
  });
});
