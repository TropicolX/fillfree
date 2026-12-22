import { describe, expect, it } from 'vitest';
import type { Settings } from '../storage/settings';
import { keepVisit, keepVisits, visitedAt } from './visits';

/** A moment on a day of December 2026, in the device's own time. */
const at = (date: number, hour: number) => new Date(2026, 11, date, hour).getTime();

describe('the dashboard’s visits', () => {
  it('counts from nothing on a first visit', () => {
    expect(visitedAt(null, at(21, 9))).toEqual({ on: '2026-12-21', last: at(21, 9) });
  });

  it('keeps what it counts from all day, so a reload doesn’t clear it', () => {
    const morning = { on: '2026-12-22', last: at(22, 9), since: at(21, 18) };
    expect(visitedAt(morning, at(22, 15))).toEqual({
      on: '2026-12-22',
      last: at(22, 15),
      since: at(21, 18),
    });
    // A visit kept later than this one keeps its own moment.
    expect(visitedAt(morning, at(22, 8)).last).toBe(at(22, 9));
  });

  it('counts from when it was last open on an earlier day, the next day or days after', () => {
    const kept = { on: '2026-12-18', last: at(18, 17), since: at(15, 10) };
    expect(visitedAt(kept, at(22, 9))).toEqual({
      on: '2026-12-22',
      last: at(22, 9),
      since: at(18, 17),
    });
    expect(visitedAt({ on: '2026-12-21', last: at(21, 23) }, at(22, 0))).toEqual({
      on: '2026-12-22',
      last: at(22, 0),
      since: at(21, 23),
    });
  });

  it('keeps the visit and gives what it counts from', async () => {
    let kept: Settings['dashboardVisits'] = { on: '2026-12-21', last: at(21, 18) };
    const settings = {
      get: () => Promise.resolve(kept),
      set: (_key: 'dashboardVisits', value: Settings['dashboardVisits']) => {
        kept = value;
        return Promise.resolve();
      },
    };
    await expect(keepVisit(settings, at(22, 9))).resolves.toBe(at(21, 18));
    expect(kept).toEqual({ on: '2026-12-22', last: at(22, 9), since: at(21, 18) });
    await expect(keepVisit(settings, at(22, 10))).resolves.toBe(at(21, 18));
  });

  it('keeps the visit again each time the page is hidden, not as it’s shown', async () => {
    let kept: Settings['dashboardVisits'] = { on: '2026-12-21', last: at(21, 18) };
    const settings = {
      get: () => Promise.resolve(kept),
      set: (_key: 'dashboardVisits', value: Settings['dashboardVisits']) => {
        kept = value;
        return Promise.resolve();
      },
    };
    const listeners: (() => void)[] = [];
    const page = {
      visibilityState: 'visible',
      addEventListener: (_type: 'visibilitychange', listener: () => void) => {
        listeners.push(listener);
      },
    };
    let now = at(22, 9);
    await expect(keepVisits(settings, page, () => now)).resolves.toBe(at(21, 18));
    /** The page shown or hidden an hour on, and what it does with that let run. */
    const turn = async (to: string) => {
      page.visibilityState = to;
      now += 60 * 60 * 1000;
      for (const listener of listeners) listener();
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    await turn('visible');
    expect(kept.last).toBe(at(22, 9));
    await turn('hidden');
    expect(kept).toEqual({ on: '2026-12-22', last: at(22, 11), since: at(21, 18) });
  });
});
