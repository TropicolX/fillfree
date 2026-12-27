/** Does something every so often until it's stopped. */
export type Timer = (ms: number, then: () => void) => () => void;

const every: Timer = (ms, then) => {
  const timer = setInterval(then, ms);
  return () => {
    clearInterval(timer);
  };
};

/** How often the background calls the browser during long work, to stay awake. */
const AWAKE_EVERY_MS = 20_000;

/**
 * Keeps the service worker awake until it's stopped, with a call to the browser every 20 seconds, as
 * an extension's calls reset its idle timer: Chrome's own advice for long work.
 */
export const workerAwake = (ping: () => Promise<unknown>, repeat: Timer = every): (() => void) =>
  repeat(AWAKE_EVERY_MS, () => void ping().catch(() => undefined));
