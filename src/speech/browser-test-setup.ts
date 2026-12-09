/*
 * Set up before each browser test file (`vitest.config.ts`). In the browser tests' own page,
 * Chromium's speech recognition crashes the page as soon as it's asked whether it can hear on this
 * device (measured on 2026-12-03; the end-to-end tests' Chromium answers it). No browser
 * test hears through it: one that wants speech gives its own stand-in (`fake-recognition.ts`), so
 * here the browser has none, and a page that looks for one, as the side panel does, finds none.
 */
for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
  Object.defineProperty(window, name, { value: undefined, configurable: true, writable: true });
}
