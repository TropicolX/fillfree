import { z } from 'zod';
import type { Contract } from '../messaging/protocol';
import type { QueueSession, QueueWindows } from '../queue/runner';

/*
 * The agent's queue in the background (SPEC 4.9): the browser's windows, tabs and
 * session storage as its runner uses them, and an alarm each minute while the queue has work.
 * The browser keeps the alarm when it puts fillfree's service worker to sleep, so the queue
 * carries on after.
 */

/** The alarm's name. */
export const QUEUE_ALARM = 'queue-tick';

/** What fillfree's pages tell the background: look at the queue now, as after adding to it. */
export const QueueNews = {
  queueChanged: { request: z.object({}), response: z.undefined() },
} satisfies Contract;

/** How often the background calls the browser while the queue has work, to stay awake. */
const AWAKE_EVERY_MS = 20_000;
/** How long a new tab's page may take to load before its run starts anyway. */
const LOAD_WAIT_MS = 30_000;

/** What the browser's alarms give the queue: Chrome's and Firefox's alike. */
export interface QueueAlarms {
  create: (name: string, info: { periodInMinutes: number }) => unknown;
  clear: (name: string) => Promise<unknown>;
  onAlarm: { addListener: (listener: (alarm: { name: string }) => void) => void };
}

type Timer = (ms: number, then: () => void) => () => void;

const every: Timer = (ms, then) => {
  const timer = setInterval(then, ms);
  return () => {
    clearInterval(timer);
  };
};

/**
 * Wires the runner's looks to the alarm: a look at each ring, and the alarm set while the queue
 * has work and cleared once it has none. Meanwhile a call to the browser every 20 seconds keeps
 * the service worker awake, as an extension's calls reset its idle timer: Chrome's own advice
 * for long work. Where the browser stops it anyway, the alarm starts it again.
 */
export function queueAlarm(
  alarms: QueueAlarms,
  tick: () => Promise<unknown>,
  ping: () => Promise<unknown>,
  repeat: Timer = every,
): (busy: boolean) => void {
  let stopPinging: (() => void) | undefined;
  alarms.onAlarm.addListener(({ name }) => {
    if (name === QUEUE_ALARM) void tick();
  });
  return (busy) => {
    if (busy) {
      if (stopPinging !== undefined) return;
      void alarms.create(QUEUE_ALARM, { periodInMinutes: 1 });
      stopPinging = repeat(AWAKE_EVERY_MS, () => void ping().catch(() => undefined));
      return;
    }
    stopPinging?.();
    stopPinging = undefined;
    // Cleared whether or not this background set it: one woken by the alarm the browser kept
    // knows nothing of it, and would otherwise be woken each minute for nothing.
    void alarms.clear(QUEUE_ALARM);
  };
}

/** The browser's windows and tabs, as far as the queue uses them: Chrome's and Firefox's alike. */
export interface WindowsApi {
  windows: {
    create: (info: {
      url: string;
      focused: false;
    }) => Promise<{ id?: number; focused: boolean; tabs?: { id?: number }[] } | undefined>;
    get: (windowId: number) => Promise<unknown>;
    getLastFocused: () => Promise<{ id?: number; focused: boolean }>;
    update: (windowId: number, change: { focused: true }) => Promise<unknown>;
  };
  tabs: {
    create: (info: { windowId: number; url: string; active: false }) => Promise<{ id?: number }>;
    get: (tabId: number) => Promise<{ windowId: number; status?: string }>;
    remove: (tabId: number) => Promise<void>;
    update: (tabId: number, change: { autoDiscardable: false }) => Promise<unknown>;
    onUpdated: {
      addListener: (listener: (tabId: number, change: { status?: string }) => void) => void;
      removeListener: (listener: (tabId: number, change: { status?: string }) => void) => void;
    };
  };
}

const wait: Timer = (ms, then) => {
  const timer = setTimeout(then, ms);
  return () => {
    clearTimeout(timer);
  };
};

/**
 * The queue's windows and tabs in the browser. A tab opens in the background, kept from being
 * discarded while the browser is short of memory, and is handed over once its page has loaded,
 * or after 30 seconds. The queue's window opens without focus. Where the browser focuses it
 * anyway, focus goes back to the window that had it.
 */
export function queueWindows(api: WindowsApi, timer: Timer = wait): QueueWindows {
  const { windows, tabs } = api;
  /** Resolves once the tab has loaded, or has gone, or after the wait. */
  const loaded = (tabId: number) =>
    new Promise<void>((done) => {
      const listener = (id: number, change: { status?: string }) => {
        if (id === tabId && change.status === 'complete') finish();
      };
      const finish = () => {
        stop();
        tabs.onUpdated.removeListener(listener);
        done();
      };
      const stop = timer(LOAD_WAIT_MS, finish);
      tabs.onUpdated.addListener(listener);
      // It may have loaded before the listener was there.
      tabs.get(tabId).then((tab) => {
        if (tab.status === 'complete') finish();
      }, finish);
    });
  const settle = async (tabId: number) => {
    await tabs.update(tabId, { autoDiscardable: false }).catch(() => undefined);
    await loaded(tabId);
  };
  return {
    open: async (url) => {
      const before = await windows.getLastFocused().catch(() => undefined);
      const made = await windows.create({ url, focused: false });
      const tabId = made?.tabs?.[0]?.id;
      if (made?.id === undefined || tabId === undefined) throw new Error('No window was made.');
      if (made.focused && before?.focused === true && before.id !== undefined) {
        await windows.update(before.id, { focused: true }).catch(() => undefined);
      }
      await settle(tabId);
      return { windowId: made.id, tabId };
    },
    openTab: async (windowId, url) => {
      const there = await windows.get(windowId).then(
        () => true,
        () => false,
      );
      if (!there) return undefined;
      const { id } = await tabs.create({ windowId, url, active: false });
      if (id === undefined) return undefined;
      await settle(id);
      return id;
    },
    windowOf: (tabId) =>
      tabs.get(tabId).then(
        (tab) => tab.windowId,
        () => undefined,
      ),
    close: (tabId) => tabs.remove(tabId),
  };
}

/** The part of the browser's session storage the queue keeps its window and tabs in. */
export interface SessionStorage {
  get: (key: string) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
}

const KEY = 'queueWindow';
const Kept = z.object({
  windowId: z.number().int().optional(),
  tabIds: z.array(z.number().int()).default([]),
});

/**
 * The queue's window and the tabs it opened, in the browser's session storage: kept while the
 * background sleeps, gone when the browser closes. A new window's tabs replace the old one's.
 */
export function queueSession(area: SessionStorage): QueueSession {
  const read = async () => {
    const parsed = Kept.safeParse((await area.get(KEY))[KEY] ?? {});
    return parsed.success ? parsed.data : { tabIds: [] };
  };
  return {
    read,
    keep: async ({ windowId, tabId }) => {
      const kept = await read();
      const tabIds = kept.windowId === windowId ? [...kept.tabIds, tabId] : [tabId];
      await area.set({ [KEY]: { windowId, tabIds } });
    },
  };
}
