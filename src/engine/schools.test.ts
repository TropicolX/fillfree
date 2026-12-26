import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../page/snapshot/fields';
import {
  fitSchool,
  mayBeListed,
  nearSchools,
  nearSearches,
  otherAmong,
  schoolAmong,
  schoolSearches,
} from './schools';

/** The school a list has for one, in the list's words. */
function found(school: string, choices: readonly string[]) {
  const at = schoolAmong(choices, school);
  return at === undefined ? undefined : choices[at];
}

describe('a school found among a list’s choices', () => {
  it.each([
    // As the resume writes it, and as a list may.
    ['Saltmarsh University', 'Saltmarsh University'],
    ['saltmarsh university', 'Saltmarsh University'],
    ['The University of Saltmarsh', 'University of Saltmarsh'],
    ['University of Saltmarsh, Sweden', 'University of Saltmarsh'],
    ['University of Saltmarsh', 'University of Saltmarsh, Sweden'],
    ['University of Saltmarsh (Sweden)', 'University of Saltmarsh'],
    ['Univ. of Saltmarsh', 'University of Saltmarsh'],
    ['Universität Saltmarsh', 'University of Saltmarsh'],
    ['Northbay Institute of Technology', 'Northbay Institute of Technology (NIT)'],
    ['Northbay Institute of Technology (NIT)', 'Northbay Institute of Technology'],
    ['University of Saltmarsh, Fjordside', 'University of Saltmarsh - Fjordside'],
    ['Saltmarsh Women’s College', 'Saltmarsh Womens College'],
    ['Technical Academy of Munich', 'Technische Academy München'],
    ['Kestrel Bay College (University of Kestrel Bay)', 'University of Kestrel Bay'],
    ['University of Kestrel Bay', 'Kestrel Bay College (University of Kestrel Bay)'],
  ])('takes %s for %s', (school, listed) => {
    expect(found(school, ['Fjordside University', listed, 'Other'])).toBe(listed);
  });

  it.each([
    ['Saltmarsh University', 'University of Saltmarsh'],
    ['Saltmarsh University', 'Saltmarsh College'],
    ['Saltmarsh University', 'University of Saltmarsh, Fjordside'],
    ['Saltmarsh University', 'Saltmarsh State University'],
    ['Kestrel College (Northbay)', 'Kestrel College (Fjordside)'],
    ['Kestrel College (Northbay)', 'Kestrel College'],
    ['NIT', 'Northbay Institute of Technology (NIT)'],
  ])('doesn’t take %s for %s', (school, listed) => {
    expect(found(school, [listed, 'Other'])).toBeUndefined();
  });

  it('takes neither of two that say the same, unless one is word for word theirs', () => {
    const both = ['Saltmarsh University', 'The Saltmarsh University'];
    expect(found('Saltmarsh University, Sweden', both)).toBeUndefined();
    expect(found('Saltmarsh University', both)).toBe('Saltmarsh University');
  });
});

describe('what a list is searched for', () => {
  it('starts with the name as they write it, then what a list may write in its place', () => {
    expect(schoolSearches('The University of Saltmarsh, Sweden')).toEqual([
      'The University of Saltmarsh, Sweden',
      'University of Saltmarsh',
      'saltmarsh',
    ]);
    expect(schoolSearches('Kestrel Bay College (University of Fjordside)')).toEqual([
      'Kestrel Bay College (University of Fjordside)',
      'Kestrel Bay College',
      'University of Fjordside',
      'kestrel',
      'bay',
    ]);
  });

  it('leaves no gap where letters in brackets were', () => {
    expect(schoolSearches('Northbay Institute of Technology (NIT), Fjordside')).toEqual([
      'Northbay Institute of Technology (NIT), Fjordside',
      'Northbay Institute of Technology, Fjordside',
      'fjordside',
      'northbay',
    ]);
  });

  it('has a city’s own name, as its schools write it', () => {
    expect(schoolSearches('Harbour Academy of Munich')).toContain('München');
  });

  it('never searches for the words every school has, but where it has no others', () => {
    expect(schoolSearches('Northbay Institute of Technology')).toEqual([
      'Northbay Institute of Technology',
      'northbay',
    ]);
    expect(schoolSearches('Academy of Applied Arts')).toEqual([
      'Academy of Applied Arts',
      'academy',
      'applied',
    ]);
  });
});

describe('whether a list may have the school after all', () => {
  it.each([
    ['Saltmarsh University', 'University of Saltmarsh'],
    ['Saltmarsh University', 'University of Saltmarsh, Fjordside'],
    ['Saltmarsh University', 'Saltmarsh State University'],
    ['Kestrel College (Northbay)', 'Kestrel College'],
    ['University of Saltmarsh', 'Saltmarsh'],
  ])('it may have %s, as it shows %s', (school, shown) => {
    expect(mayBeListed(['Fjordside University', shown], school)).toBe(true);
  });

  it.each([
    ['Saltmarsh University', 'Saltmarsh College'],
    ['Saltmarsh University', 'Fjordside University'],
    ['Northbay Institute of Technology', 'Fjordside Institute of Technology'],
    ['Saltmarsh University', 'Other'],
    // What a list opens on, before anything is chosen.
    ['Saltmarsh University', ''],
    ['Saltmarsh University', '--'],
    ['Saltmarsh University', 'Select your school'],
  ])('it doesn’t have %s, going by %s', (school, shown) => {
    expect(mayBeListed([shown], school)).toBe(false);
  });

  it('can’t be told of a name in letters, which a list may have in full', () => {
    expect(mayBeListed([], 'NIT')).toBe(true);
    expect(mayBeListed([], 'NIT Fjordside')).toBe(true);
    expect(mayBeListed([], 'UNIVERSITY OF SALTMARSH')).toBe(false);
    expect(mayBeListed([], 'Northbay Institute of Technology (NIT)')).toBe(false);
  });
});

describe('the schools a list has that could be theirs', () => {
  it('are searched for by the word that tells theirs best, and by its city’s own name', () => {
    expect(nearSearches('The University of Saltmarsh, Sweden')).toEqual(['saltmarsh']);
    expect(nearSearches('Harbour Academy of Munich')).toEqual(['harbour', 'München']);
    expect(nearSearches('NIT')).toEqual(['nit']);
  });

  it('are those with its telling words, each once, the ones that begin with its name first', () => {
    expect(
      nearSchools(
        [
          'New Saltmarsh University',
          'Saltmarsh College',
          'University of Saltmarsh, Northbay',
          'University of Saltmarsh, Northbay',
          'University of Saltmarsh - Fjordside',
          'Other',
        ],
        'University of Saltmarsh',
      ),
    ).toEqual([
      'University of Saltmarsh, Northbay',
      'University of Saltmarsh - Fjordside',
      'New Saltmarsh University',
    ]);
  });

  it('have the letters theirs is written in, where the list gives them', () => {
    const listed = ['Northbay Institute of Technology (NIT)', 'Nitra College'];
    expect(nearSchools(listed, 'N.I.T.')).toEqual([]);
    expect(nearSchools(listed, 'NIT')).toEqual(['Northbay Institute of Technology (NIT)']);
  });
});

describe('a list’s choice for a school it doesn’t have', () => {
  it.each([
    'Other',
    'other',
    'Others',
    'Other school',
    'School not listed',
    'My university is not on this list',
  ])('is %s', (choice) => {
    expect(otherAmong(['Saltmarsh University', choice])).toBe(1);
  });

  it('is the plain “Other” where a list has more than one', () => {
    expect(otherAmong(['School not listed', 'Other'])).toBe(1);
  });

  it('is never a school with the word in its name', () => {
    expect(
      otherAmong(['Brothers College', 'Another University', 'Otherton College']),
    ).toBeUndefined();
  });
});

describe('a school’s name in a field', () => {
  const option = (label: string): FieldOption => ({ label, value: label, chosen: false });
  const field = (kind: Field['kind'], choices: readonly string[] = [], locked = false): Field => ({
    id: 'school',
    kind,
    label: 'School',
    group: '',
    hint: '',
    value: '',
    required: true,
    options: choices.map(option),
    locked,
    limits: {},
  });

  it('is typed as it is where there’s no list', () => {
    expect(fitSchool(field('text'), 'Saltmarsh University')).toEqual({
      kind: 'text',
      text: 'Saltmarsh University',
      sure: true,
    });
  });

  it('is searched for in a custom list that doesn’t show it, never taken as missing', () => {
    expect(
      fitSchool(field('combobox', ['Fjordside University', 'Other']), 'Saltmarsh University'),
    ).toEqual({ kind: 'text', text: 'Saltmarsh University', sure: true, school: true });
  });

  it('is chosen where the list shows it', () => {
    for (const kind of ['combobox', 'select'] as const) {
      expect(
        fitSchool(
          field(kind, ['Select...', 'University of Saltmarsh', 'Other']),
          'The University of Saltmarsh',
        ),
      ).toEqual({ kind: 'option', option: option('University of Saltmarsh'), sure: true });
    }
  });

  it('is “Other” where a whole list doesn’t have it, for them to check', () => {
    expect(
      fitSchool(field('select', ['', 'Fjordside University', 'Other']), 'Saltmarsh University'),
    ).toEqual({
      kind: 'option',
      option: option('Other'),
      sure: false,
      other: true,
    });
  });

  it('is theirs to choose where the list has one it could be, or no “Other”', () => {
    expect(
      fitSchool(field('select', ['Saltmarsh State University', 'Other']), 'Saltmarsh University'),
    ).toBeUndefined();
    expect(
      fitSchool(field('select', ['Fjordside University']), 'Saltmarsh University'),
    ).toBeUndefined();
  });

  it('stays as it is in a field that’s locked', () => {
    expect(fitSchool(field('combobox', [], true), 'Saltmarsh University')).toBeUndefined();
  });
});
