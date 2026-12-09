import { onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';

declare module 'vitest/browser' {
  interface BrowserCommands {
    /** Turns motion on or off for the page the test runs in (`scripts/test/motion.ts`). */
    motion: (on: boolean) => Promise<void>;
  }
}

/**
 * Runs the test it's called in with motion, as most people have it. The browser tests run with
 * reduced motion otherwise (`vitest.config.ts`), so a test of the motion itself asks for it.
 */
export async function withMotion(): Promise<void> {
  await commands.motion(true);
  onTestFinished(() => commands.motion(false));
}
