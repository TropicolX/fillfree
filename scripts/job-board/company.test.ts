import { describe, expect, it } from 'vitest';
import { namedInList, namedOnPage, pageNaming } from './company';

describe('namedInList', () => {
  const greenhouse = (company: unknown) => ({ jobs: [{ id: 1, company_name: company }] });

  it('is on each of Greenhouse’s jobs, and once on Workable', () => {
    expect(namedInList('greenhouse', greenhouse('Harbour Ferries'))).toBe('Harbour Ferries');
    expect(namedInList('workable', { name: 'Kelpline', jobs: [] })).toBe('Kelpline');
  });

  it('is on neither Ashby’s nor Lever’s', () => {
    expect(namedInList('ashby', { name: 'ignored', jobs: [] })).toBeUndefined();
    expect(namedInList('lever', [])).toBeUndefined();
  });

  it.each([
    ['Harbour Ferries ', 'Harbour Ferries'],
    ['Harbour Ferries - Careers', 'Harbour Ferries'],
    ['Harbour Ferries | Ystad – Internal', 'Harbour Ferries'],
    ['Pike-Harrow', 'Pike-Harrow'],
  ])('takes “%s” for %s', (said, company) => {
    expect(namedInList('greenhouse', greenhouse(said))).toBe(company);
  });

  it.each([[greenhouse(null)], [greenhouse('  ')], [greenhouse('H'.repeat(101))], [{ jobs: [] }]])(
    'is nothing where there’s no name to go by',
    (data) => {
      expect(namedInList('greenhouse', data)).toBeUndefined();
    },
  );
});

describe('pageNaming', () => {
  it('is the employer’s page on the boards whose list doesn’t say', () => {
    expect(pageNaming({ board: 'ashby', name: 'northwind freight' })).toBe(
      'https://jobs.ashbyhq.com/northwind%20freight',
    );
    expect(pageNaming({ board: 'lever', name: 'Brightwater' })).toBe(
      'https://jobs.lever.co/Brightwater',
    );
    expect(pageNaming({ board: 'lever', name: 'brightwater', eu: true })).toBe(
      'https://jobs.eu.lever.co/brightwater',
    );
    expect(pageNaming({ board: 'greenhouse', name: 'harbour' })).toBeUndefined();
    expect(pageNaming({ board: 'workable', name: 'kelpline' })).toBeUndefined();
  });
});

describe('namedOnPage', () => {
  it('is in the title, which on Ashby ends in “Jobs”', () => {
    const page = '<html><head>\n<title>Northwind Jobs</title></head></html>';
    expect(namedOnPage('ashby', page)).toBe('Northwind');
    expect(namedOnPage('lever', '<title data-x="1">Odd Jobs</title>')).toBe('Odd Jobs');
  });

  it('is in plain words', () => {
    expect(namedOnPage('lever', '<title>Pike &amp; Harrow</title>')).toBe('Pike & Harrow');
  });

  it('is nothing where the page names nobody', () => {
    expect(namedOnPage('ashby', '<title>Jobs</title>')).toBeUndefined();
    expect(namedOnPage('lever', '<p>Northwind</p>')).toBeUndefined();
  });
});
