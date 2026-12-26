import { describe, expect, it } from 'vitest';
import type { Named } from './gazetteer';
import { countriesByTown, whereIn } from './where';

const countries = (words: string) => whereIn(words).countries;

describe('whereIn', () => {
  it.each([
    ['Germany', ['DE']],
    ['Berlin, Germany', ['DE']],
    ['UK - London', ['GB']],
    ['Leeds, England, United Kingdom', ['GB']],
    ['Montreal (Province of Quebec, Canada)', ['CA']],
    ['Remote - US', ['US']],
    ['Remote, U.S.', ['US']],
    ['Leuven (BE)', ['BE']],
    ['Roscoff, FR', ['FR']],
    ['DE-Berlin-Tower', ['DE']],
    ['Romania-Timisoara Office', ['RO']],
    ['Pune, IND', ['IN']],
    ['Deutschland', ['DE']],
    ['Québec', ['CA']],
    ['China - Hong Kong', ['CN', 'HK']],
  ])('reads the country in “%s”', (words, expected) => {
    expect(countries(words)).toEqual(expected);
  });

  it.each([
    ['Austin, Texas', ['US']],
    ['Portland, OR', ['US']],
    ['Boston MA', ['US']],
    ['Vancouver, BC', ['CA']],
    ['Perth, WA', ['AU']],
    ['Sydney, New South Wales', ['AU']],
    ['Washington, D.C.', ['US']],
    ['Texas', ['US']],
    ['Remote in Texas', ['US']],
    ['Hackensack, NJ 07601', ['US']],
    ['Marietta, Georgia', ['US']],
    ['220 Ferry Street, New York, NY 10001', ['US']],
  ])('reads the country from the state in “%s”', (words, expected) => {
    expect(countries(words)).toEqual(expected);
  });

  it.each([
    // A town's name that's a country's, or another country's town or state.
    ['Lebanon, PA', ['US']],
    ['Panama City, Florida', ['US']],
    ['Paris, Texas', ['US']],
    ['Vienna, VA', ['US']],
    ['Victoria, Texas', ['US']],
    ['Ontario, California', ['US']],
    ['Brisbane, CA', ['US']],
    // A state's code or name that's a country's.
    ['San Francisco, CA', ['US']],
    ['Toronto, CA', ['CA']],
    ['Toronto, Ontario, CA', ['CA']],
    ['Wilmington, DE', ['US']],
    ['Berlin, DE', ['DE']],
    ['Bengaluru, IN', ['IN']],
    ['Atlanta, Georgia', ['US']],
    ['Tbilisi, Georgia', ['GE']],
    // India's Tamil Nadu, not Tennessee.
    ['Chennai, TN', ['IN']],
  ])('isn’t misled by a name two places share in “%s”', (words, expected) => {
    expect(countries(words)).toEqual(expected);
  });

  it.each([
    ['München', ['DE']],
    ['NYC Head Office', ['US']],
    ['San Francisco Bay Area', ['US']],
    ['12 Quai du Port, 13002 Marseille', ['FR']],
    ['SF / NYC', ['US']],
    ['London, New York', ['GB', 'US']],
    ['Amsterdam; Paris; London', ['NL', 'FR', 'GB']],
    ['Chicago, IL or Toronto, ON', ['US', 'CA']],
    ['Dublin, Ireland | Lisbon', ['IE', 'PT']],
  ])('knows the towns in “%s”', (words, expected) => {
    expect(countries(words)).toEqual(expected);
  });

  it('takes the country said over what a town’s name would say', () => {
    expect(countries('London, Canada')).toEqual(['CA']);
    expect(countries('London, Ontario')).toEqual(['CA']);
  });

  it.each([
    ['Remote - EMEA', ['emea']],
    ['Remote, Europe', ['europe']],
    ['European Union', ['EU']],
    ['Remote (US, EU)', ['EU']],
    ['LatAm', ['latam']],
    ['APAC - Remote', ['apac']],
    ['Anywhere', ['anywhere']],
    ['Remote - Anywhere in the world', ['anywhere']],
    ['Oslo, or anywhere', ['anywhere']],
    ['Anywhere in the US', []],
    ['Anywhere within Spain', []],
    ['Anywhere in Europe', ['europe']],
    ['Remote (Global)', ['anywhere']],
    ['Cape Town, South Africa', []],
    ['South America', ['latam']],
  ])('reads the part of the world in “%s”', (words, expected) => {
    expect(whereIn(words).regions).toEqual(expected);
  });

  it('keeps the EU out of the countries', () => {
    expect(countries('European Union')).toEqual([]);
    expect(countries('Remote (US, EU)')).toEqual(['US']);
  });

  it.each([
    ['Remote (except Canada)', [], []],
    ['Remote, Europe (no US)', [], ['europe']],
    ['Remote (UK, not EU)', ['GB'], []],
    ['Remote - Europe excluding the UK or Spain', [], ['europe']],
    ['Remote (outside the US); Lisbon', ['PT'], []],
    ['Remote (not the US), Cardiff', ['GB'], []],
    ['Anywhere except Germany', [], ['anywhere']],
    ['Remote - Europe, not the UK, Spain', [], ['europe']],
    ['Remote, excluding Texas, Florida', [], []],
    // What isn't a place ruled out.
    ['Not remote, Oslo', ['NO'], []],
    ['No sponsorship, Remote - US', ['US'], []],
    ['No agencies - Cardiff', ['GB'], []],
    ['Remote, not Spain, Italy, no agencies, Lisbon', ['PT'], []],
    ['Fjordvik, NO', ['NO'], []],
    ['No. 4 London Road, London', ['GB'], []],
  ])('leaves out what’s ruled out in “%s”', (words, countriesLeft, regions) => {
    expect(whereIn(words)).toMatchObject({ countries: countriesLeft, regions });
  });

  it('says a small part of the world country by country', () => {
    expect(countries('Remote - DACH')).toEqual(['DE', 'AT', 'CH']);
    expect(countries('Nordics')).toEqual(['SE', 'NO', 'DK', 'FI']);
    expect(countries('ANZ Remote')).toEqual(['AU', 'NZ']);
    expect(countries('North America')).toEqual(['US', 'CA']);
  });

  it('says whether it can be done from home', () => {
    const remote = ['Remote', 'Remote - Poland', 'Ohio-Remote', 'Anywhere', 'Work from home'];
    expect(remote.filter((words) => !whereIn(words).remote)).toEqual([]);
    const office = ['Oslo', 'Hybrid - Oslo', 'Oslo HQ', 'Oslo (Onsite)'];
    office.push('Onsite - no remote', 'Non-remote', 'Oslo, remote not possible');
    expect(office.filter((words) => whereIn(words).remote)).toEqual([]);
    // From one of its places and not another, or not from one state.
    expect(whereIn('Oslo (no remote); Remote - Sweden').remote).toBe(true);
    expect(whereIn('Remote not available in Ohio').remote).toBe(true);
  });

  it.each(['', 'Remote', 'HQ', 'Multiple Locations', 'Harbour House', 'CA', 'Read AI'])(
    'names no country in “%s”',
    (words) => {
      expect(countries(words)).toEqual([]);
    },
  );
});

describe('countriesByTown', () => {
  const NAMED: Record<string, Named> = {
    Kelpwick: { country: 'DE', size: 60_000 },
    Harbourside: { country: 'DE', size: 900 },
    Fjordvik: { country: 'NO', size: 9000 },
    Level: { country: 'HU', size: 2500 },
  };
  const named = (name: string) => NAMED[name];

  it.each([
    [['Kelpwick'], ['DE']],
    [['Kelpwick - Harbourside'], ['DE']],
    [['Fjordvik (Quay 4)'], ['NO']],
    [['12345 Kelpwick HQ'], ['DE']],
    [['123 45 Kelpwick'], ['DE']],
    [['Kelpwick 12345'], ['DE']],
    [['Remote / Fjordvik'], ['NO']],
    [
      ['Kelpwick', 'Fjordvik', 'Harbourside'],
      ['DE', 'NO'],
    ],
    // One place is in one country: its biggest town's, wherever that comes in it.
    [['Kelpwick, Fjordvik'], ['DE']],
    [['Fjordvik, Kelpwick'], ['DE']],
    [['Harbourside - Fjordvik'], ['NO']],
    // A floor's number, or a street's, isn't a town's.
    [['Level 5, Nowhere'], []],
    [['Kelpwick 12'], []],
    [['Head Office', 'Remote'], []],
    // Nor is a place ruled out where the job is, however many there are.
    [['Remote (except Nowhere, Kelpwick)'], []],
    [['Remote, not Nowhere, Kelpwick or Harbourside; Fjordvik'], ['NO']],
    [['Kelpwick (not remote)'], ['DE']],
    [[], []],
  ])('gives each place its biggest town’s: %j', (places, expected) => {
    expect(countriesByTown(places, named)).toEqual(expected);
  });
});
