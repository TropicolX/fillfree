import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES, REGIONS } from '../bank/standing';
import { placesFor } from './places';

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
