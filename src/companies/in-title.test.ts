import { describe, expect, it } from 'vitest';
import { companyInTitle } from './in-title';

describe('the company a page’s title names, on its board', () => {
  it('is found at either end, and between what else the title says, as written', () => {
    for (const title of [
      'Practice Studio - Harbour Pilot',
      'Harbour Pilot @ Practice Studio',
      'Job Application for Harbour Pilot at Practice Studio',
      'Harbour Pilot | Practice Studio | Rotterdam',
      'Practice Studio: Harbour Pilot, Rotterdam',
    ]) {
      expect(companyInTitle(title, 'practice-studio'), title).toBe('Practice Studio');
    }
  });

  it('is found under a board’s name with an ending, or with its own hyphen or “Inc.”', () => {
    expect(companyInTitle('Deck Officer at Northwind', 'northwindcareers')).toBe('Northwind');
    expect(companyInTitle('Smith-Jones - Deck Officer', 'smithjones')).toBe('Smith-Jones');
    expect(companyInTitle('Deck Officer at NORTHWIND', 'northwind')).toBe('NORTHWIND');
    expect(companyInTitle('Deck Officer at Pier Cafe, Inc.', 'piercafe')).toBe('Pier Cafe, Inc.');
  });

  it('leaves out a part beside it that no board’s name could hold', () => {
    for (const title of [
      'Harbour Pilot - Αθήνα - Practice Studio',
      'Practice Studio - Афины - Harbour Pilot',
      'Practice Studio -- Harbour Pilot',
      '🚢 | Practice Studio | Harbour Pilot',
    ]) {
      expect(companyInTitle(title, 'practice-studio'), title).toBe('Practice Studio');
    }
    // Words of its own in other letters are its name's.
    expect(companyInTitle('Practice Studio Αθήνα - Harbour Pilot', 'practice-studio')).toBe(
      'Practice Studio Αθήνα',
    );
  });

  it('is none where only some of a part is its name, as the rest may be the job’s', () => {
    expect(companyInTitle('Harbour Pilot - Rotterdam', 'harbour')).toBeUndefined();
    expect(companyInTitle('Northwind Analyst - Northwind Freight', 'northwind')).toBeUndefined();
    expect(companyInTitle('Practice Studio Liaison', 'practice-studio')).toBeUndefined();
  });

  it('is none where the title names no one, another company, or nothing but it', () => {
    expect(companyInTitle('Harbour Pilot', 'practice-studio')).toBeUndefined();
    expect(companyInTitle('Harbour Pilot at Island Lines', 'practice-studio')).toBeUndefined();
    expect(companyInTitle('Practice Studio', 'practice-studio')).toBeUndefined();
    expect(companyInTitle('', 'practice-studio')).toBeUndefined();
  });
});
