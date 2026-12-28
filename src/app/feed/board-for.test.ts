import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { countriesFor } from './board-for';

const livingIn = (country: string) =>
  Profile.parse({
    id: 'p',
    createdAt: 0,
    updatedAt: 0,
    name: 'Mine',
    contact: { location: { country } },
  });

describe('the countries the job board starts from', () => {
  it('are where they can work, and else where they live', () => {
    const here = livingIn('Sweden');
    expect(countriesFor(here, ['DE', 'EU'])).toEqual(['DE', 'EU']);
    expect(countriesFor(here, null)).toEqual(['SE']);
    // They named none they can work in already: where they live is still the likeliest.
    expect(countriesFor(here, [])).toEqual(['SE']);
  });

  it('are none where nothing says', () => {
    expect(countriesFor(livingIn(''), null)).toEqual([]);
    expect(countriesFor(undefined, null)).toEqual([]);
    expect(countriesFor(undefined, ['NO'])).toEqual(['NO']);
  });
});
