import { describe, expect, it } from 'vitest';
import { listAt, readList } from './lookup';

/* Made-up jobs, in the shape Recruitee's public API gives an employer's. */

const HAARLEM = {
  city: 'Haarlem',
  state: 'Noord-Holland',
  country: 'Nederland',
  country_code: 'NL',
};
const OFFER = {
  id: 2417702,
  slug: 'fleet-planner',
  title: 'Fleet Planner',
  status: 'published',
  company_name: 'Northwind Freight',
  careers_url: 'https://northwind-freight.recruitee.com/o/fleet-planner',
  location: 'Haarlem, Noord-Holland, Nederland',
  locations: [HAARLEM],
  description: '<p>Plan the routes.</p>',
  requirements: '<ul><li>Tidal modelling</li></ul>',
  published_at: '2027-03-01 09:00:00 UTC',
  remote: false,
  hybrid: true,
  on_site: false,
  salary: { min: '4200', max: '5600.50', period: 'month', currency: 'EUR' },
};

/** The one job of a list, with these parts of it otherwise. */
const read = (over: object = {}) => {
  const jobs = readList('recruitee', { offers: [{ ...OFFER, ...over }] });
  expect(jobs).toHaveLength(1);
  return jobs?.[0];
};

describe('an employer’s jobs on Recruitee', () => {
  it('are at its own address there', () => {
    expect(listAt('recruitee', 'northwind-freight')).toBe(
      'https://northwind-freight.recruitee.com/api/offers/',
    );
  });

  it('have where each is, when it was posted, how it’s worked, its pay and its posting', () => {
    expect(read()).toEqual({
      job: 'fleet-planner',
      title: 'Fleet Planner',
      place: 'Haarlem, Netherlands',
      countries: ['NL'],
      postedAt: Date.UTC(2027, 2, 1, 9),
      workplace: 'hybrid',
      pay: { currency: 'EUR', min: 4200, max: 5600.5, per: 'month' },
      posting: [
        { markup: '<p>Plan the routes.</p>' },
        { markup: '<ul><li>Tidal modelling</li></ul>', under: ['Requirements'] },
      ],
    });
  });

  it.each([
    [
      'a state where a town is told by it',
      { city: 'Portland', state: 'Oregon', country: 'United States', country_code: 'US' },
      'Portland, Oregon, United States',
    ],
    [
      'a state where there’s no town',
      { city: '', state: 'Bayern', country: 'Deutschland', country_code: 'DE' },
      'Bayern, Germany',
    ],
    ['a town with room after it', { ...HAARLEM, city: 'Delft ' }, 'Delft, Netherlands'],
    ['a country alone', { country: 'Polska', country_code: 'PL' }, 'Poland'],
  ])('say %s', (_, place, said) => {
    expect(read({ locations: [place] })).toMatchObject({
      place: said,
      countries: [place.country_code],
    });
    expect(read({ locations: [place] })).not.toHaveProperty('places');
  });

  it('have every place, and each country once', () => {
    const at = (city: string, country_code: string) => ({ city, country_code });
    const locations = [at('Haarlem', 'NL'), at('Ghent', 'BE'), at('Delft', 'NL')];
    expect(read({ locations })).toMatchObject({
      place: 'Haarlem, Netherlands',
      places: ['Haarlem, Netherlands', 'Ghent, Belgium', 'Delft, Netherlands'],
      countries: ['NL', 'BE'],
    });
  });

  it('leave their countries to their words where a place doesn’t give its own', () => {
    const words = { city: 'Ystad', country: 'Sverige', country_code: null };
    for (const place of [words, { ...words, country_code: 'Sverige' }]) {
      const job = read({ locations: [HAARLEM, place] });
      expect(job?.places).toEqual(['Haarlem, Netherlands', 'Ystad, Sverige']);
      expect(job).not.toHaveProperty('countries');
    }
    expect(read({ locations: [] })).toMatchObject({ place: '' });
    expect(read({ locations: [] })).not.toHaveProperty('countries');
  });

  it.each([
    [{ remote: true, hybrid: true, on_site: true }, 'remote'],
    [{ remote: false, hybrid: true, on_site: true }, 'hybrid'],
    [{ remote: false, hybrid: false, on_site: true }, 'onsite'],
    [{ remote: false, hybrid: false, on_site: false }, undefined],
  ])('are worked the freest way each can be: %o', (ways, workplace) => {
    expect(read(ways)?.workplace).toBe(workplace);
  });

  it('say no pay where there’s none', () => {
    const none = { min: null, max: null, period: null, currency: null };
    expect(read({ salary: none })).not.toHaveProperty('pay');
    expect(read({ salary: { ...none, period: 'year', currency: 'EUR' } })).not.toHaveProperty(
      'pay',
    );
    expect(read({ salary: { ...OFFER.salary, min: null } })?.pay).toEqual({
      currency: 'EUR',
      max: 5600.5,
      per: 'month',
    });
  });

  it('are still listed where a part of one is in a shape that isn’t known', () => {
    const odd = { locations: 'Haarlem', salary: 'Good', published_at: 'soon', remote: 'yes' };
    expect(read({ ...odd, hybrid: null, description: 7, requirements: null })).toEqual({
      job: 'fleet-planner',
      title: 'Fleet Planner',
      place: '',
    });
  });

  it('are none that can be read where the list is another', () => {
    expect(readList('recruitee', { offers: [] })).toEqual([]);
    expect(readList('recruitee', { error: ['Page not found'] })).toBeUndefined();
  });
});
