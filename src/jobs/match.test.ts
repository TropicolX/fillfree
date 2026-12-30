import { describe, expect, it } from 'vitest';
import { companyKey, matchOf, nameOfPlace, placesFit, titleKey } from './match';

/* The same job told from two sources' words, on made-up companies and titles. */

describe('a job’s key for the same job elsewhere', () => {
  it('names a company without its legal form, accents or punctuation', () => {
    expect(companyKey('Northwind Freight, Inc.')).toBe('northwind freight');
    expect(companyKey('Fjällbacka Logistik AB')).toBe('fjallbacka logistik');
    expect(companyKey('Pike & Harrow Ltd')).toBe('pike and harrow');
    // A name that is only a legal form keeps it.
    expect(companyKey('AS')).toBe('as');
  });

  it('names a title without the brackets that never tell two jobs apart, with its short words long', () => {
    expect(titleKey('Sr. Fleet Planner (Remote)')).toBe('senior fleet planner');
    expect(titleKey('Fleet Planner [m/f/d]')).toBe('fleet planner');
    expect(titleKey('Fleet Planner (m/w/d) (Hybrid)')).toBe('fleet planner');
    expect(titleKey('Planificateur de flotte (H/F)')).toBe('planificateur de flotte');
    expect(titleKey('Deck Hand (On-site)')).toBe('deck hand');
    expect(titleKey('Jr Deck Hand')).toBe('junior deck hand');
    // Anything else tells two jobs apart: the team, the hours, the kind of contract.
    expect(titleKey('Engineer, Payments')).not.toBe(titleKey('Engineer, Growth'));
    expect(titleKey('Engineer (Backend)')).not.toBe(titleKey('Engineer (Frontend)'));
    expect(titleKey('Deck Hand (Part-time)')).not.toBe(titleKey('Deck Hand'));
    expect(titleKey('Deck Hand [Contract]')).toBe('deck hand contract');
  });

  it('is nothing for a job with no company or no title, which never merges', () => {
    expect(matchOf({ company: 'Northwind Freight', title: 'Fleet Planner' })).toBe(
      'northwind freight|fleet planner',
    );
    expect(matchOf({ company: '', title: 'Fleet Planner' })).toBe('');
    expect(matchOf({ company: 'Northwind', title: '(Remote)' })).toBe('');
    expect(matchOf({ company: 'Northwind', title: '(Backend)' })).toBe('northwind|backend');
  });
});

describe('whether two places can be one', () => {
  it('can where either says nothing, they start the same, or one says more of the other', () => {
    expect(placesFit('', 'Oslo, Norway')).toBe(true);
    expect(placesFit('Oslo, Norway', 'Oslo')).toBe(true);
    expect(placesFit('Remote', 'Remote (EU)')).toBe(true);
    expect(placesFit('Bergen; Oslo', 'Bergen')).toBe(true);
  });

  it('can’t for two cities, or for one city and working remotely', () => {
    expect(placesFit('Oslo, Norway', 'Bergen, Norway')).toBe(false);
    expect(placesFit('Ystad', 'Remote')).toBe(false);
  });
});

describe('what a place is called', () => {
  it.each([
    ['Oslo, Norway', 'oslo'],
    ['Port Inkwell; Oslo', 'port inkwell'],
    ['Remote (Norway)', 'no'],
    ['Remote, Norway', 'no'],
    ['Norway - Remote', 'no'],
    ['Remote (NO)', 'no'],
    ['Remote - US', 'us'],
    ['United States', 'us'],
    ['Remote', ''],
    ['', ''],
  ])('is its first name in %j', (place, name) => {
    expect(nameOfPlace(place)).toBe(name);
  });
});
