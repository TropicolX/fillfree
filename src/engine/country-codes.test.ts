import { describe, expect, it } from 'vitest';
import { ALPHA_3, countryOfLetters } from './country-codes';

describe('a country by its letters', () => {
  it('knows every country’s three letters, each for one country the browser can name', () => {
    const codes = Object.entries(ALPHA_3);
    const names = new Intl.DisplayNames('en', { type: 'region' });

    expect(codes).toHaveLength(249);
    expect(new Set(codes.map(([, two]) => two)).size).toBe(249);
    expect(codes.filter(([, two]) => names.of(two) === two)).toEqual([]);
  });

  it('pairs the letters with the right country', () => {
    const named = (letters: string) =>
      new Intl.DisplayNames('en', { type: 'region' }).of(countryOfLetters(letters) ?? 'ZZ');

    expect(
      ['USA', 'GBR', 'PRT', 'SWE', 'CHE', 'DEU', 'NGA', 'AUS', 'AUT', 'ZAF', 'KOR', 'PRK'].map(
        named,
      ),
    ).toEqual([
      'United States',
      'United Kingdom',
      'Portugal',
      'Sweden',
      'Switzerland',
      'Germany',
      'Nigeria',
      'Australia',
      'Austria',
      'South Africa',
      'South Korea',
      'North Korea',
    ]);
  });

  it('reads two letters as they are, in either case, and nothing else', () => {
    expect(countryOfLetters('se')).toBe('SE');
    expect(countryOfLetters('swe')).toBe('SE');
    expect(countryOfLetters('ZZ')).toBeUndefined();
    expect(countryOfLetters('Sweden')).toBeUndefined();
    expect(countryOfLetters('')).toBeUndefined();
  });
});
