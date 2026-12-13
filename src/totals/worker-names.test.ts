import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mostFor, VERSIONS } from '../../worker/src/names';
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

describe('the version sent', () => {
  it('is one of the Worker’s releases, so it’s counted under its own name', () => {
    const { version } = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8'),
    ) as { version: string };
    expect(VERSIONS).toContain(version);
  });
});
