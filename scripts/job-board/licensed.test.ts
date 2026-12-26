import { describe, expect, it } from 'vitest';
import { licensedAmong } from './licensed';

describe('an employer on a register of licensed sponsors', () => {
  it('is found by the name it goes by, whatever kind of company its entry says it is', () => {
    const find = licensedAmong(['NORTHWIND FREIGHT LIMITED', 'Kelpline B.V.', 'Tidewater N.V.']);
    expect(find('Northwind Freight')).toBe('NORTHWIND FREIGHT LIMITED');
    expect(find('Northwind Freight, Inc.')).toBe('NORTHWIND FREIGHT LIMITED');
    expect(find('Kelpline')).toBe('Kelpline B.V.');
    expect(find('Tidewater')).toBe('Tidewater N.V.');
    expect(find('Northwind')).toBeUndefined();
    expect(find('Freight')).toBeUndefined();
  });

  it('is found where its entry says too where it is, or that it’s a group', () => {
    const find = licensedAmong([
      'Harbour Ferries (U.K.) Holdings Ltd',
      'Brightwater Nederland B.V.',
      'Pike and Harrow United Kingdom Limited',
      'Global Kelp Europe Ltd',
    ]);
    expect(find('Harbour Ferries')).toBe('Harbour Ferries (U.K.) Holdings Ltd');
    expect(find('Harbour Ferries Group')).toBe('Harbour Ferries (U.K.) Holdings Ltd');
    expect(find('Brightwater')).toBe('Brightwater Nederland B.V.');
    expect(find('Pike & Harrow')).toBe('Pike and Harrow United Kingdom Limited');
    // Only at the end of a name: before it, they're part of it.
    expect(find('Kelp')).toBeUndefined();
  });

  it('is found by what its entry adds of its trade only where no other has the same name', () => {
    const find = licensedAmong([
      'Wayfarer Technologies UK Ltd',
      'Lantern Labs Limited',
      'Lantern Payments Ltd',
      'Ystad & London Limited',
    ]);
    expect(find('Wayfarer')).toBe('Wayfarer Technologies UK Ltd');
    expect(find('Lantern')).toBeUndefined();
    expect(find('Lantern Labs')).toBe('Lantern Labs Limited');
    // Two names, not one of Ystad's in London.
    expect(find('Ystad')).toBeUndefined();
  });

  it('is found by its trade where the same company is there twice, or by two names', () => {
    for (const [entries, plain] of [
      [['Wayfarer Technologies Limited', 'WAYFARER TECHNOLOGIES LTD'], 1],
      [['Wayfarer Technologies UK Ltd', 'Wayfarer Technologies Ltd'], 1],
      [['Wayfarer Software Ltd t/a Wayfarer Technologies'], 0],
      [['Coastal Ltd t/a Wayfarer Labs', 'Coastal UK Ltd t/a Wayfarer Labs'], 0],
    ] as const) {
      expect(licensedAmong(entries)('Wayfarer'), entries.join()).toBe(entries[plain]);
    }
    // One of two companies, though the other is there twice.
    const find = licensedAmong([
      'Wayfarer Technologies Ltd',
      'Wayfarer Labs Ltd',
      'WAYFARER LABS LIMITED',
    ]);
    expect(find('Wayfarer')).toBeUndefined();
  });

  it('is found by the name an entry says it trades as, and by the one before it', () => {
    const find = licensedAmong([
      'Coastal Crossings Ltd t/a Tidewater',
      'Kelp Holdings Limited trading as Kelpline',
      'Saltmarsh Ltd T/A The Lantern',
      'Harbour Boats Ltd T.A. Pike and Harrow',
      'Ystad Trading Asia Ltd',
      'Craft/A Wayfarer Ltd',
    ]);
    expect(find('Tidewater')).toBe('Coastal Crossings Ltd t/a Tidewater');
    expect(find('Coastal Crossings')).toBe('Coastal Crossings Ltd t/a Tidewater');
    expect(find('Kelpline')).toBe('Kelp Holdings Limited trading as Kelpline');
    expect(find('The Lantern')).toBe('Saltmarsh Ltd T/A The Lantern');
    expect(find('Lantern')).toBeUndefined();
    expect(find('Pike and Harrow')).toBe('Harbour Boats Ltd T.A. Pike and Harrow');
    // Only where that's what it says, not letters like it in a name.
    expect(find('Ystad Trading Asia')).toBe('Ystad Trading Asia Ltd');
    expect(find('Wayfarer')).toBeUndefined();
  });

  it('is named by the closest entry, and the plainest of several as close', () => {
    const find = licensedAmong([
      'Northwind International Trading Holdings Ltd',
      'Northwind Holdings UK Ltd',
      'Northwind UK Ltd',
      'Kelpline EU',
      'Kelpline Incorporated',
    ]);
    expect(find('Northwind')).toBe('Northwind UK Ltd');
    expect(find('Kelpline')).toBe('Kelpline Incorporated');
  });

  it('keeps a name that’s nothing but such words', () => {
    const find = licensedAmong(['Global Group Holdings Ltd', 'N.V. Limited']);
    expect(find('Global')).toBe('Global Group Holdings Ltd');
    expect(find('N.V.')).toBe('N.V. Limited');
  });

  it('is never found by a name with nothing to go by', () => {
    const find = licensedAmong(['Limited', 'UK Ltd', '???']);
    expect(find('!!!')).toBeUndefined();
    expect(find('')).toBeUndefined();
    expect(find('Group')).toBeUndefined();
  });
});
