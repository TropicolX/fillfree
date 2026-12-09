import { describe, expect, it } from 'vitest';
import { elsewhereNote, startRows } from './work-rights';

describe('the rows "where can you already work?" starts with', () => {
  it('suggests the country on the resume, with nothing chosen', () => {
    expect(startRows([], ['GH'])).toEqual([{ country: 'GH', choice: null }]);
    expect(startRows([], [])).toEqual([]);
  });

  it('keeps what the person said before, and leaves the resume out', () => {
    expect(
      startRows(
        [
          { topic: 'work', country: 'KE', choice: 'yes' },
          { topic: 'moving', choice: 'no' },
          { topic: 'work', country: 'CA', choice: 'later' },
        ],
        ['GH'],
      ),
    ).toEqual([
      { country: 'KE', choice: 'yes' },
      { country: 'CA', choice: 'later' },
    ]);
  });

  it('leaves out a country they said needs sponsorship, which is no longer one they can work in', () => {
    expect(startRows([{ topic: 'work', country: 'CA', choice: 'sponsor' }], ['GH'])).toEqual([
      { country: 'GH', choice: null },
    ]);
  });
});

describe('what "and everywhere else?" covers', () => {
  it('names the countries it leaves out, with "the" where a sentence needs it', () => {
    expect(elsewhereNote(['KE'])).toBe('Every country but Kenya.');
    expect(elsewhereNote(['KE', 'GB'])).toBe('Every country but Kenya and the United Kingdom.');
  });

  it('sets the EU and EEA apart by a comma, since its name has an "and" of its own', () => {
    expect(elsewhereNote(['EU'])).toBe('Every country but the EU and EEA.');
    expect(elsewhereNote(['GB', 'EU'])).toBe(
      'Every country but the EU and EEA, and the United Kingdom.',
    );
  });

  it('is every country when none was listed', () => {
    expect(elsewhereNote([])).toBe('That’s every country, since you didn’t list one.');
  });
});
