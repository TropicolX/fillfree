import { describe, expect, it } from 'vitest';
import type { Held } from './collect';
import { stillKnown, type Known } from './known';

const NOW = Date.parse('2027-03-01T09:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

const NORTHWIND: Known = { board: 'ashby', name: 'northwind', company: 'Northwind Freight' };
const KEY = 'ashby:northwind';
const HELD = new Map<string, Held>([[KEY, { readAt: NOW - DAY, jobs: [] }]]);
const NONE = new Map<string, Held>();

const answered = { gone: [], failed: new Map<string, string>() };
const gone = { gone: [KEY], failed: new Map<string, string>() };
const failed = { gone: [], failed: new Map([[KEY, 'HTTP 503']]) };

describe('stillKnown', () => {
  it('takes out an employer whose board was never there', () => {
    const harbour: Known = { board: 'ashby', name: 'harbour' };
    expect(stillKnown([NORTHWIND, harbour], gone, NONE, NOW)).toEqual([harbour]);
  });

  it('asks for one whose board was there for a month more, then takes it out', () => {
    const [once] = stillKnown([NORTHWIND], gone, HELD, NOW);
    expect(once).toEqual({ ...NORTHWIND, goneSince: NOW });

    // Nothing is held of it from then on.
    const known = once === undefined ? [] : [once];
    expect(stillKnown(known, gone, NONE, NOW + 30 * DAY)).toEqual(known);
    expect(stillKnown(known, gone, NONE, NOW + 31 * DAY)).toEqual([]);
  });

  it('keeps one whose board is back, and says no more of its going', () => {
    expect(stillKnown([{ ...NORTHWIND, goneSince: NOW - DAY }], answered, NONE, NOW)).toEqual([
      NORTHWIND,
    ]);
  });

  it('keeps one whose board couldn’t be read as it was', () => {
    const going = { ...NORTHWIND, goneSince: NOW - DAY };
    expect(stillKnown([going], failed, NONE, NOW)).toEqual([going]);
    expect(stillKnown([NORTHWIND], failed, NONE, NOW)).toEqual([NORTHWIND]);
  });
});
