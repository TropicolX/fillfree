import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { careersAt, isIn, putTogether, shareNamed, type Share } from './careers-shares';
import { readEntries, writeEntries } from './kept-files';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'careers-shares-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

describe('a share of the careers sites', () => {
  it('is named by which one it is, of how many', () => {
    expect(shareNamed('2-of-4')).toEqual({ at: 2, of: 4 });
    expect(shareNamed('10-of-12')).toEqual({ at: 10, of: 12 });
    const others = ['5-of-4', '0-of-4', '2/4', '2', '', '2-of-4-', 'x2-of-4', '2-of-', '1-of-100'];
    for (const words of others) expect(shareNamed(words), words).toBeUndefined();
  });

  it('has each site in one of them, and about as many as any other', () => {
    const hosts = Array.from({ length: 400 }, (_, i) => `careers.harbour-${String(i)}.example`);
    const shares = [1, 2, 3, 4].map((at) => hosts.filter((host) => isIn({ at, of: 4 }, host)));
    expect(shares.flat().toSorted()).toEqual(hosts.toSorted());
    for (const { length } of shares) expect(length).toBeGreaterThan(70);
  });

  it('has all the sites on one domain together', () => {
    const on = (domain: string) =>
      Array.from({ length: 40 }, (_, i) => `harbour-${String(i)}.${domain}`);
    const sharesOf = (hosts: string[]) =>
      [1, 2, 3, 4].filter((at) => hosts.some((host) => isIn({ at, of: 4 }, host)));
    expect(sharesOf([...on('kelpline.example'), 'kelpline.example'])).toHaveLength(1);
    expect(sharesOf(on('kelpline.co.uk'))).toHaveLength(1);
    // Those are each a company’s own.
    expect(sharesOf(on('co.uk'))).toHaveLength(4);
  });
});

describe('the shares put together', () => {
  /** What a folder of sites holds, by their hosts. */
  const kept = (share?: Share) => Object.fromEntries(readEntries(careersAt(folder, share)));
  const keep = (sites: Record<string, string>, share?: Share) => {
    writeEntries(careersAt(folder, share), Object.entries(sites));
  };

  it('hold what each has now, and what one that never came had before', () => {
    keep({ 'a.example': 'before', 'b.example': 'before' });
    keep({ 'a.example': 'now', 'c.example': 'now' }, { at: 1, of: 4 });
    keep({ 'd.example': 'now' }, { at: 2, of: 4 });
    expect(putTogether(folder)).toBe('4 careers sites, 2 before the 2 shares');
    expect(kept()).toEqual({
      'a.example': 'now',
      'b.example': 'before',
      'c.example': 'now',
      'd.example': 'now',
    });
    // Taken up once: left there, they'd be put over what later runs read.
    expect(readdirSync(folder)).toEqual(['careers']);
  });

  it('are what there was where none came', () => {
    keep({ 'a.example': 'before' });
    expect(putTogether(folder)).toBe('1 careers sites, 1 before the 0 shares');
    expect(kept()).toEqual({ 'a.example': 'before' });
  });
});
