import { describe, expect, it, vi } from 'vitest';
import type { SettingsRepository } from '../../storage/settings';
import { queueControl, type ControlBrowser } from './queue-control';

/* Starting and stopping the queue, over stand-ins for settings and the browser. */

/** Settings holding only whether the queue is on, and what was done, in order, in `did`. */
function standIns({ power = true, granted = true } = {}) {
  const did: string[] = [];
  let on = false;
  const settings: Pick<SettingsRepository, 'get' | 'set'> = {
    get: () => Promise.resolve(on) as never,
    set: (key, value) => {
      // When Start was pressed, for the queue's summing up once it's done.
      if (key === 'queueCountsFrom') {
        did.push('kept when it started');
        return Promise.resolve();
      }
      did.push(`${key}: ${JSON.stringify(value)}`);
      on = value as boolean;
      return Promise.resolve();
    },
  };
  const browser: ControlBrowser = {
    permissions: {
      request: () => {
        did.push('asked to keep the computer awake');
        return Promise.resolve(granted);
      },
      contains: () => Promise.resolve(granted),
    },
    ...(power && { power: {} }),
    tell: () => Promise.resolve(did.push('told the background')),
  };
  return { settings, browser, did };
}

describe('starting and stopping the queue', () => {
  it('asks to keep the computer awake from the press itself, then turns the queue on and says so', async () => {
    const { settings, browser, did } = standIns();
    const control = queueControl(settings, browser);

    void control.start();
    // Asked first, before anything was awaited, while the press still counts as the person's.
    expect(did[0]).toBe('asked to keep the computer awake');
    await vi.waitFor(() => {
      expect(did).toEqual([
        'asked to keep the computer awake',
        'kept when it started',
        'queueOn: true',
        'told the background',
      ]);
    });

    void control.stop();
    await vi.waitFor(() => {
      expect(did.slice(4)).toEqual(['queueOn: false', 'told the background']);
    });
    expect(await control.keptAwake()).toBe(true);
  });

  /** A background that never hears what it's told. */
  const unheard = (browser: ControlBrowser): ControlBrowser => ({
    ...browser,
    tell: () => Promise.reject(new Error('No one’s there.')),
  });

  it('fails where “start” isn’t heard by the background, off again as it was', async () => {
    const { settings, browser, did } = standIns();
    await expect(queueControl(settings, unheard(browser)).start()).rejects.toThrow(
      'No one’s there.',
    );
    expect(await settings.get('queueOn')).toBe(false);
    expect(did.slice(2)).toEqual(['queueOn: true', 'queueOn: false']);

    // Already on, as where an application is carried on while others are made, it's left on.
    await settings.set('queueOn', true);
    await expect(queueControl(settings, unheard(browser)).start()).rejects.toThrow();
    expect(await settings.get('queueOn')).toBe(true);
  });

  it('stays off after “stop”, heard by the background or not', async () => {
    const { settings, browser } = standIns();
    await settings.set('queueOn', true);
    await queueControl(settings, unheard(browser)).stop();
    expect(await settings.get('queueOn')).toBe(false);
  });

  it.each(['start', 'stop'] as const)('fails where “%s” isn’t kept', async (way) => {
    const { settings, browser, did } = standIns();
    const unkept = { ...settings, set: () => Promise.reject(new Error('The disk is full.')) };
    await expect(queueControl(unkept, browser)[way]()).rejects.toThrow('The disk is full.');
    expect(did).not.toContain('told the background');
  });

  it('turns it on again once what comes first is done, without asking again, and not where that fails', async () => {
    const { settings, browser, did } = standIns();
    const control = queueControl(settings, browser);
    let carriedOn: (value: unknown) => void = () => undefined;
    const first = new Promise((resolve) => {
      carriedOn = resolve;
    });

    control.resume(first);
    await new Promise((resolve) => setTimeout(resolve, 20));
    // Not on while what comes first, an application waiting its turn again, isn't done.
    expect(did).toEqual([]);
    carriedOn(undefined);
    // Start asked to keep the computer awake: a no there isn't asked again here.
    await vi.waitFor(() => {
      expect(did).toEqual(['queueOn: true', 'told the background']);
    });

    control.resume(Promise.reject(new Error('The queue couldn’t be kept.')));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(did).toHaveLength(2);
  });

  it('starts all the same where fillfree can’t keep the computer awake, as in Firefox', async () => {
    const { settings, browser, did } = standIns({ power: false });
    const control = queueControl(settings, browser);

    void control.start();

    await vi.waitFor(() => {
      expect(did).toEqual(['kept when it started', 'queueOn: true', 'told the background']);
    });
    expect(await control.keptAwake()).toBe(false);
    expect(await queueControl(settings, standIns({ granted: false }).browser).keptAwake()).toBe(
      false,
    );
  });
});
