import { describe, expect, it } from 'vitest';
import { clockTime } from './clock';

/* A time as the person's clock shows it. */

const AT = new Date(2026, 11, 1, 14, 2);

describe('a time on the person’s clock', () => {
  it('is said in hours and minutes, twelve or twenty-four as their clock runs', () => {
    expect(clockTime(AT, 'en-US')).toMatch(/^2:02\sPM$/u);
    expect(clockTime(AT, 'en-GB')).toBe('14:02');
    expect(clockTime(AT.getTime(), 'en-US')).toBe(clockTime(AT, 'en-US'));
  });
});
