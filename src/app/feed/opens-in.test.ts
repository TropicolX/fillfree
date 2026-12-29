import { describe, expect, it } from 'vitest';
import type { FitInUse } from './fit-scores';
import { isAllRead, opensIn } from './opens-in';

/* How the Jobs page's list opens. */

const FIT: FitInUse = { of: () => undefined };

describe('the order the Jobs page opens in', () => {
  it('is best fit first where any fits well, and else the newest', () => {
    expect(opensIn({}, FIT, { scored: 9, strong: 1 })).toBe('fit');
    expect(opensIn({}, FIT, { scored: 9, strong: 0 })).toBe('newest');
    expect(opensIn({}, undefined, undefined)).toBe('newest');
  });

  it('isn’t known while a fit that could be a strong one is still to come', () => {
    expect(opensIn({}, FIT, undefined)).toBeUndefined();
    expect(opensIn({ lacksFits: true }, FIT, { scored: 9, strong: 0 })).toBeUndefined();
    expect(opensIn({ lacksFits: true }, FIT, { scored: 9, strong: 1 })).toBe('fit');
  });
});

describe('every job there is', () => {
  it('has been read once no job and no fit is to come, and not by what was left', () => {
    expect(isAllRead({ coming: [] })).toBe(true);
    expect(isAllRead({ coming: ['NO'] })).toBe(false);
    expect(isAllRead({ coming: [], lacksFits: true })).toBe(false);
    expect(isAllRead({ coming: [], isAsLeft: true })).toBe(false);
  });
});
