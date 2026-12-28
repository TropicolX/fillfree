import { describe, expect, it } from 'vitest';
import { jobOnPage } from './job-page';
import { whereIn } from './where';

const POSTING = {
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Harbour Pilot',
  hiringOrganization: { '@type': 'Organization', name: 'Northwind Freight' },
  jobLocation: {
    '@type': 'Place',
    address: { '@type': 'PostalAddress', addressLocality: 'Haarlem', addressCountry: 'NL' },
  },
  datePosted: '2027-01-04',
  description: '<p>Bring ships in.</p>',
};
const pageOf = (posting: object, tag = '<script type="application/ld+json">') =>
  `<!doctype html><title>Jobs</title><script>var n = 1;</script>${tag}${JSON.stringify(posting)}</script>`;
const place = (addressLocality: string, addressCountry: unknown) => ({
  address: { addressLocality, addressCountry },
});

describe('the job on a page of an employer’s own site', () => {
  it('is what the page’s data says it is', () => {
    expect(jobOnPage(pageOf(POSTING))).toStrictEqual({
      company: 'Northwind Freight',
      listed: {
        title: 'Harbour Pilot',
        place: 'Haarlem, Netherlands',
        places: ['Haarlem, Netherlands'],
        countries: ['NL'],
        postedAt: Date.parse('2027-01-04'),
        posting: [{ markup: '<p>Bring ships in.</p>', escaped: true }],
      },
    });
  });

  it.each([
    "<script type='application/ld+json'>",
    '<SCRIPT id="job" TYPE = "application/ld+json; charset=utf-8" defer>',
    '<script type=application/ld+json>',
    '<script type="application/ld&#x2B;json">',
  ])('is found however its script is written: %s', (tag) => {
    expect(jobOnPage(pageOf(POSTING, tag))?.listed.title).toBe('Harbour Pilot');
  });

  it.each(['<script type=application/ld+json ', '<script type="application/ld+json">'])(
    'is read as fast on a page with many scripts never closed: %s',
    (tag) => {
      const page = `${tag.repeat(30_000)}</script>${pageOf(POSTING)}`;
      const from = performance.now();
      expect(jobOnPage(page)?.listed.title).toBe('Harbour Pilot');
      expect(performance.now() - from).toBeLessThan(1000);
    },
  );

  it('is none where the page’s data names none', () => {
    expect(jobOnPage('<title>Harbour Pilot</title>')).toBeUndefined();
    expect(jobOnPage(pageOf({ '@type': 'Organization', name: 'Northwind' }))).toBeUndefined();
    expect(jobOnPage(pageOf(POSTING, '<script type="text/template">'))).toBeUndefined();
  });

  it('is in the countries its places’ addresses name, by a code or a name', () => {
    const jobLocation = [
      place('Leith', { '@type': 'Country', name: 'United Kingdom' }),
      place('Haarlem', 'nl'),
      place('Kelpwick', 'GB'),
    ];
    expect(jobOnPage(pageOf({ ...POSTING, jobLocation }))?.listed).toMatchObject({
      places: ['Leith, United Kingdom', 'Haarlem, Netherlands', 'Kelpwick, United Kingdom'],
      countries: ['GB', 'NL'],
    });
  });

  it('is in the country its address has a three-letter code for', () => {
    const jobLocation = [place('Föhrhafen', 'DEU'), place('Kelpwick', { name: 'GBR' })];
    expect(jobOnPage(pageOf({ ...POSTING, jobLocation }))?.listed).toMatchObject({
      places: ['Föhrhafen, Germany', 'Kelpwick, United Kingdom'],
      countries: ['DE', 'GB'],
    });
  });

  it('says none of its countries where one isn’t known', () => {
    const jobLocation = [place('Haarlem', 'NL'), place('Kelpwick', 'Kelpland')];
    const { listed } = jobOnPage(pageOf({ ...POSTING, jobLocation })) ?? {};
    expect(listed?.places).toEqual(['Haarlem, Netherlands', 'Kelpwick, Kelpland']);
    expect(listed).not.toHaveProperty('countries');
  });

  it('says no places or posting where the data gives none', () => {
    const bare = { '@type': 'JobPosting', title: 'Harbour Pilot' };
    expect(jobOnPage(pageOf(bare))).toStrictEqual({
      company: '',
      listed: { title: 'Harbour Pilot', place: '' },
    });
  });

  it('is where people may apply from where it’s remote, whichever office it’s under', () => {
    const remote = {
      ...POSTING,
      jobLocationType: 'TELECOMMUTE',
      applicantLocationRequirements: [{ '@type': 'Country', name: 'Sweden' }, { name: 'DE' }],
    };
    expect(jobOnPage(pageOf(remote))?.listed).toMatchObject({
      workplace: 'remote',
      place: 'Haarlem, Netherlands',
      places: ['Remote (Sweden, Germany)'],
      countries: ['SE', 'DE'],
    });
    // Its own office's, where it isn't remote or doesn't say.
    const { jobLocationType: _, ...inOffice } = remote;
    expect(jobOnPage(pageOf(inOffice))?.listed.countries).toEqual(['NL']);
    const { applicantLocationRequirements: __, ...anywhere } = remote;
    expect(jobOnPage(pageOf(anywhere))?.listed.places).toEqual(['Haarlem, Netherlands']);
  });

  it('doesn’t take a state people may apply from for a country of that name or code', () => {
    const from = (...names: string[]) => {
      const applicantLocationRequirements = names.map((name) => ({ '@type': 'State', name }));
      const posting = { ...POSTING, jobLocationType: 'TELECOMMUTE', applicantLocationRequirements };
      return jobOnPage(pageOf(posting))?.listed;
    };
    expect(from('CA', 'CO')).toMatchObject({ places: ['Remote (CA, CO)'], countries: ['US'] });
    // A code alone says nothing to whoever reads the words, as it could be a country's.
    expect(from('TX')?.countries).toEqual(['US']);
    expect(from('IN')?.countries).toEqual(['US']);
    expect(from('Ontario')?.countries).toEqual(['CA']);
    expect(from('NSW')?.countries).toEqual(['AU']);
    // A name that could be a country's is left to them.
    expect(from('Georgia')?.countries).toBeUndefined();
    expect(whereIn(from('Georgia')?.places?.[0] ?? '').countries).toEqual(['US']);
    const town = { ...POSTING, jobLocationType: 'TELECOMMUTE' };
    const city = { '@type': 'City', name: 'IN' };
    const inTown = jobOnPage(pageOf({ ...town, applicantLocationRequirements: city }))?.listed;
    expect(inTown?.countries).toBeUndefined();
  });

  it('may be done from the country a three-letter code is for, where it’s remote', () => {
    const remote = {
      jobLocationType: 'TELECOMMUTE',
      applicantLocationRequirements: { name: 'DEU' },
    };
    expect(jobOnPage(pageOf({ ...POSTING, ...remote }))?.listed).toMatchObject({
      places: ['Remote (Germany)'],
      countries: ['DE'],
    });
  });

  it.each([
    ["''", 'Northwind &amp; Sons'],
    ['NWFNWFUS', 'Northwind &amp; Sons'],
    ['Posted on:04/ 1/2027', 'Northwind &amp; Sons'],
  ])('is of whoever its site is, where its data has %s for a name', (name, site) => {
    const page = pageOf({ ...POSTING, hiringOrganization: { name } });
    const tag = `<meta content="${site}" property="og:site_name">`;
    expect(jobOnPage(tag + page)?.company).toBe('Northwind & Sons');
    expect(jobOnPage(page)?.company).toBe('');
  });

  it.each(['', 'NWF', 'NWFUS', 'NORTHWIND', 'Northwind'])(
    'isn’t its site’s where its data has a name, or none: %s',
    (name) => {
      const page = pageOf({ ...POSTING, hiringOrganization: { name } });
      const { company } = jobOnPage(`<meta property="og:site_name" content="Jobs">${page}`) ?? {};
      expect(company).toBe(name);
    },
  );

  it('gives a posting in plain words a paragraph a line', () => {
    const description = 'Bring ships in.\n\nYou have <5 years &amp; sea legs.\n';
    expect(jobOnPage(pageOf({ ...POSTING, description }))?.listed.posting).toEqual([
      { markup: '<p>Bring ships in.</p><p>You have <5 years &amp; sea legs.</p>' },
    ]);
  });

  it.each(['<p>Bring ships in.</p>', '&lt;p&gt;', '&#60;p&#62;', '&#x3C;p&#x3E;', 'Ships</p>'])(
    'leaves markup as it is, escaped or not: %s',
    (description) => {
      expect(jobOnPage(pageOf({ ...POSTING, description }))?.listed.posting).toEqual([
        { markup: description, escaped: true },
      ]);
    },
  );

  it('is open through the day it closes on', () => {
    const { until } = jobOnPage(pageOf({ ...POSTING, validThrough: '2027-02-01' })) ?? {};
    expect(until).toBe(Date.parse('2027-02-03'));
  });
});
