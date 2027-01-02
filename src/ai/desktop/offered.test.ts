import { expect, it } from 'vitest';
import { isOffered } from './offered';

it('is in every build but a release, and in a release that’s built to have it', () => {
  expect(isOffered('development', undefined)).toBe(true);
  expect(isOffered('production', undefined)).toBe(true);
  expect(isOffered('release', undefined)).toBe(false);
  expect(isOffered('release', 'false')).toBe(false);
  expect(isOffered('release', 'true')).toBe(true);
});
