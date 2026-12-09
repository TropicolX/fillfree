import { describe, expect, it } from 'vitest';
import { readRange, splitRange } from './dates';

describe('reading date ranges', () => {
  it('reads the ways resumes write them', () => {
    expect(readRange('2021 to now')).toEqual({ start: '2021', end: null, current: true });
    // A degree not finished yet: only its end, the year it's expected.
    expect(readRange('Expected 2028')).toEqual({ start: null, end: '2028', current: false });
    expect(readRange('Exp. May 2028')).toEqual({ start: null, end: '2028-05', current: false });
    expect(readRange('2017 to 2021')).toEqual({ start: '2017', end: '2021', current: false });
    expect(readRange('2017-2021')).toEqual({ start: '2017', end: '2021', current: false });
    expect(readRange('Jan 2020 – Mar 2022')).toEqual({
      start: '2020-01',
      end: '2022-03',
      current: false,
    });
    expect(readRange('September 2019 - Present')).toEqual({
      start: '2019-09',
      end: null,
      current: true,
    });
    expect(readRange('04/2018 — 11/2020')).toEqual({
      start: '2018-04',
      end: '2020-11',
      current: false,
    });
    expect(readRange('since 2021')).toEqual({ start: '2021', end: null, current: true });
    expect(readRange('Sept 2019 - June 2021')).toEqual({
      start: '2019-09',
      end: '2021-06',
      current: false,
    });
    expect(readRange('2020-01 to 2022-03')).toEqual({
      start: '2020-01',
      end: '2022-03',
      current: false,
    });
    expect(readRange('(2014 to 2018)')).toEqual({ start: '2014', end: '2018', current: false });
  });

  it("never guesses: what it can't read, or reads backwards, isn't a range", () => {
    expect(readRange('Summer 2019')).toBeUndefined();
    expect(readRange('2021 to 2019')).toBeUndefined();
    expect(readRange('13/2020 - 01/2021')).toBeUndefined();
    expect(readRange('Product Designer')).toBeUndefined();
    // Only real month names: these are a company, a team and a title.
    expect(readRange('Novartis 2019 – 2021')).toBeUndefined();
    expect(readRange('Marketing 2019')).toBeUndefined();
    expect(readRange('Junior 2020')).toBeUndefined();
    expect(splitRange('Decathlon 2018 - 2020')).toBeUndefined();
  });

  it('finds a range at the end of a line, and what comes before it', () => {
    expect(splitRange('Osaka\t2021 to now')).toEqual({
      before: 'Osaka',
      range: { start: '2021', end: null, current: true },
    });
    expect(splitRange('Senior Product Designer, Parcel\t2021 to now')?.before).toBe(
      'Senior Product Designer, Parcel',
    );
    expect(splitRange('Data Analyst, Bolu Stores')).toBeUndefined();
  });

  it('keeps the bars and dots of what comes before the range, and its gaps become spaces', () => {
    expect(splitRange('Tide Tables | Swift, SwiftUI\t2024')?.before).toBe(
      'Tide Tables | Swift, SwiftUI',
    );
    expect(splitRange('Product Designer · Kumo | 2021 to now')?.before).toBe(
      'Product Designer · Kumo',
    );
    expect(splitRange('Product Designer\tKumo\t2021 to now')?.before).toBe('Product Designer Kumo');
  });
});
