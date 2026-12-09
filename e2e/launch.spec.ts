import { chromium, errors, expect, test } from '@playwright/test';
import { launchWithRetry } from './launch';

/* The browser start's retry, without a browser: a stand-in start that times out, or fails. */

test('starts the browser again when a start times out, saying so each time', async () => {
  const said: string[] = [];
  let starts = 0;
  const started = await launchWithRetry(
    () => {
      starts++;
      return starts < 3
        ? Promise.reject(new errors.TimeoutError('Timeout 20000ms exceeded.'))
        : Promise.resolve('browser');
    },
    { say: (line) => said.push(line) },
  );

  expect(started).toBe('browser');
  expect(starts).toBe(3);
  expect(said).toEqual([
    'The browser took over 20000ms to start; starting it again (try 2 of 3).',
    'The browser took over 20000ms to start; starting it again (try 3 of 3).',
  ]);
});

test('throws any other failure at once, and the last timeout', async () => {
  let starts = 0;
  await expect(
    launchWithRetry(
      () => {
        starts++;
        return Promise.reject(new Error('Executable doesn’t exist'));
      },
      { say: () => undefined },
    ),
  ).rejects.toThrow('Executable doesn’t exist');
  expect(starts).toBe(1);

  starts = 0;
  await expect(
    launchWithRetry(
      () => {
        starts++;
        return Promise.reject(new errors.TimeoutError('Timeout 20000ms exceeded.'));
      },
      { attempts: 2, say: () => undefined },
    ),
  ).rejects.toThrow('Timeout 20000ms exceeded.');
  expect(starts).toBe(2);
});

test('a real start that runs out of time is a timeout, and the start after it comes up', async () => {
  const said: string[] = [];
  let starts = 0;
  const context = await launchWithRetry(
    (timeout) => {
      starts++;
      // No browser starts in a millisecond, so the first start always runs out of time. The
      // channel is the one the suite's fixture starts (fixtures.ts).
      return chromium.launchPersistentContext('', {
        channel: 'chromium',
        timeout: starts === 1 ? 1 : timeout,
      });
    },
    { say: (line) => said.push(line) },
  );

  expect(starts).toBe(2);
  expect(said).toHaveLength(1);
  await context.close();
});
