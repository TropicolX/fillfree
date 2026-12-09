import { describe, expect, it } from 'vitest';
import { leftoverFor, leftoverOf, leftoverSaid, leftoverTyped, workedFor } from './leftover';

const theirs = {
  // They're applying to Night Ferries too, where they've worked: its name is theirs to use.
  applying: ['Harbour Ferries', 'Coastal Crossings', 'pier-cafe', 'Night Ferries'],
  worked: ['Night Ferries'],
};

describe('the names left over in an answer, for one application', () => {
  it('are the other companies they’re applying to that it names, never one they’ve worked at', () => {
    const company = {
      name: 'Coastal Crossings',
      names: ['Coastal Crossings', 'coastal-crossings'],
    };
    const words =
      'Night Ferries taught me, Harbour Ferries and Pier Cafe never did. Coastal Crossings…';
    expect(leftoverOf(words, { ...theirs, company })).toEqual(['Harbour Ferries', 'pier-cafe']);
  });

  it('are never the company it’s for, by any name it goes by', () => {
    const company = { names: ['harbour-ferries'] };
    expect(leftoverOf('Harbour Ferries Ltd, mostly.', { ...theirs, company })).toEqual([]);
    expect(leftoverOf('Harbour Ferries Ltd, mostly.', theirs)).toEqual(['Harbour Ferries']);
  });
});

describe('what a card says of names left over', () => {
  it('names each, and says what to do', () => {
    expect(leftoverSaid(['Harbour Ferries'])).toBe(
      'This names Harbour Ferries, another company you’re applying to. Take the name out, or skip and answer on the page.',
    );
    expect(leftoverSaid(['Harbour Ferries', 'Pier Cafe'])).toBe(
      'This names Harbour Ferries and Pier Cafe, other companies you’re applying to. Take the names out, or skip and answer on the page.',
    );
    expect(leftoverSaid(['Harbour Ferries', 'Pier Cafe', 'Coastal Crossings'])).toMatch(
      /^This names Harbour Ferries, Pier Cafe and Coastal Crossings, other companies/,
    );
  });

  it('is nothing where none is left over', () => {
    expect(leftoverSaid([])).toBeUndefined();
  });
});

describe('what an application’s answers are checked against', () => {
  const profile = { experience: [{ company: 'Pier Cafe' }] } as never;
  const company = { name: 'Coastal Crossings', names: ['Coastal Crossings'] };

  it('counts the jobs on the profile in use among theirs always, and every other read', () => {
    expect(workedFor({ profile, theirs })).toEqual(['Pier Cafe', 'Night Ferries']);
    expect(workedFor({ profile })).toEqual(['Pier Cafe']);
    expect(leftoverFor({ profile, theirs, company })).toEqual({
      applying: theirs.applying,
      worked: ['Pier Cafe', 'Night Ferries'],
      company,
    });
  });

  it('is nothing where whose names count aren’t known', () => {
    expect(leftoverFor({ profile, company })).toBeUndefined();
  });
});

describe('the names left over in what a fill types', () => {
  const leftover = { ...theirs };
  const box = { kind: 'longText' } as const;

  it('are read in words typed as theirs, never a choice of the form’s own', () => {
    const typed = { kind: 'text', text: 'Harbour Ferries, mostly.', sure: true } as const;
    expect(leftoverTyped(box, typed, leftover)).toEqual(['Harbour Ferries']);
    // Searched for in a list, or picked from it: the form names it.
    expect(leftoverTyped(box, { ...typed, search: 'Harbour' }, leftover)).toEqual([]);
    const option = { label: 'Harbour Ferries', value: 'hf', chosen: false };
    expect(leftoverTyped(box, { kind: 'option', option, sure: true }, leftover)).toEqual([]);
    expect(leftoverTyped(box, typed, undefined)).toEqual([]);
  });

  it('are never read in a list of the form’s, though its choices show only once it’s opened', () => {
    const typed = { kind: 'text', text: 'Harbour Ferries', sure: false } as const;
    for (const kind of ['combobox', 'select', 'listbox', 'choice'] as const) {
      expect(leftoverTyped({ kind }, typed, leftover)).toEqual([]);
    }
    for (const kind of ['text', 'editable'] as const) {
      expect(leftoverTyped({ kind }, typed, leftover)).toEqual(['Harbour Ferries']);
    }
  });
});
