import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppDb } from '../storage/db';
import type { QueueItem } from './item';
import type { QueueOutcome } from './queue-run';
import { QueueRepository } from './queue-repository';
import { queueRunner, waitAfter, type QueueSession, type QueueWindows } from './runner';

/* The agent's queue run from the background, with stand-ins for the browser and the agent. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

function storage() {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return new QueueRepository(db);
}

const application = (job: number) => ({
  jobId: `j${String(job)}`,
  address: `https://job-boards.greenhouse.io/northwind/jobs/${String(job)}`,
  title: `Fleet Planner ${String(job)}`,
});

/**
 * The browser's windows and tabs: each tab in a window, a window gone once its last tab is, and
 * what's opened, in `log`. `first` is the ID the next window gets; tabs number from `first * 10`,
 * past any already open.
 */
function browserOf(first = 7) {
  const tabs = new Map<number, number>();
  const log: string[] = [];
  let nextWindow = first;
  let nextTab = first * 10;
  const newTab = () => {
    while (tabs.has(nextTab)) nextTab += 1;
    return nextTab;
  };
  const windows: QueueWindows = {
    open: (url) => {
      const windowId = nextWindow++;
      const tabId = newTab();
      tabs.set(tabId, windowId);
      log.push(`window ${String(windowId)}, tab ${String(tabId)}: ${url}`);
      return Promise.resolve({ windowId, tabId });
    },
    openTab: (windowId, url) => {
      if (![...tabs.values()].includes(windowId)) return Promise.resolve(undefined);
      const tabId = newTab();
      tabs.set(tabId, windowId);
      log.push(`tab ${String(tabId)}: ${url}`);
      return Promise.resolve(tabId);
    },
    windowOf: (tabId) => Promise.resolve(tabs.get(tabId)),
    close: (tabId) => {
      tabs.delete(tabId);
      log.push(`closed tab ${String(tabId)}`);
      return Promise.resolve();
    },
  };
  return { windows, tabs, log };
}

/** The queue's window and tabs for this browser session, as `storage.session` keeps them. */
function sessionOf(windowId?: number, tabIds: number[] = []) {
  let kept = { ...(windowId === undefined ? {} : { windowId }), tabIds };
  const session: QueueSession = {
    read: () => Promise.resolve(kept),
    keep: (place) => {
      kept = { windowId: place.windowId, tabIds: [...kept.tabIds, place.tabId] };
      return Promise.resolve();
    },
  };
  return { session, kept: () => kept };
}

/** The agent's runs, each ended by the test: which started, in which tab. */
function agent() {
  const ends = new Map<string, (outcome: QueueOutcome) => void>();
  const started: string[] = [];
  const run = (item: QueueItem, tabId: number, stop: AbortSignal) =>
    new Promise<QueueOutcome>((end) => {
      started.push(`${item.title} in tab ${String(tabId)}`);
      ends.set(item.title, end);
      // Stopped, the agent's run ends at once, as cancelled.
      stop.addEventListener('abort', () => {
        end({ state: 'paused', why: 'cancelled' });
      });
    });
  const end = (title: string, outcome: QueueOutcome) => {
    ends.get(title)?.(outcome);
  };
  return { run, started, end };
}

const stateOf = async (queue: QueueRepository, title: string) => {
  const all = await Promise.all(
    (['waiting', 'running', 'paused', 'ended'] as const).map((state) => queue.inState(state)),
  );
  const item = all.flat().find((each) => each.title === title);
  return item && { state: item.state, tabId: item.tabId, why: item.why };
};

describe('the agent’s queue, run from the background', () => {
  it('runs two at a time in a window of its own, and the next as one is sent', async () => {
    const queue = storage();
    await queue.add([application(1), application(2), application(3)]);
    const { windows, log } = browserOf();
    const { session, kept } = sessionOf();
    const { run, started, end } = agent();
    const busy: boolean[] = [];
    const runner = queueRunner({ queue, windows, session, run, busy: (is) => busy.push(is) });

    await runner.tick();

    expect(log).toEqual([
      'window 7, tab 70: https://job-boards.greenhouse.io/northwind/jobs/1',
      'tab 71: https://job-boards.greenhouse.io/northwind/jobs/2',
    ]);
    expect(kept()).toEqual({ windowId: 7, tabIds: [70, 71] });
    expect(started).toEqual(['Fleet Planner 1 in tab 70', 'Fleet Planner 2 in tab 71']);
    expect(await stateOf(queue, 'Fleet Planner 3')).toMatchObject({ state: 'waiting' });

    end('Fleet Planner 1', { state: 'ended', why: 'sent' });

    await vi.waitFor(() => {
      expect(started).toHaveLength(3);
    });
    expect(log.slice(2)).toEqual([
      'closed tab 70',
      'tab 72: https://job-boards.greenhouse.io/northwind/jobs/3',
    ]);
    expect(await stateOf(queue, 'Fleet Planner 1')).toEqual({
      state: 'ended',
      tabId: undefined,
      why: 'sent',
    });
    expect(busy.at(-1)).toBe(true);
  });

  it('opens nothing for one the person took out as another’s tab was opening', async () => {
    const queue = storage();
    const [, second] = await queue.add([application(1), application(2), application(3)]);
    const { windows, log } = browserOf();
    const open: QueueWindows['open'] = async (url) => {
      await queue.takeOut(second?.id ?? '');
      return windows.open(url);
    };
    const { run, started } = agent();
    const { session } = sessionOf();
    const runner = queueRunner({ queue, windows: { ...windows, open }, session, run });

    await runner.tick();

    expect(log).toEqual([
      'window 7, tab 70: https://job-boards.greenhouse.io/northwind/jobs/1',
      'tab 71: https://job-boards.greenhouse.io/northwind/jobs/3',
    ]);
    expect(started).toEqual(['Fleet Planner 1 in tab 70', 'Fleet Planner 3 in tab 71']);
  });

  it('closes the tab of one the person took out as that tab was opening, and runs the next', async () => {
    const queue = storage();
    const [first] = await queue.add([application(1), application(2)]);
    const { windows, log } = browserOf();
    const open: QueueWindows['open'] = async (url) => {
      const place = await windows.open(url);
      await queue.takeOut(first?.id ?? '');
      return place;
    };
    const { run, started } = agent();
    const { session } = sessionOf();
    const runner = queueRunner({
      queue,
      windows: { ...windows, open },
      session,
      run,
      atOnce: 1,
    });

    await runner.tick();

    expect(started.map((each) => each.replace(/ in tab.*/u, ''))).toEqual(['Fleet Planner 2']);
    expect(log).toContain('closed tab 70');
  });

  it('leaves a paused one in its tab for the person, and goes on with the rest', async () => {
    const queue = storage();
    await queue.add([application(1), application(2), application(3)]);
    const { windows, log } = browserOf();
    const { run, started, end } = agent();
    const busy: boolean[] = [];
    const runner = queueRunner({
      queue,
      windows,
      session: sessionOf().session,
      run,
      busy: (is) => busy.push(is),
    });
    await runner.tick();

    end('Fleet Planner 1', { state: 'paused', why: 'bot-check' });
    await vi.waitFor(() => {
      expect(started).toHaveLength(3);
    });
    end('Fleet Planner 2', { state: 'paused', why: 'asked', question: 'Which office?' });
    end('Fleet Planner 3', { state: 'paused', why: 'ready-to-submit' });

    await vi.waitFor(() => {
      expect(busy.at(-1)).toBe(false);
    });
    // The question it asked, kept on its row for the queue's page to show.
    const [, second] = await queue.inState('paused');
    expect(second).toMatchObject({ why: 'asked', question: 'Which office?' });
    expect(await stateOf(queue, 'Fleet Planner 1')).toEqual({
      state: 'paused',
      tabId: 70,
      why: 'bot-check',
    });
    expect(log.filter((line) => line.startsWith('closed'))).toEqual([]);
  });

  it('carries on what was running in its tab when the background wakes', async () => {
    const queue = storage();
    await queue.add([application(1), application(2)]);
    const { windows, log } = browserOf();
    const { session } = sessionOf();
    await queueRunner({ queue, windows, session, run: agent().run }).tick();

    // The browser put the background to sleep mid-run; a new one wakes to the same session.
    const woken = agent();
    await queueRunner({ queue, windows, session, run: woken.run }).tick();

    expect(woken.started).toEqual(['Fleet Planner 1 in tab 70', 'Fleet Planner 2 in tab 71']);
    expect(log).toHaveLength(2);
  });

  it('carries on only a tab it opened this session, and sends back the rest', async () => {
    const queue = storage();
    const [ours, imported, older] = await queue.add([
      application(1),
      application(2),
      application(3),
    ]);
    if (ours === undefined || imported === undefined || older === undefined) {
      throw new Error('Nothing was added.');
    }
    // The queue opened window 9 and tab 90 this session. A row from a backup names tab 91 in
    // window 9 too, by chance: a tab of the person's. Another is from before the browser
    // restarted, in a window that's gone.
    await queue.start(ours.id, { tabId: 90, windowId: 9 }, 1_000);
    await queue.start(imported.id, { tabId: 91, windowId: 9 }, 1_000);
    await queue.start(older.id, { tabId: 40, windowId: 4 }, 1_000);
    const { windows, tabs, log } = browserOf(9);
    tabs.set(90, 9);
    tabs.set(91, 9);
    const { run, started } = agent();

    await queueRunner({ queue, windows, session: sessionOf(9, [90]).session, run }).tick();

    // The person's tab is neither driven nor closed: that application starts afresh beside.
    expect(started).toEqual(['Fleet Planner 1 in tab 90', 'Fleet Planner 2 in tab 92']);
    expect(log).toEqual(['tab 92: https://job-boards.greenhouse.io/northwind/jobs/2']);
    expect(await stateOf(queue, 'Fleet Planner 3')).toEqual({
      state: 'waiting',
      tabId: undefined,
      why: undefined,
    });
  });

  it('runs one the person carried on in its tab, in its turn, and afresh where that tab isn’t the queue’s', async () => {
    const queue = storage();
    const [checked, moved, next] = await queue.add([
      application(1),
      application(2),
      application(3),
    ]);
    if (checked === undefined || moved === undefined || next === undefined) {
      throw new Error('Nothing was added.');
    }
    // Both paused, the person did their part and carried them on. The queue opened tab 90 in
    // window 9 this session; tab 91 is named by a row from a backup, by chance a tab of theirs.
    for (const [item, tabId] of [
      [checked, 90],
      [moved, 91],
    ] as const) {
      await queue.start(item.id, { tabId, windowId: 9 }, 1_000);
      await queue.pause(item.id, 'asked', { askedOf: ['Do you have a work permit?'] });
      await queue.carryOn(item.id);
    }
    const { windows, tabs, log } = browserOf(9);
    tabs.set(90, 9);
    tabs.set(91, 9);
    const { run, started } = agent();

    await queueRunner({ queue, windows, session: sessionOf(9, [90]).session, run }).tick();

    // Two at a time, as ever: the third waits its turn.
    expect(started).toEqual(['Fleet Planner 1 in tab 90', 'Fleet Planner 2 in tab 92']);
    expect(log).toEqual(['tab 92: https://job-boards.greenhouse.io/northwind/jobs/2']);
    expect(await stateOf(queue, 'Fleet Planner 3')).toMatchObject({ state: 'waiting' });
    // What they answered stays with the page it's on: opened anew, the form is asked of afresh.
    expect((await queue.get(checked.id))?.askedOf).toEqual(['Do you have a work permit?']);
    expect(await queue.get(moved.id)).not.toHaveProperty('askedOf');
  });

  it('tells of each application as it pauses, and once of the queue done, as it turns itself off', async () => {
    const queue = storage();
    await queue.add([application(1), application(2)]);
    const { run, end } = agent();
    const paused: string[] = [];
    let done = 0;
    // On until it turns itself off, as `turnOffIfDone` does once nothing's left.
    let on = true;
    const runner = queueRunner({
      queue,
      windows: browserOf().windows,
      session: sessionOf().session,
      run,
      paused: (item) => paused.push(`${item.title} ${String(item.why)}`),
      done: () => (done += 1),
      isOn: () => Promise.resolve(on),
      turnOff: () => Promise.resolve(!(on = false)),
    });
    await runner.tick();

    end('Fleet Planner 1', { state: 'paused', why: 'bot-check' });
    end('Fleet Planner 2', { state: 'ended', why: 'sent' });

    await vi.waitFor(() => {
      expect(done).toBe(1);
    });
    expect(on).toBe(false);
    // Off, later looks tell of nothing more.
    await runner.tick();
    expect(done).toBe(1);
    // The sent one is over, and told of only in the queue's summing up.
    expect(paused).toEqual(['Fleet Planner 1 bot-check']);
  });

  it('tells of none done where turning off finds more to do', async () => {
    const queue = storage();
    await queue.add([application(1)]);
    const { run, end } = agent();
    let done = 0;
    const runner = queueRunner({
      queue,
      windows: browserOf().windows,
      session: sessionOf().session,
      run,
      done: () => (done += 1),
      turnOff: () => Promise.resolve(false),
    });
    await runner.tick();

    end('Fleet Planner 1', { state: 'ended', why: 'sent' });
    await vi.waitFor(async () => {
      expect(await stateOf(queue, 'Fleet Planner 1')).toMatchObject({ state: 'ended' });
    });
    await runner.tick();

    expect(done).toBe(0);
  });

  it('says it has nothing to do once its last application ends in an error, or the person stops it', async () => {
    // An application whose run throws is left to the person, and the queue has nothing left: the
    // background lets the computer sleep again.
    const failing = storage();
    await failing.add([application(1)]);
    const told: boolean[] = [];
    await queueRunner({
      queue: failing,
      windows: browserOf().windows,
      session: sessionOf().session,
      run: () => Promise.reject(new Error('The page went away mid-run.')),
      busy: (is) => told.push(is),
    }).tick();
    await vi.waitFor(() => {
      expect(told.at(-1)).toBe(false);
    });
    expect(await stateOf(failing, 'Fleet Planner 1')).toMatchObject({
      state: 'paused',
      why: 'unfinished',
    });

    // Stopped by the person: what's under way goes back to waiting, and it says the same.
    const stopped = storage();
    await stopped.add([application(1), application(2), application(3)]);
    let on = true;
    const busy: boolean[] = [];
    const runner = queueRunner({
      queue: stopped,
      windows: browserOf().windows,
      session: sessionOf().session,
      run: agent().run,
      isOn: () => Promise.resolve(on),
      busy: (is) => busy.push(is),
    });
    await runner.tick();
    expect(busy.at(-1)).toBe(true);
    on = false;
    await runner.tick();
    await vi.waitFor(() => {
      expect(busy.at(-1)).toBe(false);
    });
  });

  it('runs as many at once as the person chose, read at each look', async () => {
    const queue = storage();
    await queue.add([1, 2, 3, 4, 5].map(application));
    const { windows } = browserOf();
    const { run, started, end } = agent();
    let chosen = 3;
    const runner = queueRunner({
      queue,
      windows,
      session: sessionOf().session,
      run,
      atOnce: () => Promise.resolve(chosen),
    });

    await runner.tick();
    expect(started).toHaveLength(3);

    // Down to one: the two that end aren't followed by more while one still runs.
    chosen = 1;
    end('Fleet Planner 1', { state: 'ended', why: 'sent' });
    end('Fleet Planner 2', { state: 'ended', why: 'sent' });
    await vi.waitFor(async () => {
      expect(await stateOf(queue, 'Fleet Planner 2')).toMatchObject({ state: 'ended' });
    });
    await runner.tick();
    expect(started).toHaveLength(3);
  });

  it('runs two at once where the person’s choice can’t be read', async () => {
    const queue = storage();
    await queue.add([1, 2, 3].map(application));
    const { run, started } = agent();

    await queueRunner({
      queue,
      windows: browserOf().windows,
      session: sessionOf().session,
      run,
      atOnce: () => Promise.reject(new Error('The database is shut.')),
    }).tick();

    expect(started).toHaveLength(2);
  });

  it('never opens one whose submit was pressed: it waits, with no tab, for the person', async () => {
    const queue = storage();
    const [pressed, next] = await queue.add([application(1), application(2)]);
    if (pressed === undefined || next === undefined) throw new Error('Nothing was added.');
    // Its submit was pressed in a tab from before the browser restarted.
    await queue.start(pressed.id, { tabId: 40, windowId: 4 }, 1_000);
    await queue.learned(pressed.id, { pressedAt: 2_000 });
    const { windows, log } = browserOf();
    const { run, started } = agent();

    await queueRunner({ queue, windows, session: sessionOf().session, run, atOnce: 1 }).tick();

    expect(await stateOf(queue, 'Fleet Planner 1')).toEqual({
      state: 'paused',
      tabId: undefined,
      why: 'submit-unclear',
    });
    expect(started).toEqual(['Fleet Planner 2 in tab 70']);
    expect(log).toEqual(['window 7, tab 70: https://job-boards.greenhouse.io/northwind/jobs/2']);
  });

  it('waits out a rate limit in its tab, starting nothing new meanwhile, then carries it on there', async () => {
    const queue = storage();
    await queue.add([application(1), application(2), application(3)]);
    const { windows, log } = browserOf();
    const { run, started, end } = agent();
    let clock = 10_000;
    const busy: boolean[] = [];
    const runner = queueRunner({
      queue,
      windows,
      session: sessionOf().session,
      run,
      busy: (is) => busy.push(is),
      now: () => clock,
    });
    await runner.tick();

    end('Fleet Planner 1', { state: 'later', why: 'rate-limit' });
    await vi.waitFor(async () => {
      expect(await stateOf(queue, 'Fleet Planner 1')).toMatchObject({ state: 'running' });
      expect(busy.at(-1)).toBe(true);
    });
    // Its tab stays, and the third doesn't start while the first waits its minute.
    expect(log.filter((line) => line.startsWith('closed'))).toEqual([]);
    expect(started).toHaveLength(2);
    clock += 30_000;
    await runner.tick();
    expect(started).toHaveLength(2);

    clock += 31_000;
    await runner.tick();

    expect(started).toEqual([
      'Fleet Planner 1 in tab 70',
      'Fleet Planner 2 in tab 71',
      'Fleet Planner 1 in tab 70',
    ]);
    end('Fleet Planner 2', { state: 'paused', why: 'ready-to-submit' });
    await vi.waitFor(() => {
      expect(started.at(-1)).toBe('Fleet Planner 3 in tab 72');
    });
  });

  it('holds the whole queue while every free allowance is used up, says so once, and carries on in its tabs once the first is back', async () => {
    const queue = storage();
    await queue.add([application(1), application(2), application(3)]);
    const { windows, log } = browserOf();
    const { run, started, end } = agent();
    let clock = 10_000;
    const back = clock + 8 * 60 * 60_000;
    const busy: boolean[] = [];
    const told: number[] = [];
    let kept = 0;
    const runner = queueRunner({
      queue,
      windows,
      session: sessionOf().session,
      run,
      busy: (is) => busy.push(is),
      allowanceBack: () => Promise.resolve(back),
      hold: {
        until: () => Promise.resolve(kept),
        set: (until) => {
          kept = until;
          return Promise.resolve();
        },
      },
      ranOut: (until) => told.push(until),
      now: () => clock,
    });
    await runner.tick();

    end('Fleet Planner 1', { state: 'out', why: 'allowance' });
    end('Fleet Planner 2', { state: 'out', why: 'allowance' });
    await vi.waitFor(() => {
      expect(busy.at(-1)).toBe(false);
    });
    // Each rests in its tab, the queue is held till the first allowance is back, and it's told
    // once, though both ran out.
    expect(await stateOf(queue, 'Fleet Planner 1')).toMatchObject({ state: 'running', tabId: 70 });
    expect((await queue.inState('running')).map((item) => item.notBefore)).toEqual([back, back]);
    expect([kept, told]).toEqual([back, [back]]);
    expect(log.filter((line) => line.startsWith('closed'))).toEqual([]);
    clock += 60 * 60_000;
    await runner.tick();
    expect(started).toHaveLength(2);

    clock = back + 1;
    await runner.tick();

    expect(started).toEqual([
      'Fleet Planner 1 in tab 70',
      'Fleet Planner 2 in tab 71',
      'Fleet Planner 1 in tab 70',
      'Fleet Planner 2 in tab 71',
    ]);
    expect(busy.at(-1)).toBe(true);
    // None was counted as a rate limit.
    expect((await queue.inState('running')).map((item) => item.limited)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it('leaves to the person an allowance used up that’s no free one’s, as a paid key out of credit', async () => {
    const queue = storage();
    await queue.add([application(1)]);
    const { run, end } = agent();
    const told: number[] = [];
    const paused: string[] = [];
    const runner = queueRunner({
      queue,
      windows: browserOf().windows,
      session: sessionOf().session,
      run,
      allowanceBack: () => Promise.resolve(undefined),
      ranOut: (until) => told.push(until),
      paused: (item) => paused.push(`${item.title}: ${String(item.why)}`),
    });
    await runner.tick();

    end('Fleet Planner 1', { state: 'out', why: 'allowance' });

    await vi.waitFor(async () => {
      expect(await stateOf(queue, 'Fleet Planner 1')).toMatchObject({
        state: 'paused',
        why: 'ai-quota',
      });
    });
    expect([paused, told]).toEqual([['Fleet Planner 1: ai-quota'], []]);
  });

  it('keeps holding after the background slept, from the hold it kept, starting nothing and keeping nothing awake', async () => {
    const queue = storage();
    await queue.add([application(1)]);
    const { run, started } = agent();
    const clock = 10_000;
    const busy: boolean[] = [];
    const runner = queueRunner({
      queue,
      windows: browserOf().windows,
      session: sessionOf().session,
      run,
      busy: (is) => busy.push(is),
      hold: { until: () => Promise.resolve(clock + 60_000), set: () => Promise.resolve() },
      now: () => clock,
    });

    await runner.tick();

    expect([started, busy]).toEqual([[], [false]]);
  });

  it('waits a minute after a rate limit, twice as long each time in a row, 15 minutes at most', () => {
    expect([0, 1, 2, 3, 4, 9].map((limited) => waitAfter(limited) / 60_000)).toEqual([
      1, 2, 4, 8, 15, 15,
    ]);
  });

  it('opens nothing on a site fillfree may not use yet: it waits for the person, and the next runs', async () => {
    const queue = storage();
    await queue.add([
      { address: 'https://careers.northwind.example/jobs/fleet-planner', title: 'On their site' },
      application(2),
    ]);
    const { windows, log } = browserOf();
    const { run, started } = agent();
    const allowed = (address: string) =>
      Promise.resolve(new URL(address).hostname === 'job-boards.greenhouse.io');

    await queueRunner({
      queue,
      windows,
      session: sessionOf().session,
      run,
      mayUse: allowed,
      atOnce: 1,
    }).tick();

    expect(await stateOf(queue, 'On their site')).toEqual({
      state: 'paused',
      tabId: undefined,
      why: 'site-access',
    });
    expect(started).toEqual(['Fleet Planner 2 in tab 70']);
    expect(log).toEqual(['window 7, tab 70: https://job-boards.greenhouse.io/northwind/jobs/2']);
  });

  it('takes a site check that throws as a no, and goes on with the next', async () => {
    const queue = storage();
    await queue.add([application(1), application(2)]);
    const { windows } = browserOf();
    const { run, started } = agent();
    // Thrown before any answer, as an address the access service can't read would be.
    const mayUse = (address: string) => {
      if (address.endsWith('/1')) throw new Error('fillfree only works on web pages.');
      return Promise.resolve(true);
    };

    await queueRunner({
      queue,
      windows,
      session: sessionOf().session,
      run,
      mayUse,
      atOnce: 1,
    }).tick();

    expect(await stateOf(queue, 'Fleet Planner 1')).toMatchObject({
      state: 'paused',
      why: 'site-access',
    });
    expect(started).toEqual(['Fleet Planner 2 in tab 70']);
  });

  it('starts nothing while the queue is off, and turns itself off once nothing’s left', async () => {
    const queue = storage();
    await queue.add([application(1)]);
    const { windows } = browserOf();
    const { run, started, end } = agent();
    let on = false;
    const runner = queueRunner({
      queue,
      windows,
      session: sessionOf().session,
      run,
      isOn: () => Promise.resolve(on),
      turnOff: () => Promise.resolve((on = false)),
    });

    await runner.tick();
    expect(started).toEqual([]);
    on = true;
    await runner.tick();
    expect(started).toEqual(['Fleet Planner 1 in tab 70']);

    end('Fleet Planner 1', { state: 'paused', why: 'ready-to-submit' });
    await vi.waitFor(() => {
      expect(on).toBe(false);
    });
    // Added later, it waits for the person's Start.
    await queue.add([application(2)]);
    await runner.tick();
    expect(started).toHaveLength(1);
  });

  it('stops what’s under way when the person stops the queue, back to waiting with its tab closed', async () => {
    const queue = storage();
    await queue.add([application(1), application(2), application(3)]);
    const { windows, log } = browserOf();
    const { run, started } = agent();
    let on = true;
    const runner = queueRunner({
      queue,
      windows,
      session: sessionOf().session,
      run,
      isOn: () => Promise.resolve(on),
    });
    await runner.tick();

    on = false;
    await runner.tick();

    await vi.waitFor(async () => {
      expect((await queue.inState('waiting')).map(({ title }) => title)).toEqual([
        'Fleet Planner 1',
        'Fleet Planner 2',
        'Fleet Planner 3',
      ]);
    });
    expect(log.filter((line) => line.startsWith('closed'))).toEqual([
      'closed tab 70',
      'closed tab 71',
    ]);
    expect(started).toHaveLength(2);
  });

  it('leaves everything as it is where it can’t read whether the queue is on', async () => {
    const queue = storage();
    await queue.add([application(1), application(2), application(3)]);
    const { windows, log } = browserOf();
    const { run, started } = agent();
    let reads = 0;
    const busy: boolean[] = [];
    const runner = queueRunner({
      queue,
      windows,
      session: sessionOf().session,
      run,
      busy: (is) => busy.push(is),
      isOn: () =>
        (reads += 1) === 1 ? Promise.resolve(true) : Promise.reject(new Error('Closed.')),
    });
    await runner.tick();

    await runner.tick();

    // Neither stopped nor started: the two under way run on, and the third still waits.
    expect(started).toHaveLength(2);
    expect(log.filter((line) => line.startsWith('closed'))).toEqual([]);
    expect((await queue.inState('running')).map(({ title }) => title)).toEqual([
      'Fleet Planner 1',
      'Fleet Planner 2',
    ]);
    expect(busy.at(-1)).toBe(true);
  });

  it('sends back what was under way when the background slept, if the queue was stopped since', async () => {
    const queue = storage();
    await queue.add([application(1)]);
    const { windows, log } = browserOf();
    const { session } = sessionOf();
    await queueRunner({ queue, windows, session, run: agent().run }).tick();

    // A new background wakes after the person stopped the queue.
    const woken = agent();
    await queueRunner({
      queue,
      windows,
      session,
      run: woken.run,
      isOn: () => Promise.resolve(false),
    }).tick();

    expect(woken.started).toEqual([]);
    expect(await stateOf(queue, 'Fleet Planner 1')).toEqual({
      state: 'waiting',
      tabId: undefined,
      why: undefined,
    });
    expect(log.at(-1)).toBe('closed tab 70');
  });

  it('opens a new window where the queue’s was closed', async () => {
    const queue = storage();
    await queue.add([application(1)]);
    const { windows, log } = browserOf(12);
    const { session, kept } = sessionOf(7);
    const { run } = agent();

    await queueRunner({ queue, windows, session, run }).tick();

    expect(log).toEqual(['window 12, tab 120: https://job-boards.greenhouse.io/northwind/jobs/1']);
    expect(kept()).toEqual({ windowId: 12, tabIds: [120] });
  });

  it('never opens a LinkedIn job: it’s refused, and the next runs in its turn', async () => {
    const queue = storage();
    // Adding one is refused (`queue-repository.test.ts`); this row came back with a backup.
    await queue.create({
      address: 'https://www.linkedin.com/jobs/view/4417702',
      title: 'On LinkedIn',
      state: 'waiting',
    });
    await queue.add([application(2)]);
    const { windows, log } = browserOf();
    const { run, started } = agent();

    await queueRunner({ queue, windows, session: sessionOf().session, run, atOnce: 1 }).tick();

    expect(await stateOf(queue, 'On LinkedIn')).toMatchObject({ state: 'ended', why: 'refused' });
    expect(started).toEqual(['Fleet Planner 2 in tab 70']);
    expect(log).toEqual(['window 7, tab 70: https://job-boards.greenhouse.io/northwind/jobs/2']);
  });
});
