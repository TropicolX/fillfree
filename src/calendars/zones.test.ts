import { describe, expect, it } from 'vitest';
import { instantIn, offsetIn, offsetOf, yearlyOf, type Wall, type Zone } from './zones';

const wall = (iso: string): Wall => {
  const [date = '', time = ''] = iso.split('T');
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute, second] = time.split(':').map(Number);
  return {
    year: year ?? 0,
    month: month ?? 0,
    day: day ?? 0,
    hour: hour ?? 0,
    minute: minute ?? 0,
    second: second ?? 0,
  };
};

const at = (iso: string) => Date.parse(iso);

/** Central European time as Outlook defines it: +1, and +2 from March's last Sunday to October's. */
const CENTRAL: Zone = [
  {
    start: Date.UTC(1601, 0, 1, 3),
    from: 120,
    to: 60,
    rule: yearlyOf('FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10'),
  },
  {
    start: Date.UTC(1601, 0, 1, 2),
    from: 60,
    to: 120,
    rule: yearlyOf('FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3'),
  },
];

describe('a calendar’s time zones (SPEC 4.12)', () => {
  it('reads offsets and yearly changes as files write them', () => {
    expect(offsetOf('+0100')).toBe(60);
    expect(offsetOf('-0530')).toBe(-330);
    expect(offsetOf('0100')).toBeUndefined();
    expect(yearlyOf('FREQ=YEARLY;BYMONTH=3;BYDAY=2SU')).toEqual({
      month: 3,
      week: 2,
      weekday: 0,
      until: undefined,
    });
    expect(yearlyOf('FREQ=MONTHLY;BYMONTH=3;BYDAY=2SU')).toBeUndefined();
  });

  it('works out a file’s zone on either side of each change', () => {
    // In 2026, March's last Sunday is the 29th, October's the 25th.
    expect(offsetIn(CENTRAL, wall('2026-03-29T01:59:00'))).toBe(60);
    expect(offsetIn(CENTRAL, wall('2026-03-29T03:00:00'))).toBe(120);
    expect(offsetIn(CENTRAL, wall('2026-10-25T01:00:00'))).toBe(120);
    expect(offsetIn(CENTRAL, wall('2026-10-25T04:00:00'))).toBe(60);
    expect(offsetIn(CENTRAL, wall('2027-01-05T12:00:00'))).toBe(60);
  });

  it('reads a zone the browser knows by its rules, before the file’s', () => {
    const zones = new Map([['Asia/Kolkata', CENTRAL]]);
    expect(instantIn(wall('2026-12-18T14:00:00'), 'Asia/Kolkata', zones)).toBe(
      at('2026-12-18T08:30:00Z'),
    );
    expect(instantIn(wall('2026-07-01T09:00:00'), 'America/New_York', new Map())).toBe(
      at('2026-07-01T13:00:00Z'),
    );
    // Half an hour after New York's clocks went forward, its offset where a first guess lands
    // is still the winter's.
    expect(instantIn(wall('2026-03-08T03:30:00'), 'America/New_York', new Map())).toBe(
      at('2026-03-08T07:30:00Z'),
    );
  });

  it('reads a zone only the file names by its own rules, and none at all as the device’s', () => {
    const zones = new Map([['W. Europe Standard Time', CENTRAL]]);
    expect(instantIn(wall('2026-07-01T09:00:00'), 'W. Europe Standard Time', zones)).toBe(
      at('2026-07-01T07:00:00Z'),
    );
    const device = new Date(2026, 6, 1, 9).getTime();
    expect(instantIn(wall('2026-07-01T09:00:00'), undefined, zones)).toBe(device);
    expect(instantIn(wall('2026-07-01T09:00:00'), 'Nowhere Standard Time', zones)).toBe(device);
  });
});
