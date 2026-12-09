import { errors } from '@playwright/test';

/** How long one browser start may take before it's ended and tried again. */
export const LAUNCH_TIMEOUT = 20_000;
/** How many starts a test may try. */
export const LAUNCH_ATTEMPTS = 3;

/**
 * Starts a browser, and starts it again when a start times out. With many browsers starting at
 * once, about one start in a few hundred hangs past any wait; Playwright ends it at `timeout` and
 * kills its process, and a fresh start comes up as usual. Any other failure is thrown at once, and
 * so is the last timeout. Each retry is said on stderr, so a run shows how often it happened.
 */
export async function launchWithRetry<T>(
  launch: (timeout: number) => Promise<T>,
  {
    timeout = LAUNCH_TIMEOUT,
    attempts = LAUNCH_ATTEMPTS,
    say = (line: string) => {
      process.stderr.write(`${line}\n`);
    },
  }: { timeout?: number; attempts?: number; say?: (line: string) => void } = {},
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await launch(timeout);
    } catch (error) {
      if (!(error instanceof errors.TimeoutError) || attempt >= attempts) throw error;
      say(
        `The browser took over ${String(timeout)}ms to start; starting it again (try ${String(attempt + 1)} of ${String(attempts)}).`,
      );
    }
  }
}
