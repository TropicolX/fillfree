import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES } from '../../src/bank/standing';
import { partNamed } from '../../src/job-board/places';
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

  it('has the address of its company’s logo, where that’s said', () => {
    const hiringOrganization = { name: 'Northwind Freight', logo: '/logo.png' };
    expect(jobOnPage(pageOf({ ...POSTING, hiringOrganization }))?.logo).toBe('/logo.png');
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

  it('is open to a part of the world where it names every country there', () => {
    const from = (codes: Iterable<string>, ...states: string[]) => {
      const applicantLocationRequirements = [
        ...[...codes].map((name) => ({ '@type': 'Country', name })),
        ...states.map((name) => ({ '@type': 'State', name })),
      ];
      const remote = { jobLocationType: 'TELECOMMUTE', applicantLocationRequirements };
      return jobOnPage(pageOf({ ...POSTING, ...remote }));
    };
    const eu = [...(partNamed('eu') ?? [])];
    expect(from([...eu, 'GB', 'KE'])).toMatchObject({
      regions: ['EU'],
      listed: { places: ['Remote (EU, United Kingdom, Kenya)'], countries: ['GB', 'KE'] },
    });
    expect(from(COUNTRY_CODES)).toMatchObject({
      regions: ['anywhere'],
      listed: { places: ['Remote (Anywhere)'], countries: [] },
    });
    // A state is only its country's, and one that could be a country is neither.
    expect(from(eu, 'CA', 'Texas', 'Georgia')).toMatchObject({
      listed: { places: ['Remote (EU, United States)'], countries: ['US'] },
    });
    // A list that can still be read is left as it is, and so are the same few many times over.
    const twenty = from(eu.slice(0, 20));
    expect(twenty?.regions).toBeUndefined();
    expect(twenty?.listed.places?.[0]).toMatch(/^Remote \((?:[^,]+, ){19}[^,]+\)$/);
    expect(from(eu.slice(0, 21))).toMatchObject({
      regions: [],
      listed: { places: ['Remote (21 countries)'], countries: eu.slice(0, 21) },
    });
    expect(from(Array.from({ length: 30 }, () => 'SE'))?.regions).toBeUndefined();
    expect(from([...eu.slice(0, 20), 'Antarctica'])?.regions).toBeUndefined();
    expect(from(['Korea (Republic of)'])?.listed.countries).toEqual(['KR']);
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

describe('the job marked on a page’s own tags', () => {
  const meta = (name: string, content: string) => `<meta itemprop="${name}" content="${content}">`;
  const address = (held: string) =>
    `<span itemprop="address" itemscope itemtype="http://schema.org/PostalAddress">${held}</span>`;
  const inLine = (line: string) => address(meta('streetAddress', line));
  /** A page as SAP's careers sites have them. */
  const marked = (addresses: string, more = '') => `<!doctype html><title>Careers</title>
    <div class="shell" itemscope="itemscope" itemtype="http://schema.org/JobPosting">
      <span itemprop="jobLocation" itemscope itemtype="http://schema.org/Place">${addresses}</span>
      ${meta('datePosted', 'Mon Jan 04 02:00:00 UTC 2027')}
      ${meta('hiringOrganization', 'Pike &amp; Harrow')}${more}
      <h1><span itemprop="title">Harbour Pilot</span></h1>
      <span itemprop="description"><span class="words"><p>Bring ships in.</p></span></span>
    </div>`;
  const placesOf = (addresses: string) => {
    const { places, countries } = jobOnPage(marked(addresses))?.listed ?? {};
    return [places, countries];
  };

  it('is what its marks say it is', () => {
    const closes = meta('validThrough', 'Mon Feb 01 23:00:00 UTC 2027');
    expect(jobOnPage(marked(inLine('Haarlem, NL, 2011 AB'), closes))).toStrictEqual({
      company: 'Pike & Harrow',
      listed: {
        title: 'Harbour Pilot',
        place: 'Haarlem, Netherlands',
        places: ['Haarlem, Netherlands'],
        countries: ['NL'],
        postedAt: Date.UTC(2027, 0, 4, 2),
        posting: [{ markup: '<span class="words"><p>Bring ships in.</p></span>', escaped: true }],
      },
      until: Date.UTC(2027, 1, 3, 23),
    });
  });

  it('is what the page’s script says, where there’s one', () => {
    const page = `${marked(inLine('Kelpwick, GB'))}${pageOf(POSTING)}`;
    expect(jobOnPage(page)?.company).toBe('Northwind Freight');
    const bare = pageOf({ '@type': 'WebSite', name: 'Northwind' });
    expect(jobOnPage(`${bare}${marked(inLine('Kelpwick, GB'))}`)?.company).toBe('Pike & Harrow');
  });

  it.each([
    ['a town and a country', 'Kelpwick, GB', 'Kelpwick, United Kingdom', 'GB'],
    ['a state too', 'Harbourside, WA, US, 98101', 'Harbourside, WA, United States', 'US'],
    [
      'a province whose country is a state’s code',
      'Harbourside, ON, CA',
      'Harbourside, ON, Canada',
      'CA',
    ],
    ['a postcode in two parts', 'Kelpwick, GB, KW1 4GG', 'Kelpwick, United Kingdom', 'GB'],
    ['a town in two parts', ' F&ouml;hrhafen / Süd, DE ', 'Föhrhafen / Süd, Germany', 'DE'],
    ['a country alone', 'SG', 'Singapore', 'SG'],
    ['a country by its other code', 'Kelpwick, UK', 'Kelpwick, United Kingdom', 'GB'],
  ])('is where its address says in a line, with %s', (_, line, place, country) => {
    expect(placesOf(inLine(line))).toEqual([[place], [country]]);
  });

  it.each([
    'Kelpwick, Harbourside',
    'Kelpwick, XX',
    'Kelpwick, GB, Harbourside',
    '12 Quay Street, Kelpwick',
  ])(
    'is where its address says, as it’s written, where that names no country’s code: %s',
    (line) => {
      expect(placesOf(inLine(line))).toEqual([[line], undefined]);
    },
  );

  it('is in each of the places it has an address for', () => {
    expect(placesOf(`${inLine('Haarlem, NL')}${inLine('Kelpwick, GB')}`)).toEqual([
      ['Haarlem, Netherlands', 'Kelpwick, United Kingdom'],
      ['NL', 'GB'],
    ]);
  });

  it.each([
    [['Harbourside', 'WA', 'US'], 'Harbourside, WA, United States', ['US']],
    // Cut to four letters, or to two: a state's own name of four isn't.
    [['Föhrhafen', 'Schl', 'DE'], 'Föhrhafen, Germany', ['DE']],
    [['Harbourside', 'Ohio', 'US'], 'Harbourside, Ohio, United States', ['US']],
    [['Kelpwick', 'Kent', 'Un'], 'Kelpwick', undefined],
    [['Föhrhafen', 'Schl', 'Ge'], 'Föhrhafen', undefined],
    [['Kelpwick', 'Kent', 'XX'], 'Kelpwick', undefined],
    [['Kelpwick', 'Kent', 'Kelpland'], 'Kelpwick, Kelpland', undefined],
    [['Föhrhafen', 'Schl', 'de'], 'Föhrhafen, Germany', ['DE']],
    [['Kelpwick', 'Kent', 'UK'], 'Kelpwick, United Kingdom', ['GB']],
    [['Kelpwick', 'Kentshire', 'United Kingdom'], 'Kelpwick, Kentshire, United Kingdom', ['GB']],
    [['', 'Bretagne', ''], 'Bretagne', undefined],
  ])(
    'is where the parts of its address say: %s',
    ([town = '', region = '', country = ''], place, countries) => {
      const parts = [
        town && meta('addressLocality', town),
        region && meta('addressRegion', region),
        country && meta('addressCountry', country),
      ];
      expect(
        placesOf(address(`${parts.join('')}${meta('streetAddress', '12 Quay Street')}`)),
      ).toEqual([[place], countries]);
    },
  );

  it('is read the same where it’s what a page says it’s mainly about', () => {
    const addresses = `${inLine('Haarlem, NL, 2011 AB')}${inLine('Kelpwick, GB')}`;
    const page = marked(addresses);
    const main = page.replace('class="shell"', 'itemprop="mainEntity"');
    const whole = `<html itemscope itemtype="http://schema.org/WebPage">${main}</html>`;
    expect(jobOnPage(whole)).toEqual(jobOnPage(page));
    expect(jobOnPage(whole)?.listed.countries).toEqual(['NL', 'GB']);
  });

  it('is where its place is called, where that has no address', () => {
    expect(placesOf(meta('name', 'Haarlem'))).toEqual([['Haarlem'], undefined]);
    const only = `${meta('name', 'Haarlem')}${address(meta('postalCode', '2011 AB'))}`;
    expect(placesOf(only)).toEqual([['Haarlem'], undefined]);
    const page = marked('').replace(
      /<span itemprop="jobLocation".*?<\/span>/s,
      meta('jobLocation', 'Kelpwick'),
    );
    expect(jobOnPage(page)?.listed.places).toEqual(['Kelpwick']);
  });

  it.each([
    ['things in things', '<div itemprop="about" itemscope>'],
    ['things with a description', '<div itemscope><p itemprop="description">Bring ships in.'],
    [
      'jobs',
      '<li itemscope itemtype="http://schema.org/JobPosting"><b itemprop="title">Cook</b><p itemprop="description">Bring ships in.',
    ],
  ])('is read as fast before many %s that nothing closes', (_, piece) => {
    const page = `${marked(inLine('Haarlem, NL'))}${piece.repeat(20_000)}`;
    const from = performance.now();
    expect(jobOnPage(page)?.listed.title).toBe('Harbour Pilot');
    expect(performance.now() - from).toBeLessThan(1000);
  });

  it.each([
    ['has no title', 'JobPosting', ''],
    ['is only named like one', 'JobPostingList', 'Purser'],
    ['is only named like one too', 'NoJobPosting', 'Purser'],
  ])('isn’t what comes before it and %s', (_, type, title) => {
    const other = `<div itemscope itemtype="http://schema.org/${type}">${meta('title', title)}</div>`;
    const page = `${other}${marked(inLine('Haarlem, NL'))}`;
    expect(jobOnPage(page)?.listed.title).toBe('Harbour Pilot');
  });

  it('is the first of several, whatever else it’s said to be', () => {
    const types = 'http://schema.org/JobPosting http://example.com/Shift';
    const purser = `<div itemscope itemtype="${types}">${meta('title', 'Purser')}</div>`;
    const page = `${purser}${marked(inLine('Haarlem, NL'))}`;
    expect(jobOnPage(page)?.listed.title).toBe('Purser');
  });

  describe('on one of SAP’s careers sites, where it leaves something out', () => {
    const OPEN = '<div class="jobDisplayShell" itemscope itemtype="http://schema.org/JobPosting">';
    const WORDS = '<h2>Your days</h2><p>Bring ships in.</p>';
    /** Its page with these marks, as it's shared and as it's called itself. */
    const saps = (marks: string, shared = 'Harbour Pilot (m/f)') => `<head>
      <title>Harbour Pilot (m/f) Job Details | Pike &amp; Harrow | Kelpline</title>
      <meta property="og:type" content="website"><meta property="og:title" content="${shared}">
      </head><nav>Our jobs</nav>${OPEN}${marks}</div><footer>Cookies</footer>`;

    it('is called what the page is shared as', () => {
      const place = `<span itemprop="jobLocation" itemscope>${inLine('Haarlem, NL')}</span>`;
      const whose = meta('hiringOrganization', 'Northwind');
      const page = saps(`${place}${whose}<div itemprop="description">${WORDS}</div>`);
      expect(jobOnPage(page)).toStrictEqual({
        company: 'Northwind',
        listed: {
          title: 'Harbour Pilot (m/f)',
          place: 'Haarlem, Netherlands',
          places: ['Haarlem, Netherlands'],
          countries: ['NL'],
          posting: [{ markup: WORDS, escaped: true }],
        },
      });
    });

    it('says all that’s in its tag, and is whose the page’s title ends in', () => {
      const { company, listed } = jobOnPage(saps(WORDS)) ?? {};
      expect(company).toBe('Kelpline');
      expect(listed).toStrictEqual({
        title: 'Harbour Pilot (m/f)',
        place: '',
        posting: [{ markup: WORDS, escaped: true }],
      });
    });

    it('is where the page’s address says, where its marks say nothing of that', () => {
      const address = 'https://klp.example/job/Reno-Harbour-Pilot-(mf)-NV-89501/104233/';
      expect(jobOnPage(saps(WORDS), address)?.listed).toMatchObject({
        place: 'Reno, NV, United States',
        places: ['Reno, NV, United States'],
        countries: ['US'],
      });
      const place = `<span itemprop="jobLocation" itemscope>${inLine('Haarlem, NL')}</span>`;
      expect(jobOnPage(saps(place + WORDS), address)?.listed.countries).toEqual(['NL']);
      // Another maker's address can have anything there.
      const other = saps(`<b itemprop="title">Harbour Pilot (m/f)</b>`).replace(
        'jobDisplayShell',
        'shell',
      );
      expect(jobOnPage(other, address)?.listed.place).toBe('');
    });

    it('is the same where its marks are there and say nothing', () => {
      const blank = ['title', 'description'].map((name) => `<b itemprop="${name}"> </b>`).join('');
      const { title, posting } = jobOnPage(saps(`${blank}${WORDS}`))?.listed ?? {};
      expect(title).toBe('Harbour Pilot (m/f)');
      expect(posting?.[0]?.markup).toContain(WORDS);
    });

    it('is whose the page says, and where, though its marks have those and say nothing', () => {
      const address = 'https://klp.example/job/Reno-Harbour-Pilot-(mf)-NV-89501/104233/';
      const read = (marks: string) => jobOnPage(saps(marks + WORDS), address);
      const inside = (name: string, held: string) =>
        `<span itemprop="${name}" itemscope itemtype="http://schema.org/Thing">${held}</span>`;
      for (const place of [
        '<span itemprop="jobLocation"> </span>',
        inside('jobLocation', inside('address', meta('streetAddress', ' '))),
      ]) {
        expect(read(place)?.listed.countries).toEqual(['US']);
      }
      for (const whose of [
        meta('hiringOrganization', ''),
        inside('hiringOrganization', meta('logo', 'https://klp.example/logo.png')),
      ]) {
        expect(read(whose)?.company).toBe('Kelpline');
      }
      const named = inside('hiringOrganization', meta('name', 'Northwind'));
      expect(read(named)?.company).toBe('Northwind');
    });

    it.each(['Harbour Pilot Job Details', 'Harbour Pilot | ', 'Harbour Pilot - Kelpline'])(
      'is nobody’s where the page is called “%s”',
      (title) => {
        const page = saps(WORDS).replace(/<title>.*<\/title>/, `<title>${title}</title>`);
        expect(jobOnPage(page)?.company).toBe('');
      },
    );

    it('is whose the page’s title says with nothing else before it', () => {
      const page = saps(WORDS).replace(/<title>.*<\/title>/, '<title>Pilot | Kelpline</title>');
      expect(jobOnPage(page)?.company).toBe('Kelpline');
    });

    it('is called what its marks say, where they do', () => {
      const page = saps(`<b itemprop="title">Night Pilot</b>${WORDS}`);
      expect(jobOnPage(page)?.listed.title).toBe('Night Pilot');
      const beside = `${saps(WORDS)}${marked(inLine('Haarlem, NL'))}`;
      expect(jobOnPage(beside)?.listed.title).toBe('Harbour Pilot');
    });

    it('is none where nothing says what it’s called, or that it’s a job', () => {
      expect(jobOnPage(saps(WORDS, ''))).toBeUndefined();
      // As it is once it's taken, or where search engines are to leave it out.
      const untyped = ' itemtype="http://schema.org/JobPosting"';
      expect(jobOnPage(saps(WORDS).replace(untyped, ''))).toBeUndefined();
      // Another maker's can be shared as a page about anything.
      expect(jobOnPage(saps(WORDS).replace('jobDisplayShell', 'shell'))).toBeUndefined();
    });
  });

  it('is none where a page marks only other things', () => {
    const page = marked(inLine('Haarlem, NL'));
    expect(jobOnPage(page.replace('JobPosting', 'Event'))).toBeUndefined();
    expect(jobOnPage(page.replace(/<h1>.*<\/h1>/, ''))).toBeUndefined();
  });
});
