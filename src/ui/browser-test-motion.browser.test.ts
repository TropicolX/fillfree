import { expect, it } from 'vitest';
import { withMotion } from './browser-test-motion';

/* The browser tests' motion: reduced, unless a test turns it on, and then for that test alone. */

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

it('runs a test with reduced motion', () => {
  expect(still()).toBe(true);
});

it('runs a test that asks for motion with it', async () => {
  await withMotion();
  expect(still()).toBe(false);
});

it('runs the test after it with reduced motion again', () => {
  expect(still()).toBe(true);
});
