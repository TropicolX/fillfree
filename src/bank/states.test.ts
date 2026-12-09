import { describe, expect, it } from 'vitest';
import { countryOfState } from './states';

describe('the country a state on a resume is in', () => {
  it('is the country of a state, province or territory, by its code or its name', () => {
    expect(countryOfState('OR')).toBe('US');
    expect(countryOfState('Oregon')).toBe('US');
    expect(countryOfState('new york')).toBe('US');
    expect(countryOfState('ON')).toBe('CA');
    expect(countryOfState('British Columbia')).toBe('CA');
    expect(countryOfState('NSW')).toBe('AU');
    expect(countryOfState('N.S.W.')).toBe('AU');
  });

  it('goes by the phone where the code is in two countries, and is none without it', () => {
    expect(countryOfState('WA', '+1 555 0100 200')).toBe('US');
    expect(countryOfState('WA', '+61 2 5550 1000')).toBe('AU');
    expect(countryOfState('WA')).toBeUndefined();
    expect(countryOfState('NT', '+1 555 0100 200')).toBe('CA');
    expect(countryOfState('NT', '(+61) 8 5550 1000')).toBe('AU');
  });

  it('is none where the code or the name is a country’s own too, unless the phone says which', () => {
    expect(countryOfState('CA')).toBeUndefined();
    expect(countryOfState('CA', '+1 555 0100 200')).toBe('US');
    expect(countryOfState('DE')).toBeUndefined();
    expect(countryOfState('IN')).toBeUndefined();
    expect(countryOfState('Georgia')).toBeUndefined();
  });

  it('is none where the phone is in another country, or the place is none of these', () => {
    expect(countryOfState('DE', '+49 30 5550 1000')).toBeUndefined();
    expect(countryOfState('OR', '+44 20 5550 1000')).toBeUndefined();
    expect(countryOfState('Oregon', '+44 20 5550 1000')).toBeUndefined();
    expect(countryOfState('Oregon', '+1 555 0100 200')).toBe('US');
    expect(countryOfState('or')).toBeUndefined();
    expect(countryOfState('Bavaria')).toBeUndefined();
    expect(countryOfState('')).toBeUndefined();
  });
});
