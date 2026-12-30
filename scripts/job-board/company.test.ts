import { describe, expect, it } from 'vitest';
import { position, positions } from '../../src/boards/personio.fixture';
import { feed, item } from '../../src/boards/teamtailor.fixture';
import {
  isAside,
  namedInList,
  namedInTitle,
  namedOnPage,
  pageNaming,
  withoutItsPage,
} from './company';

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

describe('isAside', () => {
  it.each([
    ['kelplineinternal', 'Kelpline'],
    ['kelpline2', 'Kelpline Internal Mobility Board'],
    ['kelplinereferrals', undefined],
    ['kelpline2', 'Kelpline (Referral Application)'],
    ['kelpline_managed_posts', undefined],
    ['kelpline2', 'Kelpline Managed Posts'],
    ['kelpline2', 'Hidden Events'],
    ['kelpline2', 'Kelpline hidden board'],
    ['kelpline2', 'Kelpline Hidden (Job Links Only)'],
    ['kelpline2', 'Kelpline Private Job Board'],
    ['kelpline2', 'Kelpline (private roles)'],
    ['kelpline2', 'Kelpline [Private]'],
    ['kelpline2', 'Kelpline Private'],
  ])('is so of a board on Greenhouse that isn’t for everyone: %s, %s', (name, company) => {
    const its = { name, ...(company !== undefined && { company }) };
    expect(isAside({ board: 'greenhouse', ...its })).toBe(true);
    // Elsewhere an employer has one board, so that's its name.
    expect(isAside({ board: 'workable', ...its })).toBe(false);
  });

  it.each([
    ['kelpline-axlzf0', 'Sandbox: Kelpline'],
    ['kelpline-axlzf0', '[Sandbox] Kelpline'],
    ['kelpline2', 'Kelpline Sandbox'],
    ['kelpline2', 'Kelpline (Sandbox)'],
    ['kelpline2', 'Kelpline-sandbox'],
    ['kelplinesandbox', 'Kelpline'],
    ['KelplineSandbox', 'Kelpline'],
    ['kelplinesandbox.na', 'Kelpline'],
    ['kelplinesandbox.au', 'Kelpline'],
    ['kelpline2', 'Kelpline test account'],
    ['kelpline2', 'Kelpline Demo Account'],
    ['kelpline2', 'Kelpline Demo'],
    ['kelpline2', 'Kelpline Demo 2'],
  ])('is so of one to try things on, on any system: %s, %s', (name, company) => {
    expect(isAside({ board: 'teamtailor', name, company })).toBe(true);
  });

  it.each([
    ['kelpline', undefined],
    ['kelplineinternational', 'Kelpline International'],
    ['kelpline', 'Kelpline Private Equity'],
    ['kelpline', 'Kelpline Private Limited'],
    ['kelpline', 'Kelpline (Private) Limited'],
    ['hiddenkelp', 'Hidden Kelp'],
    ['managedkelp', 'Managed Kelp'],
    ['sandboxkelp', 'Sandbox Kelp'],
    ['sandbox', 'Sandbox'],
    ['thesandbox', 'The Sandbox'],
    ['the-sandbox', undefined],
    ['the_sandbox', undefined],
    ['kelplineinternalmedicine', 'Kelpline Internal Medicine'],
    ['kelpline-internal-medicine', undefined],
    ['kelpline_internal_med', undefined],
    ['kelpsandboxers', undefined],
    ['kelpline', 'Kelpline Test Products'],
    ['kelpline', 'Kelpline Demolition'],
  ])('isn’t of an employer’s own: %s, %s', (name, company) => {
    const its = { name, ...(company !== undefined && { company }) };
    expect(isAside({ board: 'greenhouse', ...its })).toBe(false);
  });
});

describe('withoutItsPage', () => {
  it.each([
    ['Werken bij Kelpline', 'Kelpline'],
    ['Werken bij het Kelp Museum', 'Kelp Museum'],
    ['Werken bij De Kelp', 'De Kelp'],
    ['werken voor Pellworth', 'Pellworth'],
    ['Vacatures bij Kelpline', 'Kelpline'],
    ['Karriere bei der Kelp Group', 'Kelp Group'],
    ['Arbeiten bei KLP', 'KLP'],
    ['Jobs bei Kelpline GmbH', 'Kelpline GmbH'],
    ['CAREERS AT KLP', 'KLP'],
    ['Jobs at the Kelp Museum', 'Kelp Museum'],
    ['Carreiras Kelpline', 'Kelpline'],
    ['Carreiras na Kelpline', 'Kelpline'],
    ['Carrières chez Kelpline', 'Kelpline'],
    ['Vem ser Kelpline', 'Kelpline'],
    ['#VemserKelpline', 'Kelpline'],
    ['#Vem Ser Kelpline', 'Kelpline'],
    ['Kelpline Karriere', 'Kelpline'],
    ['Kelpline: Karriere', 'Kelpline'],
    ['Karriere bei Kelpline –', 'Kelpline'],
    ['Carreiras – Kelpline', 'Kelpline'],
    ['Kelpline GmbH Karriereseite', 'Kelpline GmbH'],
    ['Kelpline Jobportal', 'Kelpline'],
    ['Kelpline Stellenangebote', 'Kelpline'],
    ['Kelpline vacatures', 'Kelpline'],
    ['Kelpline Carrières', 'Kelpline'],
    ['Kelpline Carreiras', 'Kelpline'],
    ['Kelpline karriär', 'Kelpline'],
    ['Kelpline Careers', 'Kelpline'],
    ['Kelpline Career site', 'Kelpline'],
    ['Kelpline Careers Page', 'Kelpline'],
    ['Kelpline Corporate Career Portal', 'Kelpline'],
    ['Kelpline Internal Job Board', 'Kelpline'],
  ])('calls “%s” %s', (said, company) => {
    expect(withoutItsPage(said)).toBe(company);
  });

  it.each([
    'Kelpline',
    'the Kelp Museum',
    'The Kelp Museum',
    'Kelp Jobs',
    'Kelp Recruitment',
    'Work at Kelp',
    'Jobs for Pilots',
    'Kelp Global Career',
    'Kelp Careers Group',
    'Karriere Tutor',
    'Vem ser',
    'Vem Serviços',
    'vemser-kelpline',
    'Kelpline:',
    'Careers at',
    'Karriere',
    // What's left would be nobody's.
    'My Career Site',
    'Internal Job Board',
    'Campus Private Job Board',
    'Student Program Job Board',
    'Corporate Career Site',
    'External Career Site',
    'Our Job Board',
    'The Careers Page',
    'Private Job Board',
    'Public Job Board',
    '#VemSer',
    'Karriere bei uns',
    'Careers at us',
    'Werken bij ons',
    'Unser Karriereportal',
    'Unsere Stellenangebote',
    'Aktuelle Stellenangebote',
    'Alle vacatures',
    'Offene Stellenangebote',
    'Onze vacatures',
    'Nos carrières',
    'Job og Karriere',
    'Kelpline Beruf & Karriere',
    'Beruf und Karriere',
    'Jobs and Careers',
    'Stages en vacatures',
    'Emplois et carrières',
    'Jobb och karriär',
    'Kelpline // Karriere',
  ])('leaves “%s” as it is', (said) => {
    expect(withoutItsPage(said)).toBe(said);
  });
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
