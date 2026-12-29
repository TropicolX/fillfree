import { describe, expect, it } from 'vitest';
import { placeAround, type Around, type Places } from './place-in-lines';

/** Small towns, which are in no list of the big ones, and a word that's a town's name too. */
const TOWNS: Record<string, string> = {
  Kelpwick: 'SE',
  Fjordvik: 'SE',
  Pay: 'PH',
  Peachquay: 'US',
  Saltmarsh: 'US',
};
const named: Places['named'] = (name) => {
  const country = TOWNS[name];
  return country === undefined ? undefined : { country, size: 1000 };
};
const SWEDISH: Places = { country: 'SE', named };
const place = (around: Partial<Around>, places = SWEDISH) =>
  placeAround({ before: [], after: [], said: [], ...around }, places);
const inLine = (line: string, places?: Places) => place({ after: [line] }, places);

describe('the place that lines around a title say', () => {
  it.each([
    ['Location: Kelpwick', 'Kelpwick'],
    ['Where: Kelpwick', 'Kelpwick'],
    ['Location: US', 'US'],
    ['Job location : Pellworth harbour, quay 4', 'Pellworth harbour, quay 4'],
    ['Standort: Hamburg', 'Hamburg'],
    ['Einsatzorte: Hamburg, Bremen', 'Hamburg, Bremen'],
    ['Lieu de travail : Lyon', 'Lyon'],
    ['Ubicación: Madrid', 'Madrid'],
    ['Miejsce pracy: Gdynia', 'Gdynia'],
  ])('is what a label has beside it: %s', (line, said) => {
    expect(inLine(line)).toBe(said);
  });

  it('is what comes after a label that’s a line of its own, whatever else is said before', () => {
    expect(place({ said: ['Oslo'], after: ['Pay', 'Good', 'LOCATION', 'Pellworth'] })).toBe(
      'Pellworth',
    );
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
    ['Ogden, Utah or Boise, Idaho', 'Ogden, Utah or Boise, Idaho'],
    ['Hamburg und Pellworth', 'Hamburg und Pellworth'],
    ['Hamburg, Old Harbour Quarter', 'Hamburg, Old Harbour Quarter'],
    [`Oslo${', Hamburg'.repeat(8)}`, `Oslo${', Hamburg'.repeat(8)}`],
    ['Utah', 'Utah'],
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
    ['Location: Engineering · Oslo', 'Oslo'],
  ])('is without what else a line says: %s', (line, said) => {
    expect(inLine(line)).toBe(said);
  });

  it.each([
    'Our crew',
    'Hybrid',
    'NO',
    'US',
    'Our crews (OR)',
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
    expect(inLine('Kelpwick', { country: 'NO', named })).toBe('');
    expect(inLine('Kelpwick', { named })).toBe('');
    expect(inLine('Our crew', { named })).toBe('');
  });

  it('is what the links to the page say, before what’s after its title and then before it', () => {
    const [said, after, before] = [['Diver', 'Oslo'], ['Hamburg'], ['London']];
    expect(place({ said, after, before })).toBe('Oslo');
    expect(place({ after, before })).toBe('Hamburg');
    expect(place({ before })).toBe('London');
    expect(place({})).toBe('');
  });
});
