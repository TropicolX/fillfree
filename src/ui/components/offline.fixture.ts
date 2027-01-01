/* The browser with and without a connection, in a browser test. */

/** Puts the browser online or not, and says so as it does; `backOnline` gives it its own again. */
export function goOnline(on: boolean): void {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
  dispatchEvent(new Event(on ? 'online' : 'offline'));
}

export function backOnline(): void {
  Reflect.deleteProperty(navigator, 'onLine');
  dispatchEvent(new Event('online'));
}
