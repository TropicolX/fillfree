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

/** The board started for the countries chosen, with the places each refresh was for. */
function started(chosen: readonly string[] | null, comes: () => Promise<boolean> = every) {
  const { api, created, ring } = alarms();
  const refreshed: (readonly string[])[] = [];
  const wanted = startBoard(api, {
    chosen: () => Promise.resolve(chosen),
    refresh: (places) => {
      refreshed.push(places);
      return comes();
    },
  });
  return { created, ring, refreshed, wanted };
}

describe('the job board in the background', () => {
  it('is refreshed every hour, for the countries chosen and the wider places they’re in', async () => {
    const { created, ring, refreshed } = started(['SE']);
    await ring(BOARD_ALARM);
    expect(created).toEqual([
      { name: BOARD_ALARM, info: { delayInMinutes: 1, periodInMinutes: 60 } },
    ]);
    expect(refreshed).toEqual([['SE', 'EU', 'europe', 'emea', 'anywhere']]);
    await ring('another');
    expect(refreshed).toHaveLength(1);
  });

  it.each([
    ['until they say', null],
    ['where they chose none', []],
  ])('isn’t asked for by itself %s, and is at a page’s word', async (_, chosen) => {
    const { ring, refreshed, wanted } = started(chosen);
    await ring(BOARD_ALARM);
    expect(refreshed).toEqual([]);
    expect(await wanted()).toBe(true);
    expect(refreshed).toEqual([[]]);
  });

  it('says where a country’s files couldn’t be had', async () => {
    const { wanted } = started(['SE'], () => Promise.resolve(false));
    expect(await wanted()).toBe(false);
  });

  it('says where it couldn’t be reached, and why in the log', async () => {
    const down = () => Promise.reject(new Error('index.json answered 503'));
    const { ring, wanted } = started(['SE'], down);
    expect(await wanted()).toBe(false);
    await ring(BOARD_ALARM);
    expect(logged).toEqual([
      'warn: Job board: it couldn’t be reached',
      'warn: Job board: it couldn’t be reached',
    ]);
  });
});
