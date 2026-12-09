import { describe, expect, it } from 'vitest';
import {
  QUEUE_ALARM,
  queueAlarm,
  queueSession,
  queueWindows,
  type QueueAlarms,
  type SessionStorage,
  type WindowsApi,
} from './queue';

/* The agent's queue in the background, over stand-ins for the browser's APIs. */

/** Alarms as the browser keeps them, with a way to ring one. */
function alarms() {
  const set = new Map<string, unknown>();
  const listeners: ((alarm: { name: string }) => void)[] = [];
  const api: QueueAlarms = {
    create: (name, info) => set.set(name, info),
    clear: (name) => Promise.resolve(set.delete(name)),
    onAlarm: { addListener: (listener) => listeners.push(listener) },
  };
  const ring = (name: string) => {
    for (const listener of listeners) listener({ name });
  };
  return { api, set, ring };
}

/** A timer that only runs when the test says: what's waiting, by how long. */
function timers() {
  const waiting = new Map<number, () => void>();
  const timer = (ms: number, then: () => void) => {
    waiting.set(ms, then);
    return () => waiting.delete(ms);
  };
  return { timer, waiting };
}

describe('the queue’s alarm', () => {
  it('is cleared by a background woken to a queue with no work, though another set it', () => {
    const { api, set } = alarms();
    // Set before the browser put the last background to sleep, and kept by the browser.
    set.set(QUEUE_ALARM, { periodInMinutes: 1 });
    const busy = queueAlarm(
      api,
      () => Promise.resolve(),
      () => Promise.resolve(),
      timers().timer,
    );

    busy(false);

    expect(set.has(QUEUE_ALARM)).toBe(false);
  });

  it('rings each minute and keeps the background awake while there’s work, and stops after', async () => {
    const { api, set, ring } = alarms();
    const { timer, waiting } = timers();
    let looks = 0;
    let pings = 0;
    const busy = queueAlarm(
      api,
      () => Promise.resolve((looks += 1)),
      () => Promise.resolve((pings += 1)),
      timer,
    );

    busy(true);
    busy(true);
    waiting.get(20_000)?.();
    ring(QUEUE_ALARM);
    ring('feed-refresh');

    expect(set.get(QUEUE_ALARM)).toEqual({ periodInMinutes: 1 });
    expect([looks, pings, waiting.size]).toEqual([1, 1, 1]);

    busy(false);
    await Promise.resolve();

    expect(set.has(QUEUE_ALARM)).toBe(false);
    expect(waiting.size).toBe(0);
  });
});

/** The browser's windows and tabs, telling what was asked of them in `log`. */
function browserOf({ focusesNewWindows = false } = {}) {
  const log: string[] = [];
  const listeners = new Set<(tabId: number, change: { status?: string }) => void>();
  const windowsOpen = new Set([1]);
  const tabsIn = new Map<number, number>([[10, 1]]);
  const status = new Map<number, string>();
  let nextTab = 20;
  const api: WindowsApi = {
    windows: {
      create: ({ url, focused }) => {
        log.push(`window at ${url}, focused: ${String(focused)}`);
        windowsOpen.add(5);
        tabsIn.set(50, 5);
        return Promise.resolve({ id: 5, focused: focusesNewWindows, tabs: [{ id: 50 }] });
      },
      get: (windowId) =>
        windowsOpen.has(windowId) ? Promise.resolve({}) : Promise.reject(new Error('No window.')),
      getLastFocused: () => Promise.resolve({ id: 1, focused: true }),
      update: (windowId, change) => {
        log.push(`window ${String(windowId)} focused: ${String(change.focused)}`);
        return Promise.resolve();
      },
    },
    tabs: {
      create: ({ windowId, url, active }) => {
        const id = nextTab++;
        tabsIn.set(id, windowId);
        log.push(
          `tab ${String(id)} in window ${String(windowId)} at ${url}, active: ${String(active)}`,
        );
        return Promise.resolve({ id });
      },
      get: (tabId) => {
        const windowId = tabsIn.get(tabId);
        if (windowId === undefined) return Promise.reject(new Error('No tab.'));
        const now = status.get(tabId);
        return Promise.resolve(now === undefined ? { windowId } : { windowId, status: now });
      },
      remove: (tabId) => {
        tabsIn.delete(tabId);
        return Promise.resolve();
      },
      update: (tabId, change) => {
        log.push(`tab ${String(tabId)} discardable: ${String(change.autoDiscardable)}`);
        return Promise.resolve();
      },
      onUpdated: {
        addListener: (listener) => listeners.add(listener),
        removeListener: (listener) => listeners.delete(listener),
      },
    },
  };
  /** A tab's page finishes loading. */
  const load = (tabId: number) => {
    status.set(tabId, 'complete');
    for (const listener of [...listeners]) listener(tabId, { status: 'complete' });
  };
  return { api, log, load, windowsOpen, listeners };
}

/** Lets what's waiting on resolved promises run. */
const settled = () => new Promise((done) => setTimeout(done, 0));

describe('the queue’s windows and tabs', () => {
  it('opens its window without focus, and hands its tab over once the page has loaded', async () => {
    const { api, log, load, listeners } = browserOf();
    const { timer } = timers();
    let opened: unknown;

    const opening = queueWindows(api, timer)
      .open('https://jobs.lever.co/northwind/4417702')
      .then((place) => (opened = place));
    await settled();
    expect(opened).toBeUndefined();
    load(50);
    await opening;

    expect(opened).toEqual({ windowId: 5, tabId: 50 });
    expect(log).toEqual([
      'window at https://jobs.lever.co/northwind/4417702, focused: false',
      'tab 50 discardable: false',
    ]);
    expect(listeners.size).toBe(0);
  });

  it('gives focus back where the browser focuses the new window anyway', async () => {
    const { api, log, load } = browserOf({ focusesNewWindows: true });
    load(50);

    await queueWindows(api, timers().timer).open('https://jobs.lever.co/northwind/4417702');

    expect(log).toContain('window 1 focused: true');
  });

  it('opens a tab in the background of its window, waiting no longer than its time', async () => {
    const { api, log, windowsOpen } = browserOf();
    const { timer, waiting } = timers();
    const windows = queueWindows(api, timer);

    const opening = windows.openTab(1, 'https://jobs.ashbyhq.com/northwind/4417702');
    await settled();
    // The page never says it's loaded: the run starts after 30 seconds anyway.
    waiting.get(30_000)?.();

    expect(await opening).toBe(20);
    expect(log[0]).toBe(
      'tab 20 in window 1 at https://jobs.ashbyhq.com/northwind/4417702, active: false',
    );
    windowsOpen.delete(1);
    expect(await windows.openTab(1, 'https://jobs.ashbyhq.com/northwind/4417703')).toBeUndefined();
    expect(await windows.windowOf(20)).toBe(1);
    expect(await windows.windowOf(99)).toBeUndefined();
  });
});

describe('the queue’s session', () => {
  it('keeps its window and the tabs it opened, a new window’s in place of the old', async () => {
    const kept: Record<string, unknown> = {};
    const storage: SessionStorage = {
      get: (key) => Promise.resolve(key in kept ? { [key]: kept[key] } : {}),
      set: (items) => {
        Object.assign(kept, items);
        return Promise.resolve();
      },
    };
    const session = queueSession(storage);

    expect(await session.read()).toEqual({ tabIds: [] });
    await session.keep({ windowId: 5, tabId: 50 });
    await session.keep({ windowId: 5, tabId: 51 });
    expect(await session.read()).toEqual({ windowId: 5, tabIds: [50, 51] });
    await session.keep({ windowId: 8, tabId: 80 });
    expect(await session.read()).toEqual({ windowId: 8, tabIds: [80] });

    // Anything else under its name reads as nothing kept.
    kept['queueWindow'] = 'not a window';
    expect(await session.read()).toEqual({ tabIds: [] });
  });
});
