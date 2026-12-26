import { mayStart } from '../agent/policy';
import { RecordNotFoundError } from '../storage/entity-repository';
import { AT_ONCE as USUAL } from './at-once';
import type { QueueItem } from './item';
import type { QueueOutcome } from './queue-run';
import type { QueueRepository } from './queue-repository';

/*
 * The agent's queue, run from the background (SPEC 4.9's batch applying). Its
 * applications run in a window of their own, opened without taking focus, a tab each, two at a
 * time. Where each stands is kept on its row as it goes, so when the background wakes after the
 * browser put it to sleep, what was running is found: carried on in its tab where that tab is
 * still in the window the queue opened in this browser session, and otherwise sent back to
 * waiting, as a tab's or a window's ID can be another's after a restart.
 */

/** How many applications run at once, where the person's choice can't be read. */
export const AT_ONCE = USUAL.usual;

/**
 * How long an application waits after the person's AI said "too many requests", by how many
 * times in a row it already has: a minute, twice as long each time, 15 minutes at most.
 */
export const waitAfter = (limited: number) => Math.min(60_000 * 2 ** limited, 15 * 60_000);

/** The browser's windows and tabs, as the queue uses them. */
export interface QueueWindows {
  /** Opens the queue's window, without taking focus, with a tab at the address once it's loaded. */
  open: (url: string) => Promise<{ windowId: number; tabId: number }>;
  /** Opens a tab at the address in that window, in the background; nothing where it's gone. */
  openTab: (windowId: number, url: string) => Promise<number | undefined>;
  /** The window a tab is in now, or nothing where the tab is gone. */
  windowOf: (tabId: number) => Promise<number | undefined>;
  close: (tabId: number) => Promise<unknown>;
}

/**
 * The queue's window and the tabs it opened in this browser session, kept while the background
 * sleeps and gone when the browser closes (`storage.session`).
 */
export interface QueueSession {
  read: () => Promise<{ windowId?: number; tabIds: readonly number[] }>;
  /** Keeps a tab the queue opened, in its window. */
  keep: (place: { windowId: number; tabId: number }) => Promise<unknown>;
}

/** What the runner needs. */
export interface RunnerDeps {
  queue: Pick<
    QueueRepository,
    'get' | 'inState' | 'start' | 'requeue' | 'later' | 'rest' | 'pause' | 'end'
  >;
  windows: QueueWindows;
  session: QueueSession;
  /**
   * Runs one application in its tab, going by what its row kept, until it's over or paused, or
   * `stop` is aborted, as when the person stops the queue.
   */
  run: (item: QueueItem, tabId: number, stop: AbortSignal) => Promise<QueueOutcome>;
  /**
   * Whether the queue is on: from the person's Start until their Stop, or until nothing's left.
   * Always, where it's left out.
   */
  isOn?: () => Promise<boolean>;
  /**
   * Turns the queue off, once nothing in it is waiting or running, counting it again as it does
   * (`turnOffIfDone`): what a look read can be out of date by then. Says whether it did.
   */
  turnOff?: () => Promise<boolean>;
  /** Told after each look whether the queue has work: running, or waiting to. */
  busy?: (busy: boolean) => void;
  /** Told of each application as it pauses for the person, as its row now is. */
  paused?: (item: QueueItem) => void;
  /** Told once the queue has turned itself off, with nothing left waiting or under way. */
  done?: () => void;
  /** Whether fillfree may use a job page's site yet (SPEC 2.7); every site where left out. */
  mayUse?: (address: string) => Promise<boolean>;
  /** How many run at once: the person's choice of 1 to 3, read at each look (SPEC 4.9). */
  atOnce?: number | (() => Promise<number>);
  /**
   * When the first used-up free allowance comes back, where any is used up (SPEC 4.9's "Running
   * out"); nothing where none is, as for a paid key out of credit, which is the person's to see.
   */
  allowanceBack?: () => Promise<number | undefined>;
  /** Till when the queue is held, kept while the background sleeps. */
  hold?: { until: () => Promise<number>; set: (until: number) => Promise<unknown> };
  /** Told once as a hold begins, with when the queue carries on. */
  ranOut?: (until: number) => void;
  now?: () => number;
}

/** The queue's runner. Each `tick` looks at the queue and does what's due, one look at a time. */
export function queueRunner({
  queue,
  windows,
  session,
  run,
  busy,
  paused,
  done,
  mayUse,
  isOn = () => Promise.resolve(true),
  turnOff,
  atOnce = AT_ONCE,
  allowanceBack,
  hold,
  ranOut,
  now = Date.now,
}: RunnerDeps) {
  /** The applications this background is running now, each with its way to stop it. */
  const running = new Map<string, AbortController>();
  /** Till when the queue is held, as this background last knew it. */
  let heldUntil = 0;

  /**
   * Every free AI's allowance is used up: the application rests in its tab till the first comes
   * back, and the queue is held till then, told once as the hold begins. Where none is a free
   * one's, as a paid key out of credit, it's the person's: paused, as before.
   */
  const outOf = async (item: QueueItem, kept: Omit<QueueOutcome, 'state' | 'why'>) => {
    const until = await (allowanceBack?.() ?? Promise.resolve(undefined)).catch(() => undefined);
    if (until === undefined || until <= now()) {
      const row = await queue.pause(item.id, 'ai-quota', kept);
      paused?.(row);
      return;
    }
    await queue.rest(item.id, until);
    const holding = heldUntil > now();
    heldUntil = until;
    await hold?.set(until).catch(() => undefined);
    if (!holding) ranOut?.(until);
  };
  let looking: Promise<void> | undefined;
  let lookAgain = false;

  /** Runs an application in its tab, then keeps how it ended and looks again. */
  const launch = (item: QueueItem, tabId: number) => {
    const stop = new AbortController();
    running.set(item.id, stop);
    void run(item, tabId, stop.signal)
      .catch((): QueueOutcome => ({ state: 'paused', why: 'unfinished' }))
      .then(async ({ state, why, ...kept }) => {
        if (stop.signal.aborted && why === 'cancelled') {
          // Stopped with the queue: back to waiting, for Start to run again from the start.
          await queue.requeue(item.id);
          await windows.close(tabId).catch(() => undefined);
        } else if (state === 'ended') {
          await queue.end(item.id, why);
          await windows.close(tabId).catch(() => undefined);
        } else if (state === 'later') {
          await queue.later(item.id, now() + waitAfter(item.limited ?? 0));
        } else if (state === 'out') {
          await outOf(item, kept);
        } else {
          // Paused first, whoever's told: an optional call skips its arguments where it's left out.
          const row = await queue.pause(item.id, why, kept);
          paused?.(row);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        running.delete(item.id);
        void tick();
      });
  };

  /**
   * An application's tab and window, where the queue opened that tab in its window in this
   * browser session and it's still there: a row from before a restart, or from a backup, can
   * name a tab that's another's.
   */
  const ownPlace = async (
    { tabId, windowId }: QueueItem,
    seen: Awaited<ReturnType<QueueSession['read']>>,
  ) =>
    tabId !== undefined &&
    windowId !== undefined &&
    windowId === seen.windowId &&
    seen.tabIds.includes(tabId) &&
    (await windows.windowOf(tabId)) === windowId
      ? { windowId, tabId }
      : undefined;

  /** Opens an application's tab in the queue's window, or in a new one where there's none. */
  const openFor = async (address: string, windowId: number | undefined) => {
    const tabId = windowId === undefined ? undefined : await windows.openTab(windowId, address);
    const place =
      windowId !== undefined && tabId !== undefined
        ? { windowId, tabId }
        : await windows.open(address);
    await session.keep(place);
    return place;
  };

  const look = async () => {
    const on = await isOn().then(
      (value) => value,
      () => undefined,
    );
    // A read that failed says nothing either way: nothing starts and nothing stops, and the
    // alarm brings the next look.
    if (on === undefined) {
      busy?.(true);
      return;
    }
    // Stopped by the person: what's under way stops, and goes back to waiting as it does.
    if (!on) for (const stop of running.values()) stop.abort();
    // Held while every free allowance is used up: nothing new starts till the first is back.
    heldUntil = Math.max(heldUntil, await (hold?.until() ?? Promise.resolve(0)).catch(() => 0));
    const holding = heldUntil > now();
    const seen = await session.read();
    let { windowId } = seen;
    // Applications waiting out a rate limit in their tabs.
    let held = 0;
    // What was running when the background last slept: carried on in its tab where that's
    // still the queue's, else sent back.
    for (const item of await queue.inState('running')) {
      if (running.has(item.id)) continue;
      const tabId = (await ownPlace(item, seen))?.tabId;
      if (tabId === undefined) await queue.requeue(item.id);
      else if (!on) {
        // Under way when the background slept, and the queue stopped since.
        await queue.requeue(item.id);
        await windows.close(tabId).catch(() => undefined);
      } else if ((item.notBefore ?? 0) > now()) held += 1;
      else launch(item, tabId);
    }
    // Then the next waiting, the first added first, up to how many may run at once. While one
    // waits out a rate limit, nothing new starts: more requests would only meet the limit too.
    const chosen = typeof atOnce === 'number' ? atOnce : await atOnce().catch(() => AT_ONCE);
    const most = !on || holding ? 0 : held > 0 ? 1 : chosen;
    for (const item of await queue.inState('waiting')) {
      if (running.size + held >= most) break;
      if ((item.notBefore ?? 0) > now()) continue;
      // Taken out by the person since the queue was read, as a tab opening for another takes time.
      if ((await queue.get(item.id)) === undefined) continue;
      // LinkedIn's jobs stay hands-on (SPEC 2.4): never opened by the queue, nor taking a turn.
      if (!mayStart(item.address).ok) {
        await queue.end(item.id, 'refused');
        continue;
      }
      // Nor is one whose submit was pressed, as one sent back from before a restart may be:
      // a fresh form would invite a second submit. It waits for the person to say whether it
      // went (SPEC 3).
      if (item.pressedAt !== undefined) {
        const row = await queue.pause(item.id, 'submit-unclear');
        paused?.(row);
        continue;
      }
      // Nor one on a site fillfree may not use yet: the person allows it, or skips the job
      // (SPEC 2.7). Opened, its page would show no form, as fillfree can't read it.
      // A check that throws, even before it answers, counts as no.
      const allowed = await Promise.resolve(item.address)
        .then((address) => mayUse?.(address) ?? true)
        .catch(() => false);
      if (!allowed) {
        const row = await queue.pause(item.id, 'site-access');
        paused?.(row);
        continue;
      }
      // One the person carried on runs on in its tab, where that's still the queue's, from
      // where the page is now; any other starts afresh in a new one.
      const own = await ownPlace(item, seen);
      const place = own ?? (await openFor(item.address, windowId));
      windowId = place.windowId;
      const started = await queue
        .start(item.id, place, now(), { opened: own === undefined })
        .catch((error: unknown) => {
          if (error instanceof RecordNotFoundError) return undefined;
          throw error;
        });
      // Taken out as its tab opened: the tab goes too.
      if (started === undefined) await windows.close(place.tabId).catch(() => undefined);
      else launch(started, place.tabId);
    }
    const left = (await queue.inState('waiting')).length;
    // Once nothing's waiting or under way, the queue is off: more added later waits for Start.
    if (on && running.size === 0 && held === 0 && left === 0 && (await turnOff?.()) === true) {
      done?.();
    }
    // Held, the queue has nothing to do till the first allowance is back: the computer may sleep,
    // and the background's alarm for that time wakes it.
    busy?.(running.size > 0 || (!holding && (held > 0 || (on && left > 0))));
  };

  /**
   * Looks at the queue now. Asked while a look is under way, it waits for that one, and one more
   * look follows it, as what's due may have changed meanwhile.
   */
  const tick = (): Promise<void> => {
    if (looking !== undefined) {
      lookAgain = true;
      return looking;
    }
    looking = look()
      .catch(() => undefined)
      .finally(() => {
        looking = undefined;
        if (lookAgain) {
          lookAgain = false;
          void tick();
        }
      });
    return looking;
  };

  return { tick };
}
