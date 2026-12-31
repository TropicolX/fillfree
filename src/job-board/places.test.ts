import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES, REGIONS } from '../bank/standing';
import { everywhereBut, firstToCome, isLeftOut, leftOutOf, placesFor } from './places';

describe('the places whose files come with the countries chosen', () => {
  it.each([
    ['Sweden', ['SE'], ['SE', 'EU', 'europe', 'emea', 'anywhere']],
    ['Norway', ['NO'], ['NO', 'EU', 'europe', 'emea', 'anywhere']],
    ['the United Kingdom', ['GB'], ['GB', 'europe', 'emea', 'anywhere']],
    ['Australia and New Zealand', ['AU', 'NZ'], ['AU', 'NZ', 'apac', 'anywhere']],
    ['Kenya', ['KE'], ['KE', 'emea', 'africa', 'anywhere']],
    ['the Emirates', ['AE'], ['AE', 'emea', 'anywhere']],
    ['Brazil', ['BR'], ['BR', 'latam', 'anywhere']],
    ['the United States', ['US'], ['US', 'anywhere']],
    ['nowhere said', ['unsaid'], ['unsaid']],
    ['nowhere', [], []],
    ['everywhere, whose one file has them all', ['everywhere'], ['everywhere']],
    ['everywhere but two', everywhereBut(['DE', 'unsaid']), ['everywhere']],
  ])('are theirs and the wider ones that take them in: %s', (_, chosen, places) => {
    expect(placesFor(chosen)).toEqual(places);
  });

  it('take in every country of the EU and EEA, each by a code it has', () => {
    const members = REGIONS['EU']?.members ?? [];
    expect(members).toHaveLength(30);
    const inEU = COUNTRY_CODES.filter((code) => placesFor([code]).includes('EU'));
    expect(inEU).toEqual(members.toSorted());
    for (const code of members) expect(placesFor([code])).toContain('europe');
    const without = COUNTRY_CODES.filter((code) => placesFor([code]).length === 2);
    // None of the world's bigger places is left with only the jobs open to anyone but these two.
    expect(without).toContain('US');
    expect(without).toContain('CA');
    for (const code of ['DE', 'IN', 'JP', 'NG', 'MX', 'ZA', 'IL', 'UA', 'TR', 'SG']) {
      expect(without).not.toContain(code);
    }
  });
});

describe('the countries whose jobs come first', () => {
  it.each([
    ['where they can work, of every country', ['everywhere'], ['SE', 'US'], ['SE', 'US']],
    ['less any left out', everywhereBut(['SE', 'unsaid']), ['SE', 'US'], ['US']],
    ['the ones chosen', ['DE', 'unsaid', 'FR'], ['SE'], ['DE', 'FR']],
    ['none', ['everywhere'], [], []],
  ])('are %s', (_, chosen, theirs, first) => {
    expect(firstToCome(chosen, theirs)).toEqual(first);
  });

  it('are the EU’s one by one, less any left out', () => {
    const first = firstToCome(everywhereBut(['SE']), ['EU', 'GB']);
    expect(first).toHaveLength(30);
    expect(first).toEqual(expect.arrayContaining(['DE', 'NO', 'GB']));
    expect(first).not.toContain('SE');
  });
});

describe('the places left out of everywhere', () => {
  it('are kept after it, and read back', () => {
    expect(everywhereBut(['DE', 'unsaid'])).toEqual(['everywhere', 'but:DE', 'but:unsaid']);
    expect(leftOutOf(everywhereBut(['DE', 'unsaid']))).toEqual(['DE', 'unsaid']);
    expect(leftOutOf(['everywhere'])).toEqual([]);
    expect(leftOutOf(['SE', 'unsaid'])).toEqual([]);
  });

  it.each([
    ['one in a country left out', { countries: ['DE'] }, true],
    ['one in two left out', { countries: ['DE', 'FR'] }, true],
    ['one in another too', { countries: ['DE', 'SE'] }, false],
    ['one in another', { countries: ['SE'] }, false],
    ['one open to a wider place too', { countries: ['DE'], regions: ['europe' as const] }, false],
    ['one open to a wider place', { regions: ['EU' as const] }, false],
    ['one that says nowhere', {}, false],
  ])('leave out a job only there: %s', (_, where, out) => {
    const job = { countries: [], regions: [], remote: false, ...where };
    expect(isLeftOut(job, new Set(['DE', 'FR']))).toBe(out);
    expect(isLeftOut(job, new Set())).toBe(false);
  });

  it('leave out the ones that say nowhere where that’s unticked', () => {
    const nowhere = { countries: [], regions: [], remote: true };
    expect(isLeftOut(nowhere, new Set(['unsaid']))).toBe(true);
    expect(isLeftOut({ ...nowhere, regions: ['anywhere'] }, new Set(['unsaid']))).toBe(false);
  });
});
