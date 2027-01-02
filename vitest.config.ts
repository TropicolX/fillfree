import { fileURLToPath } from 'node:url';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';
import { isolatedTests } from './scripts/test/isolated.ts';
import { motion, STILL } from './scripts/test/motion.ts';

const NODE_TESTS = [
  'src/**/*.test.ts',
  'src/**/*.test.tsx',
  'lint/**/*.test.ts',
  'scripts/**/*.test.ts',
  'helper/**/*.test.ts',
];

/** The Node test files that touch state their worker keeps from one file to the next. */
const ISOLATED = isolatedTests(fileURLToPath(new URL('.', import.meta.url)));

/*
 * The browser tests get four workers a browser, everywhere. On CI's runner, which has two cores,
 * Vitest's default is one worker (a core fewer than there are), so each test file waited for the
 * one before; these tests mostly wait (for the page, a frame, a timer), so they get four, measured
 * against two. On a computer with 14 cores the default is 13, and most runs failed a test or a few,
 * other ones each time ("Frame was detached"); on four, none did. The Node tests keep the
 * processor busy, so on CI they get one worker a core, and locally the default stays.
 */
const CI = process.env['CI'] === 'true';
const browser = (name: 'chromium' | 'firefox') => ({ browser: name, maxWorkers: 4 });

export default defineConfig({
  test: {
    restoreMocks: true,
    ...(CI ? { maxWorkers: 2 } : {}),
    projects: [
      {
        extends: true,
        // WXT's plugin fakes the extension APIs for code tested in Node.
        plugins: [WxtVitest()],
        test: {
          name: 'node',
          include: NODE_TESTS,
          exclude: ['**/node_modules/**', '**/*.browser.test.ts', ...ISOLATED],
          // One module graph a worker for the files with no shared state, which are most of them:
          // importing it again for each file took nearly half the time (`scripts/test/isolated.ts`).
          isolate: false,
          setupFiles: ['scripts/test/fresh-fake-browser.ts'],
        },
      },
      {
        extends: true,
        plugins: [WxtVitest()],
        test: { name: 'node (isolated)', include: ISOLATED },
      },
      {
        // Code that needs a real DOM (parsing documents, reading pages) is tested in Chromium and
        // Firefox, as fillfree runs in both and they read pages differently: Firefox lists some
        // styles under other names (`vertical-align`) and left `autocomplete` empty. WXT's plugin
        // can't run in a browser, so code tested here doesn't touch the extension APIs.
        extends: true,
        test: {
          name: 'browser',
          include: ['src/**/*.browser.test.ts'],
          // No real speech recognition in these pages: it crashes them (`browser-test-setup.ts`).
          // And fillfree's own typefaces, so text is measured as a person sees it, on any system.
          setupFiles: ['src/speech/browser-test-setup.ts', 'src/ui/browser-test-fonts.ts'],
          browser: {
            enabled: true,
            headless: true,
            // Their failures say what went wrong in words; no screenshots left in the tree.
            screenshotFailures: false,
            // With reduced motion, as a person can ask for: with motion, a press waited for what it
            // pressed to stop moving, about a second a test on the side panel's cards. A test of the
            // motion itself turns it on (`scripts/test/motion.ts`). In American English in both
            // browsers, so a date said in the browser's language reads the same on every computer:
            // Firefox otherwise takes the computer's language.
            provider: playwright({ contextOptions: { reducedMotion: STILL, locale: 'en-US' } }),
            commands: { motion },
            instances: [browser('chromium'), browser('firefox')],
          },
        },
      },
    ],
  },
});
