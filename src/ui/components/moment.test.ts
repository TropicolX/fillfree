import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { at, LAST_STAGGER, msOf } from './moment';

describe('moment staggers', () => {
  it('has a rule in base.css for every stagger the type allows, so none starts at once by mistake', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../base.css'), 'utf8');
    for (let stagger = 1; stagger <= LAST_STAGGER; stagger++) {
      expect(css, `data-at ${String(stagger)}`).toContain(
        `[data-at='${String(stagger)}'] {\n  --at: calc(${String(stagger)} * var(--moment-stagger));`,
      );
    }
    expect(at(3)).toEqual({ 'data-at': 3 });
  });
});

describe('a CSS time in milliseconds', () => {
  it('reads milliseconds, and seconds as a built stylesheet writes them', () => {
    expect(msOf('320ms')).toBe(320);
    expect(msOf(' 100ms ')).toBe(100);
    expect(msOf('.1s')).toBe(100);
    expect(msOf('0.9s')).toBe(900);
    expect(msOf('1.5s')).toBe(1500);
  });

  it('is nothing when the value is no time', () => {
    expect(msOf('')).toBeUndefined();
    expect(msOf('fast')).toBeUndefined();
    expect(msOf('100')).toBeUndefined();
  });
});
