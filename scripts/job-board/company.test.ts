import { describe, expect, it } from 'vitest';
import { position, positions } from '../../src/boards/personio.fixture';
import { feed, item } from '../../src/boards/teamtailor.fixture';
import { namedInList, namedInTitle, namedOnPage, pageNaming } from './company';

describe('namedInList', () => {
  const greenhouse = (company: unknown) => ({ jobs: [{ id: 1, company_name: company }] });

  it('is on each of Greenhouse’s jobs and Recruitee’s, and once on Workable and Teamtailor', () => {
    expect(namedInList(greenhouse('Harbour Ferries'))).toBe('Harbour Ferries');
    expect(namedInList({ offers: [{ company_name: 'Tidewater' }] })).toBe('Tidewater');
    expect(namedInList({ name: 'Kelpline', jobs: [{ title: 'Skipper' }] })).toBe('Kelpline');
    expect(namedInList(feed([item()]))).toBe('Northwind Freight');
    expect(namedInList('<html></html>')).toBeUndefined();
  });

  it('is on none of Ashby’s, Lever’s and Personio’s', () => {
    expect(namedInList({ apiVersion: '1', jobs: [{ title: 'Skipper' }] })).toBeUndefined();
    expect(namedInList([{ text: 'Skipper' }])).toBeUndefined();
    expect(namedInList(positions([position()]))).toBeUndefined();
  });

  it.each([
    ['Harbour Ferries ', 'Harbour Ferries'],
    ['Harbour Ferries - Careers', 'Harbour Ferries'],
    ['Harbour Ferries Careers', 'Harbour Ferries'],
    ['Careers', undefined],
    ['Harbour Careers Group', 'Harbour Careers Group'],
    ['Harbour Ferries | Ystad – Internal', 'Harbour Ferries'],
    ['Pike-Harrow', 'Pike-Harrow'],
    ['H'.repeat(100), 'H'.repeat(100)],
  ])('takes “%s” for %s', (said, company) => {
    expect(namedInList(greenhouse(said))).toBe(company);
  });

  it.each([[greenhouse(null)], [greenhouse('  ')], [greenhouse('H'.repeat(101))], [{ jobs: [] }]])(
    'is nothing where there’s no name to go by',
    (data) => {
      expect(namedInList(data)).toBeUndefined();
    },
  );
});

describe('pageNaming', () => {
  it('is the employer’s page on the boards whose list doesn’t say', () => {
    expect(pageNaming({ board: 'ashby', name: 'northwind freight' })).toBe(
      'https://jobs.ashbyhq.com/northwind%20freight',
    );
    expect(pageNaming({ board: 'lever', name: 'Bright water' })).toBe(
      'https://jobs.lever.co/Bright%20water',
    );
    expect(pageNaming({ board: 'lever', name: 'brightwater', eu: true })).toBe(
      'https://jobs.eu.lever.co/brightwater',
    );
    expect(pageNaming({ board: 'personio', name: 'kelpline-ports' })).toBe(
      'https://kelpline-ports.jobs.personio.de/?language=en',
    );
    expect(pageNaming({ board: 'greenhouse', name: 'harbour' })).toBeUndefined();
    expect(pageNaming({ board: 'workable', name: 'kelpline' })).toBeUndefined();
  });
});

describe('namedInTitle', () => {
  it.each([
    ['Northwind Freight Careers', 'Northwind Freight'],
    ['Northwind Freight Jobs', 'Northwind Freight'],
    ['Careers at Northwind Freight', 'Northwind Freight'],
    ['Jobs @ the Northwind Trust', 'Northwind Trust'],
    ['Join the Team at Kelpline', 'Kelpline'],
    ['Pike and Harrow Career Opportunities', 'Pike and Harrow'],
    ['Pike and Harrow Open Positions', 'Pike and Harrow'],
    ['Jobsworth &amp; Sons', 'Jobsworth & Sons'],
    ['Northwind - Jobs', 'Northwind'],
    ['Northwind | Open Positions', 'Northwind'],
    ['Northwind Jobs | Gem', 'Northwind'],
    ['Northwind Opportunities', 'Northwind'],
    ['Northwind is hiring!', 'Northwind'],
    ['Welcome to Northwind Careers!', 'Northwind'],
    ['Careers', undefined],
    ['Jobs', undefined],
    ['Open Positions', undefined],
    ['Join our amazing team!', undefined],
    ['Join us', undefined],
    ['Join Ourston', 'Join Ourston'],
    ['Joinery & Sons', 'Joinery & Sons'],
  ])('takes “%s” for %s', (title, company) => {
    expect(namedInTitle(`<title>${title}</title>`)).toBe(company);
  });
});

describe('namedOnPage', () => {
  it('is in the title, which on Ashby ends in “Jobs”, and on Personio starts with “Jobs at”', () => {
    const page = '<html><head>\n<title>Northwind Jobs</title></head></html>';
    expect(namedOnPage('ashby', page)).toBe('Northwind');
    expect(namedOnPage('personio', '<title>Jobs at Kelpline Ports GmbH</title>')).toBe(
      'Kelpline Ports GmbH',
    );
    expect(namedOnPage('lever', '<title data-x="1">Odd Jobs</title>')).toBe('Odd Jobs');
    expect(namedOnPage('lever', '<title>Jobs at Sea</title>')).toBe('Jobs at Sea');
  });

  it('is in plain words', () => {
    expect(namedOnPage('lever', '<title>Pike &amp; Harrow</title>')).toBe('Pike & Harrow');
  });

  it('is nothing where the page names nobody', () => {
    expect(namedOnPage('ashby', '<title>Jobs</title>')).toBeUndefined();
    expect(namedOnPage('personio', '<title>Jobs at </title>')).toBeUndefined();
    expect(namedOnPage('lever', '<p>Northwind</p>')).toBeUndefined();
  });
});
