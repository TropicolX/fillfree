import { beforeEach, describe, expect, it } from 'vitest';
import { setLogSink } from '../lib/logger';
import { BOARD_ALARM, startBoard } from './board';
import type { Alarms } from './repeating';

/** Alarms as the browser keeps them, with a way to ring them. */
function alarms() {
  const created: unknown[] = [];
  const listeners: ((alarm: { name: string }) => void)[] = [];
  const api: Alarms = {
    get: () => Promise.resolve(undefined),
    create: (name, info) => created.push({ name, info }),
    onAlarm: { addListener: (listener) => listeners.push(listener) },
  };
  const ring = async (name: string) => {
    for (const listener of listeners) listener({ name });
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { api, created, ring };
}

let logged: string[];
beforeEach(() => {
  logged = [];
  setLogSink((level, message) => logged.push(`${level}: ${message}`));
});

const every = () => Promise.resolve(true);

/** The board started, with what was asked for of it, in turn. */
function started(isInUse: boolean, comes: () => Promise<boolean> = every) {
  const { api, created, ring } = alarms();
  const asked: string[] = [];
  const wanted = startBoard(api, {
    isInUse: () => Promise.resolve(isInUse),
    refresh: () => {
      asked.push('all');
      return comes();
    },
    counts: async () => {
      asked.push('counts');
      await comes();
    },
  });
  return { created, ring, asked, wanted };
}

describe('the job board in the background', () => {
  it('is refreshed every hour while it’s in use', async () => {
    const { created, ring, asked } = started(true);
    await ring(BOARD_ALARM);
    expect(created).toEqual([
      { name: BOARD_ALARM, info: { delayInMinutes: 1, periodInMinutes: 60 } },
    ]);
    expect(asked).toEqual(['all']);
    await ring('another');
    expect(asked).toHaveLength(1);
  });

  it('isn’t asked for by itself until then, and is at a page’s word', async () => {
    const { ring, asked, wanted } = started(false);
    await ring(BOARD_ALARM);
    expect(asked).toEqual([]);
    expect(await wanted()).toBe(true);
    expect(asked).toEqual(['all']);
  });

  it('gives how many jobs each country has alone, to choose from', async () => {
    const { asked, wanted } = started(false);
    expect(await wanted('counts')).toBe(true);
    expect(asked).toEqual(['counts']);
  });

  it('is refreshed one at a time', async () => {
    let [under, most] = [0, 0];
    const { wanted } = started(true, async () => {
      most = Math.max(most, (under += 1));
      await new Promise((resolve) => setTimeout(resolve));
      under -= 1;
      return true;
    });
    expect(await Promise.all([wanted(), wanted(), wanted()])).toEqual([true, true, true]);
    expect(most).toBe(1);
  });

  it('says where a country’s files couldn’t be had', async () => {
    const { wanted } = started(true, () => Promise.resolve(false));
    expect(await wanted()).toBe(false);
  });

  it('says where it couldn’t be reached, and why in the log', async () => {
    const down = () => Promise.reject(new Error('index.json answered 503'));
    const { ring, wanted } = started(true, down);
    expect(await wanted('counts')).toBe(false);
    await ring(BOARD_ALARM);
    expect(logged).toEqual([
      'warn: Job board: it couldn’t be reached',
      'warn: Job board: it couldn’t be reached',
    ]);
  });
});
