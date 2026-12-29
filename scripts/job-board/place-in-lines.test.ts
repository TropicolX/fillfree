import { describe, expect, it } from 'vitest';
import { placeAround, type Around, type Places } from './place-in-lines';

/** Small towns, which are in no list of the big ones, and a word that's a town's name too. */
const TOWNS: Record<string, string> = {
  Kelpwick: 'SE',
  Fjordvik: 'SE',
  Pay: 'PH',
  Peachquay: 'US',
  Saltmarsh: 'US',
  Ogden: 'US',
};
const named: Places['named'] = (name) => {
  const country = TOWNS[name];
  return country === undefined ? undefined : { country, size: 1000 };
};
const titles: Places['titles'] = {
  // Some name a job by its town alone.
  titles: new Set(['night diver', 'oslo', 'remote']),
  roles: new Set(['diver']),
};
/** One that several countries have. */
const isTown = (name: string) => name === 'Harbourside' || named(name) !== undefined;
const SWEDISH: Places = { country: 'SE', named, isTown, titles };
const place = (around: Partial<Around>, places = SWEDISH) =>
  placeAround({ before: [], after: [], said: [], ...around }, places);
const inLine = (line: string, places?: Places) => place({ after: [line] }, places);

describe('the place that lines around a title say', () => {
  it.each([
    ['Location: Kelpwick', 'Kelpwick'],
    ['Where: Kelpwick', 'Kelpwick'],
    ['Location: US', 'US'],
    ['Location: Pellworth · Remote', 'Pellworth · Remote'],
    ['Location: Pellworth / Remote possible', 'Pellworth / Remote possible'],
    ['Location: Remote', 'Remote'],
    ['Job location : Pellworth harbour, quay 4', 'Pellworth harbour, quay 4'],
    ['Standort: Hamburg', 'Hamburg'],
    ['Einsatzorte: Hamburg, Bremen', 'Hamburg, Bremen'],
    ['Lieu de travail : Lyon', 'Lyon'],
    ['Ubicación: Madrid', 'Madrid'],
    ['Miejsce pracy: Gdynia', 'Gdynia'],
  ])('is what a label has beside it: %s', (line, said) => {
    expect(inLine(line)).toBe(said);
  });

  it('isn’t a small town whose name a page has for something else, but with its label or state', () => {
    const country = 'US';
    const everywhere = {
      country,
      named: () => ({ country, size: 900 }),
      isTown: () => true,
      titles,
    };
    expect(place({ before: ['English'], after: ['Kelpwick'] }, everywhere)).toBe('Kelpwick');
    expect(place({ after: ['Start', 'Welcome', 'Kelpwick'] }, everywhere)).toBe('Kelpwick');
    expect(inLine('Location: Commerce', everywhere)).toBe('Commerce');
    expect(inLine('Commerce, CA', everywhere)).toBe('Commerce, CA');
  });

  it('is what comes after a label that’s a line of its own, whatever else is said before', () => {
    expect(place({ said: ['Oslo'], after: ['Pay', 'Good', 'LOCATION', 'Pellworth'] })).toBe(
      'Pellworth',
    );
    expect(place({ after: ['Oslo'], before: ['Location: Pellworth'] })).toBe('Pellworth');
    expect(place({ after: ['Oslo'], said: ['Location', 'Pellworth'] })).toBe('Pellworth');
    expect(place({ after: ['Location'], said: ['Pellworth'] })).toBe('');
    expect(place({ after: ['Where: Pellworth'], said: ['Where: Pellmoor'] })).toBe('Pellworth');
    // A menu's link, another label, or how much of the work is there, isn't one.
    for (const menu of ['Locations', 'Standorte', 'Lieux', 'Where']) {
      expect(place({ after: ['Oslo'], before: ['About', menu, 'Contact'] })).toBe('Oslo');
      expect(place({ before: [menu, 'Hamburg'], after: ['Oslo'] })).toBe('Hamburg');
    }
    expect(place({ after: ['Location:', 'Hours: 40 a week', 'Oslo'] })).toBe('Oslo');
    expect(place({ after: ['Location:', 'Hours:', 'Oslo'] })).toBe('Oslo');
    expect(place({ after: ['Location: Hybrid', 'Oslo'] })).toBe('Oslo');
    expect(place({ after: ['Where we sail', 'Oslo'] })).toBe('Oslo');
    // A label with nothing after it, or with more than a place, is none.
    expect(place({ said: ['Oslo'], after: ['Location'] })).toBe('Oslo');
    expect(place({ said: ['Oslo'], after: ['Where:', 'word '.repeat(17)] })).toBe('Oslo');
    expect(place({ said: ['Oslo'], after: ['Location:', '—', 'Pellworth'] })).toBe('Oslo');
    expect(place({ said: ['Oslo'], after: ['Ortschaft: Pellworth'] })).toBe('Oslo');
  });

  it.each([
    ['Hamburg', 'Hamburg'],
    ['Oslo, Norway', 'Oslo, Norway'],
    ['Peachquay, GA 30301', 'Peachquay, GA 30301'],
    ['Peachquay, GA)', 'Peachquay, GA'],
    ['Saltmarsh, OR', 'Saltmarsh, OR'],
    ['Harbourside, MA', 'Harbourside, MA'],
    ['Ogden, Utah or Boise, Idaho', 'Ogden, Utah or Boise, Idaho'],
    ['Hamburg und Pellworth', 'Hamburg und Pellworth'],
    ['Hamburg or remote', 'Hamburg or remote'],
    ['Hamburg oder hybrid', 'Hamburg oder hybrid'],
    ['Oslo and (Pellworth)', 'Oslo and (Pellworth)'],
    ['Hamburg, Old Harbour Quarter', 'Hamburg, Old Harbour Quarter'],
    [`Oslo${', Hamburg'.repeat(8)}`, `Oslo${', Hamburg'.repeat(8)}`],
    ['Utah', 'Utah'],
    ['St. Louis, MO', 'St. Louis, MO'],
    ['SF Bay Area', 'SF Bay Area'],
    ['Aix-en-Provence, France', 'Aix-en-Provence, France'],
    ['Isle of Man', 'Isle of Man'],
    ['Trinidad & Tobago', 'Trinidad & Tobago'],
    ['Pellworth, Oslo', 'Pellworth, Oslo'],
    ['Bosnia & Herzegovina', 'Bosnia & Herzegovina'],
    ['Norway & Pellworth', 'Norway & Pellworth'],
    ['Norway. Pellworth', 'Norway. Pellworth'],
    ['Kelpwick, Oslo', 'Kelpwick, Oslo'],
    ['Hybrid, Oslo', 'Hybrid, Oslo'],
    ['Remote', 'Remote'],
    ['Fully remote', 'Fully remote'],
    ['Remote (Norway)', 'Remote (Norway)'],
    ['Oslo area, on-site', 'Oslo area, on-site'],
  ])('is a line with nothing but places in it: %s', (line, said) => {
    expect(inLine(line)).toBe(said);
  });

  it.each([
    ['Engineering · London', 'London'],
    ['Oslo | Full-time | 80 to 100%', 'Oslo'],
    ['Hamburg |', 'Hamburg'],
    ['Full-time • Remote • Norway', 'Remote / Norway'],
    ['Remote / Full-time', 'Remote'],
    ['Remote · US', 'Remote / US'],
    ['US / Canada', 'US / Canada'],
    ['Night Diver, Oslo', 'Oslo'],
    ['Diver – Oslo, Norway', 'Oslo, Norway'],
    ['Diver (Oslo)', 'Oslo'],
    ['Oslo - Relief Diver', 'Oslo'],
    ['Hybrid (Oslo', 'Hybrid (Oslo)'],
    ['Remote (US-based)', 'Remote (US-based)'],
    ['Remote — Europe', 'Remote — Europe'],
    ['Diver, DACH', 'DACH'],
    ['Diver (m/w/d), Oslo', 'Oslo'],
    ['Deckshand (h/f) - Oslo', 'Oslo'],
    ['Diver (d/f/m), Remote', 'Remote'],
    ['Oslo · Deckshand (m|w|d)', 'Oslo'],
    ['Diver H/F - Oslo', 'Oslo'],
    ['Diver (all genders), Oslo', 'Oslo'],
    ['San Francisco Bay Area, CA', 'San Francisco Bay Area, CA'],
    ['Diver (80-100%), Oslo', 'Oslo'],
    ['Oslo – Relief Diver (80%)', 'Oslo'],
    ['Oslo (Diver)', 'Oslo'],
    ['Diver (Remote)', 'Remote'],
    ['Diver, Remote', 'Remote'],
    ['Remote, Oslo', 'Remote, Oslo'],
    ['Location: Engineering · Oslo', 'Oslo'],
  ])('is without what else a line says: %s', (line, said) => {
    expect(inLine(line)).toBe(said);
  });

  it.each([
    'Our crew',
    'Hybrid',
    'NO',
    'US',
    'US | UK',
    'Our crews (OR)',
    'Reading and writing charts',
    'Pellhaven Norway',
    'Alex Rivera, MA',
    'OR',
    'IN, a team',
    'Pay',
    'You can work in Norway',
    'You sail with the crews there (Oslo and Hamburg)',
    `${'Oslo, '.repeat(14)}Oslo`,
    'Oslo, Pellworth, Pellmoor',
  ])('isn’t in a line that says something else, or hardly any place: %s', (line) => {
    expect(inLine(line)).toBe('');
  });

  it('is a town few know only in the site’s own country', () => {
    expect(inLine('Kelpwick')).toBe('Kelpwick');
    expect(inLine('Kelpwick', { country: 'NO', named, isTown, titles })).toBe('');
    expect(inLine('Kelpwick', { named, isTown, titles })).toBe('');
    expect(inLine('Our crew', { named, isTown, titles })).toBe('');
  });

  it('is what the links to the page say, before what’s after its title and then before it', () => {
    const [said, after, before] = [['Diver', 'Oslo'], ['Hamburg'], ['London']];
    expect(place({ said, after, before })).toBe('Oslo');
    expect(place({ after, before })).toBe('Hamburg');
    expect(place({ before })).toBe('London');
    expect(place({})).toBe('');
  });
});
