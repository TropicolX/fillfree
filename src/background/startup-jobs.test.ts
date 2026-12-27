import { beforeEach, describe, expect, it } from 'vitest';
import { setLogSink } from '../lib/logger';
import type { Alarms } from './repeating';
import { STARTUP_JOBS_ALARM, startStartupJobs } from './startup-jobs';

/** The readings started, with a way to ring the alarm. */
function started(read: () => Promise<void>) {
  const created: unknown[] = [];
  const listeners: ((alarm: { name: string }) => void)[] = [];
  const api: Alarms = {
    get: () => Promise.resolve(undefined),
    create: (name, info) => created.push({ name, info }),
    onAlarm: { addListener: (listener) => listeners.push(listener) },
  };
  let pings = 0;
  /** What's done every so often until it's stopped, by how often. */
  const repeating = new Map<number, () => void>();
  const readOn = startStartupJobs(
    api,
    read,
    () => Promise.resolve((pings += 1)),
    (ms, then) => {
      repeating.set(ms, then);
      return () => repeating.delete(ms);
    },
  );
  const ring = async () => {
    for (const listener of listeners) listener({ name: STARTUP_JOBS_ALARM });
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { created, ring, readOn, repeating, pings: () => pings };
}

let logged: string[];
beforeEach(() => {
  logged = [];
  setLogSink((level, message) => logged.push(`${level}: ${message}`));
});

describe('Startup Jobs in the background', () => {
  it('is read every 20 minutes, one reading at a time, and as what they chose changes', async () => {
    const ends: (() => void)[] = [];
    const { created, ring, readOn } = started(
      () => new Promise((resolve) => void ends.push(resolve)),
    );
    await ring();
    expect(created).toEqual([
      { name: STARTUP_JOBS_ALARM, info: { delayInMinutes: 1, periodInMinutes: 20 } },
    ]);
    await ring();
    expect(ends).toHaveLength(1);
    // One under way was for what they'd chosen before, so there's another after it.
    const after = readOn();
    expect(ends).toHaveLength(1);
    ends[0]?.();
    await new Promise((resolve) => setTimeout(resolve));
    expect(ends).toHaveLength(2);
    ends[1]?.();
    await after;
  });

  it('calls the browser every 20 seconds while it reads, so it isn’t put to sleep', async () => {
    const ends: (() => void)[] = [];
    const { ring, repeating, pings } = started(
      () => new Promise((resolve) => void ends.push(resolve)),
    );
    expect(repeating.size).toBe(0);
    await ring();
    repeating.get(20_000)?.();
    expect(pings()).toBe(1);
    ends[0]?.();
    await new Promise((resolve) => setTimeout(resolve));
    expect(repeating.size).toBe(0);
  });

  it('says in the log why a reading stopped', async () => {
    const { ring, readOn, repeating } = started(() => Promise.reject(new Error('offline')));
    await ring();
    await readOn();
    expect(logged).toEqual([
      'warn: Startup Jobs: the reading stopped',
      'warn: Startup Jobs: the reading stopped',
    ]);
    expect(repeating.size).toBe(0);
  });
});
