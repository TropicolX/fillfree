/*
 * Set up before each browser test file (`vitest.config.ts`): the typefaces fillfree ships, loaded
 * before any test runs, so a test that measures text measures what a person sees. Without them text
 * fell back to the system's own font, San Francisco on a Mac and another on Linux, and a layout
 * that fitted on one didn't on the other: on GitHub's runner the why card's buttons stood 0.6
 * pixels past the 300 they fit in on a Mac.
 */
import { beforeAll } from 'vitest';
import './fonts.css';

beforeAll(async () => {
  await Promise.all([...document.fonts].map((face) => face.load()));
});
