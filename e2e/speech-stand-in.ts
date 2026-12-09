import type { BrowserContext, Page } from '@playwright/test';

/*
 * The side panel's speech recognition, stood in for: no test can speak into a real microphone, so
 * a test makes the stand-in hear, and it answers as Chrome does on the device.
 */

/** A stand-in recognition on every page of the browser, which hears on the device. */
export async function speechStandIn(context: BrowserContext) {
  await context.addInitScript(() => {
    class StandIn {
      lang = '';
      interimResults = false;
      continuous = true;
      processLocally = false;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      static available = () => Promise.resolve('available');
      start() {
        Object.assign(window, { heard: this });
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.assign(window, { SpeechRecognition: StandIn });
  });
}

/** The stand-in hears `words`, as the browser gives a final result, and goes on listening. */
export const hears = (panel: Page, words: string) =>
  panel.evaluate((said) => {
    const { heard } = window as unknown as { heard: { onresult: (event: unknown) => void } };
    heard.onresult({ results: [Object.assign([{ transcript: said }], { isFinal: true })] });
  }, words);
