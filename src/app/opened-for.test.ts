import { describe, expect, it } from 'vitest';
import { keepOpened, openedTabsIn, type OpenedFor } from './opened-for';

/* The jobs "Apply" opened tabs for, in a stand-in for session storage and for the browser's tabs. */

const PILOT: OpenedFor = {
  title: 'Harbour Pilot',
  company: 'Practice Studio',
  address: 'https://jobs.lever.co/practice-studio/1/apply',
};
const PLANNER: OpenedFor = { ...PILOT, title: 'Fleet Planner' };

function world() {
  let time = 0;
  const kept: Record<string, unknown> = {};
  const listeners = new Set<(keys: readonly string[]) => void>();
  const tabs = openedTabsIn(
    {
      get: (key) => Promise.resolve(key in kept ? { [key]: kept[key] } : {}),
      set: (items) => {
        Object.assign(kept, items);
        for (const heard of listeners) heard(Object.keys(items));
        return Promise.resolve();
      },
      remove: (key) => {
        Reflect.deleteProperty(kept, key);
        return Promise.resolve();
      },
    },
    (heard) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
    () => time,
  );
  let made: (tab: { id?: number; openerTabId?: number }) => void = () => undefined;
  const press = keepOpened(
    tabs,
    {
      addListener: (heard) => {
        made = heard;
      },
    },
    () => time,
  );
  return {
    kept,
    tabs,
    press,
    opens: (tab: { id?: number; openerTabId?: number }) => {
      made(tab);
    },
    pass: (ms: number) => {
      time += ms;
    },
  };
}

describe('the job a tab was opened for', () => {
  it('is kept with the tab its press opened, and heard of as it is', async () => {
    const { tabs, press, opens } = world();
    const heard: number[] = [];
    const stop = tabs.watch((tabId) => heard.push(tabId));

    press(3, PILOT);
    expect(heard).toEqual([]);
    opens({ id: 8, openerTabId: 3 });

    expect(await tabs.of(8)).toEqual(PILOT);
    expect(heard).toEqual([8]);
    expect(await tabs.of(3)).toBeUndefined();

    stop();
    press(3, PLANNER);
    opens({ id: 9, openerTabId: 3 });
    expect(heard).toEqual([8]);
    expect(await tabs.of(9)).toEqual(PLANNER);
    expect(await tabs.of(8)).toEqual(PILOT);
  });

  it('is forgotten for the one tab when asked', async () => {
    const { kept, tabs, press, opens } = world();
    press(3, PILOT);
    opens({ id: 8, openerTabId: 3 });
    press(3, PLANNER);
    opens({ id: 9, openerTabId: 3 });

    await tabs.forget(8);
    expect(await tabs.of(8)).toBeUndefined();
    expect(await tabs.of(9)).toEqual(PLANNER);
    expect(Object.keys(kept)).toEqual(['openedFor 9']);
  });

  it('is the tab’s for a quarter of an hour, as pages nobody can read say nothing of moving on', async () => {
    const { tabs, press, opens, pass } = world();
    pass(60_000);
    press(3, PILOT);
    opens({ id: 8, openerTabId: 3 });
    pass(15 * 60_000);
    expect(await tabs.of(8)).toEqual(PILOT);
    pass(1);
    expect(await tabs.of(8)).toBeUndefined();
  });

  it('isn’t another tab’s: one opened from elsewhere, by hand, or by the next link', async () => {
    const { tabs, press, opens } = world();
    press(3, PILOT);
    opens({ id: 5, openerTabId: 4 });
    opens({ id: 6 });
    opens({ id: 7, openerTabId: 3 });
    opens({ id: 8, openerTabId: 3 });
    expect(await tabs.of(5)).toBeUndefined();
    expect(await tabs.of(6)).toBeUndefined();
    expect(await tabs.of(7)).toEqual(PILOT);
    expect(await tabs.of(8)).toBeUndefined();
  });

  it('isn’t a tab’s that comes long after a press that opened none', async () => {
    const { tabs, press, opens, pass } = world();
    press(3, PILOT);
    pass(5001);
    opens({ id: 7, openerTabId: 3 });
    expect(await tabs.of(7)).toBeUndefined();

    press(3, PLANNER);
    pass(5000);
    opens({ id: 8, openerTabId: 3 });
    expect(await tabs.of(8)).toEqual(PLANNER);
  });

  it('is nothing where what’s kept isn’t a job, and hears of no other kind of change', async () => {
    const { kept, tabs } = world();
    kept['openedFor 7'] = { job: { title: 'Harbour Pilot' }, at: 0 };
    expect(await tabs.of(7)).toBeUndefined();

    const heard: number[] = [];
    const all = openedTabsIn(
      {
        get: () => Promise.resolve({}),
        set: () => Promise.resolve(),
        remove: () => Promise.resolve(),
      },
      (hears) => {
        hears(['menuSave 7', 'openedFor 9']);
        return () => undefined;
      },
    );
    all.watch((tabId) => heard.push(tabId));
    expect(heard).toEqual([9]);
  });
});
