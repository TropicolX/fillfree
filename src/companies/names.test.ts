import { describe, expect, it } from 'vitest';
import { companiesIn, leftoverIn, namedIn, sameCompany } from './names';

/** What of their words each company found is, in order. */
const found = (words: string, names: readonly string[]) =>
  namedIn(words, names).map(({ start, end, name }) => [words.slice(start, end), name]);

describe('a company named in their words', () => {
  it('is found however its name is written apart, and without its “Ltd”', () => {
    expect(found('I’d love to join Harbour Ferries.', ['Harbour Ferries Ltd'])).toEqual([
      ['Harbour Ferries', 'Harbour Ferries Ltd'],
    ]);
    expect(found('Harbour-Ferries runs the night crossing.', ['Harbour Ferries'])).toEqual([
      ['Harbour-Ferries', 'Harbour Ferries'],
    ]);
    // A board's own name for it, as its address has it.
    expect(found('At Harbour Ferries, the crews…', ['harbourferries'])).toEqual([
      ['Harbour Ferries', 'harbourferries'],
    ]);
    expect(found('Smith & Co’s crossings', ['Smith and Co'])).toEqual([
      ['Smith & Co', 'Smith and Co'],
    ]);
    expect(found('the Café Nord team', ['Cafe Nord'])).toEqual([['Café Nord', 'Cafe Nord']]);
  });

  it('runs to the legal form their words write after it, and no further', () => {
    expect(found('Harbour Ferries Ltd runs it.', ['Harbour Ferries'])).toEqual([
      ['Harbour Ferries Ltd', 'Harbour Ferries'],
    ]);
    expect(found('Pier Cafe, Inc. and', ['Pier Cafe'])).toEqual([['Pier Cafe, Inc', 'Pier Cafe']]);
    expect(found('Harbour Ferries Pier crossings', ['Harbour Ferries'])).toEqual([
      ['Harbour Ferries', 'Harbour Ferries'],
    ]);
    expect(found('Harbour Ferries as a deckhand', ['Harbour Ferries'])).toEqual([
      ['Harbour Ferries', 'Harbour Ferries'],
    ]);
    expect(found('I left Harbour Ferries. As a deckhand…', ['Harbour Ferries'])).toEqual([
      ['Harbour Ferries', 'Harbour Ferries'],
    ]);
  });

  it('is found where it’s said as theirs, and each time it’s named', () => {
    const words = 'Coastal Crossings’s timetable, and Coastal Crossings again.';
    expect(found(words, ['Coastal Crossings'])).toEqual([
      ['Coastal Crossings', 'Coastal Crossings'],
      ['Coastal Crossings', 'Coastal Crossings'],
    ]);
    expect(namedIn(words, ['Coastal Crossings'])[1]).toEqual({
      start: 35,
      end: 52,
      name: 'Coastal Crossings',
    });
  });

  it('is only whole words that start with a capital, as a company’s name is written', () => {
    expect(found('a square peg in a round hole', ['Square'])).toEqual([]);
    expect(found('I paid with Square.', ['Square'])).toEqual([['Square', 'Square']]);
    expect(found('Harbourside Ferries', ['Harbour'])).toEqual([]);
    expect(found('Pier 9 crossings', ['Pier 9'])).toEqual([['Pier 9', 'Pier 9']]);
  });

  it('is never part of a word joined to another, but for its “’s”', () => {
    expect(found('I met Anne Smith-Jones there.', ['Jones'])).toEqual([]);
    expect(found('the O’Neill Ferries crew', ['Neill Ferries'])).toEqual([]);
    expect(found('Harbour Ferries-Group runs it', ['Harbour Ferries'])).toEqual([]);
    expect(found('Harbour Ferries.com', ['Harbour Ferries'])).toEqual([]);
    // A legal form that runs on into the next word is no part of the name.
    expect(found('Harbour Ferries Co-op', ['Harbour Ferries'])).toEqual([
      ['Harbour Ferries', 'Harbour Ferries'],
    ]);
    expect(found("Harbour Ferries's crew", ['Harbour Ferries'])).toEqual([
      ['Harbour Ferries', 'Harbour Ferries'],
    ]);
    expect(
      leftoverIn('the O’Neill Ferries crew', { applying: ['Neill Ferries'], worked: [] }),
    ).toEqual([]);
  });

  it('is never words that run across a sentence or a line', () => {
    expect(found('We met on the Pier. Cafe owners came too.', ['Pier Cafe'])).toEqual([]);
    expect(found('the Pier\nCafe staff', ['Pier Cafe'])).toEqual([]);
    expect(found('Pier, Cafe', ['Pier Cafe'])).toEqual([]);
    expect(found('Ferries - Crossings', ['Ferries Crossings'])).toEqual([
      ['Ferries - Crossings', 'Ferries Crossings'],
    ]);
    expect(found('O’Neill Ferries', ['ONeill Ferries'])).toEqual([
      ['O’Neill Ferries', 'ONeill Ferries'],
    ]);
    expect(found('Harbour Ferries\nLtd', ['Harbour Ferries'])).toEqual([
      ['Harbour Ferries', 'Harbour Ferries'],
    ]);
  });

  it('is the longer of two names found at one place, and the first given of two the same', () => {
    expect(found('Night Ferries Group', ['Night Ferries', 'Night Ferries Group'])).toEqual([
      ['Night Ferries Group', 'Night Ferries Group'],
    ]);
    // A name inside the one found isn't found again.
    expect(found('Night Ferries Group', ['Night Ferries Group', 'Ferries Group'])).toEqual([
      ['Night Ferries Group', 'Night Ferries Group'],
    ]);
    expect(found('Night Ferries', ['Night Ferries Ltd', 'night-ferries'])).toEqual([
      ['Night Ferries', 'Night Ferries Ltd'],
    ]);
  });

  it('is never a name too short to tell from other words', () => {
    expect(found('A crossing', ['A'])).toEqual([]);
    expect(companiesIn(['A', 'Harbour Ferries', 'harbour-ferries Ltd'])).toEqual([
      'Harbour Ferries',
    ]);
    expect(sameCompany('Harbour Ferries Ltd', 'harbour-ferries')).toBe(true);
    expect(sameCompany('Harbour Ferries', 'Night Ferries')).toBe(false);
  });
});

describe('the names left over of other companies they’re applying to', () => {
  const applying = ['Harbour Ferries', 'Coastal Crossings', 'Pier Cafe'];

  it('are those their words name, each once, in the order named', () => {
    const words =
      'I want to join Coastal Crossings because Coastal Crossings and Harbour Ferries both…';
    expect(leftoverIn(words, { company: ['Night Ferries'], applying, worked: [] })).toEqual([
      'Coastal Crossings',
      'Harbour Ferries',
    ]);
  });

  it('are never the company the words are for, nor one they’ve worked at', () => {
    const words = 'At Pier Cafe I ran the till, and Harbour Ferries is where I want to be.';
    expect(
      leftoverIn(words, { company: ['Harbour Ferries'], applying, worked: ['Pier Cafe'] }),
    ).toEqual([]);
    // A company they're applying to whose name is in the one the words are for isn't named.
    expect(
      leftoverIn('Harbour Ferries Group runs it.', {
        company: ['Harbour Ferries Group'],
        applying: ['Harbour Ferries'],
        worked: [],
      }),
    ).toEqual([]);
  });

  it('are a company whose name has the one the words are for in it', () => {
    expect(
      leftoverIn('Harbour Ferries Group runs it.', {
        company: ['Harbour Ferries'],
        applying: ['Harbour Ferries Group'],
        worked: [],
      }),
    ).toEqual(['Harbour Ferries Group']);
  });

  it('are any they’re applying to that their words name, where the company isn’t known', () => {
    expect(leftoverIn('Coastal Crossings is…', { applying, worked: [] })).toEqual([
      'Coastal Crossings',
    ]);
  });
});
