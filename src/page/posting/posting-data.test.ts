import { describe, expect, it } from 'vitest';
import { postingIn, siteNameIn } from './posting-data';

const script = (data: unknown) => JSON.stringify(data);

const POSTING = {
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Second Officer, Coastal Fleet',
  hiringOrganization: { '@type': 'Organization', name: 'Harbour Ferries' },
  jobLocation: {
    '@type': 'Place',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Rotterdam',
      addressRegion: 'South Holland',
      addressCountry: 'NL',
    },
  },
  baseSalary: {
    '@type': 'MonetaryAmount',
    currency: 'EUR',
    value: { '@type': 'QuantitativeValue', minValue: 60000, maxValue: 70000, unitText: 'YEAR' },
  },
  datePosted: '2026-12-01',
  description: '<p>Keep the night watch.</p><ul><li>Two weeks on, two off</li></ul>',
};

describe('a posting in a page’s data', () => {
  it('gives its title, company, place, pay, day and description', () => {
    expect(postingIn([script(POSTING)])).toEqual({
      title: 'Second Officer, Coastal Fleet',
      company: 'Harbour Ferries',
      place: 'Rotterdam, South Holland, Netherlands',
      places: [{ words: 'Rotterdam, South Holland, Netherlands', country: 'NL' }],
      from: [],
      facts: {
        postedAt: Date.parse('2026-12-01'),
        pay: { currency: 'EUR', min: 60000, max: 70000, per: 'year' },
      },
      description: '<p>Keep the night watch.</p><ul><li>Two weeks on, two off</li></ul>',
    });
  });

  it.each([
    ['https://files.example/logo.png'],
    [['https://files.example/logo.png', 'https://files.example/other.png']],
    [{ '@type': 'ImageObject', url: 'https://files.example/logo.png' }],
    [{ '@type': 'ImageObject', contentUrl: 'https://files.example/logo.png' }],
    [{ '@id': '#logo' }],
    // One that says its address itself, under a name of its own.
    [{ '@type': 'ImageObject', '@id': '#other', url: 'https://files.example/logo.png' }],
  ])('gives where its company’s logo is, however that’s said: %j', (logo) => {
    const posting = { ...POSTING, hiringOrganization: { name: 'Harbour Ferries', logo } };
    const picture = {
      '@type': 'ImageObject',
      '@id': '#logo',
      url: 'https://files.example/logo.png',
    };
    const data = { '@context': 'https://schema.org', '@graph': [picture, posting] };
    expect(postingIn([script(data)])?.logo).toBe('https://files.example/logo.png');
  });

  it('finds it in a graph, by a type’s full address, its company named by its id', () => {
    const data = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'Organization', '@id': '#employer', name: 'Northwind Freight' },
        {
          '@type': ['https://schema.org/JobPosting'],
          title: 'Fleet Planner',
          hiringOrganization: { '@id': '#employer' },
        },
      ],
    };

    expect(postingIn([script(data)])).toMatchObject({
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      place: '',
      description: '',
    });
  });

  it('reads one whose words hold line breaks and tabs as they were typed', () => {
    const typed = 'Keep the night watch.\n\nTwo weeks on,\ttwo off: "\\o/"';
    const data = script({ ...POSTING, description: 'TYPED' })
      .replaceAll(',', ',\n\t')
      .replace('TYPED', () => typed.replaceAll('\\', '\\\\').replaceAll('"', '\\"'));

    expect(() => JSON.parse(data) as unknown).toThrow('control character');
    expect(postingIn([data])).toMatchObject({
      title: 'Second Officer, Coastal Fleet',
      description: typed,
    });
  });

  it('leaves an escape as it is, and out a backslash that only carries a line on', () => {
    const data = script(POSTING).replace(
      '<p>Keep the night watch.</p>',
      '<p>Keep \\\nthe\\u0020night \\\\\n\\"watch\\".</p>',
    );

    expect(postingIn([data])?.description).toBe(
      '<p>Keep \nthe night \\\n"watch".</p><ul><li>Two weeks on, two off</li></ul>',
    );
  });

  it('gives up at once on one cut short, however many quotes it has', () => {
    const cut = `{"@type":"JobPosting","description":"${'\\"Aye\\", '.repeat(100_000)}`;
    const start = performance.now();
    expect(postingIn([cut])).toBeUndefined();
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('finds it as a page’s main entity', () => {
    const data = { '@type': 'WebPage', mainEntity: { ...POSTING, title: 'Deck Cadet' } };

    expect(postingIn([script(data)])?.title).toBe('Deck Cadet');
  });

  it('says where a remote one may be worked from, and that it’s remote', () => {
    const { jobLocation: _place, ...rest } = POSTING;
    const data = {
      ...rest,
      jobLocationType: 'TELECOMMUTE',
      applicantLocationRequirements: [
        { '@type': 'Country', name: 'United Kingdom' },
        { '@type': 'Country', name: 'IE' },
      ],
    };

    const posting = postingIn([script(data)]);
    expect(posting?.place).toBe('Remote (United Kingdom, Ireland)');
    expect(posting?.facts.workplace).toBe('remote');
  });

  it.each([
    ['Haarlem', 'North Holland', 'NL', 'Haarlem, North Holland, Netherlands'],
    // As a list, one or more.
    [['Pellworth'], ['Kent', 'Surrey'], ['GB'], 'Pellworth, Kent, Surrey, United Kingdom'],
    // The same thing said twice, in any spelling of it.
    ['Föhrhafen, Germany', 'Fohrhafen', 'Germany', 'Föhrhafen, Germany'],
    ['Pellworth, USA', 'pellworth', 'US', 'Pellworth, United States'],
    ['Singapore', '', 'Singapore', 'Singapore'],
    ['Pellworth', 'Kelp County,SE', 'Sweden', 'Pellworth, Kelp County, Sweden'],
    ['Pellworth', 'CA', 'US', 'Pellworth, CA, United States'],
    ['Pellworth', 'England', 'GB', 'Pellworth, England, United Kingdom'],
    // Nothing said.
    ['Kelpwick', 'UN SPECIFIED', 'EGYPT', 'Kelpwick, Egypt'],
    [',,', '-', 'CA', 'Canada'],
    ['Kelpwick,', '10117', '', 'Kelpwick'],
    ['N/A', '', '', 'Head Office'],
    ['N/A', 'null', 'N/A', 'Head Office'],
    ['Peachquay, Kelpwick', 'None', 'None', 'Peachquay, Kelpwick'],
    ['None', 'None', 'Norway', 'Norway'],
    ['Nonesuch', '', '', 'Nonesuch'],
    ['Kelpwick', '', 'UN SPECIFIED', 'Kelpwick'],
    ['Kelpwick', '', ['-', 'NL'], 'Kelpwick, Netherlands'],
    // Written in capitals.
    ['CITY OF PELLWORTH', 'KENT', 'UK', 'City of Pellworth, Kent, United Kingdom'],
    ['SAINT-KELPWICK 2E', 'L’ÎLE', 'FRANCE', 'Saint-Kelpwick 2e, L’Île, France'],
    ["O'KELP", "KELP D'OR", "CÔTE D'IVOIRE", "O'Kelp, Kelp d'Or, Côte d'Ivoire"],
    ["KELP'S LYNN", "'S-KELPWICK", '', "Kelp's Lynn, 's-Kelpwick"],
    ["KE'LP", "SANT'KELP", '', "Ke'lp, Sant'Kelp"],
    ['İNKUM', 'KELPİR', 'Turkey', 'İnkum, Kelpir, Turkey'],
    ['NEW KELPWICK TX', 'NSW', '', 'New Kelpwick TX, NSW'],
    ['KELPWICK NSW 2001', 'SANTA KE', '', 'Kelpwick NSW 2001, Santa Ke'],
    ['KELPWICK LA MAR', 'KELPWICK (US)', '', 'Kelpwick La Mar, Kelpwick (US)'],
    ['KELPWICK KP1A 2BC', 'KELPWICK ON K5P 2T6', '', 'Kelpwick KP1A 2BC, Kelpwick ON K5P 2T6'],
    ['KELP KP1', '1012 AB KELP', '', 'Kelp KP1, 1012 AB Kelp'],
    ['KELP 1012AB', 'KELP 69003', '', 'Kelp 1012AB, Kelp 69003'],
    ['1010 KELP', '12 HIGH ST', '', '1010 Kelp, 12 High St'],
    ['UK - KELPWICK', 'US-REMOTE', '', 'UK - Kelpwick, US-Remote'],
    ['UK/NORWAY', 'REMOTE IN EMEA', '', 'UK/Norway, Remote In EMEA'],
    ['TX - KELPWICK', 'KELPWICK - TX - SOUTH', '', 'TX - Kelpwick, Kelpwick - TX - South'],
    ['TX/NSW/LA', 'REMOTE-TX', '', 'TX/NSW/LA, Remote-TX'],
    ['KELPWICK (KW)', 'KELPWICK - KW', '', 'Kelpwick (KW), Kelpwick - KW'],
    ['KELPWICK/KW', 'KELPWICK (KW/SM)', '', 'Kelpwick/KW, Kelpwick (KW/SM)'],
    ['LA KELP', 'SAINT-LA-KELP', '', 'La Kelp, Saint-la-Kelp'],
    ['KELPWICK TX USA', 'TX 78701', '', 'Kelpwick TX USA, TX 78701'],
    ['KELP-UPON-SEA', 'KELP-LÈS-MER', '', 'Kelp-upon-Sea, Kelp-lès-Mer'],
    ['KELPWICK', 'DE-BY', 'DEU', 'Kelpwick, DE-BY, Germany'],
    ['KP1 2AB', 'EMEA', '', 'KP1 2AB, EMEA'],
    ['1012 KELPWICK', 'Non spécifié', '', '1012 Kelpwick'],
    ['THE HOOK', 'KELP UPON', '', 'The Hook, Kelp Upon'],
    ['KELPWICK', '', 'KOREA, REPUBLIC OF', 'Kelpwick, Korea, Republic of'],
    ['KELPWICK', '', 'IRAN (ISLAMIC REPUBLIC OF)', 'Kelpwick, Iran (Islamic Republic of)'],
    ['KELPWICK', '', 'CONGO, REPUBLIC OF THE', 'Kelpwick, Congo, Republic of the'],
    ['McKelpwick, near Leith', '', '', 'McKelpwick, near Leith'],
  ])('writes a place in %j, %j, %j as “%s”', (locality, region, country, said) => {
    const jobLocation = {
      name: 'HEAD OFFICE',
      address: { addressLocality: locality, addressRegion: region, addressCountry: country },
    };
    expect(postingIn([script({ ...POSTING, jobLocation })])?.place).toBe(said);
  });

  it.each([
    ['N/A', 'Head office', 'Head office'],
    ['Kelpwick', 'Head office', 'Kelpwick'],
    ['-', 'null', ''],
    ['HARBOUR HOUSE, NSW ,UK', '', 'Harbour House, NSW, UK'],
    ['KELPWICK, UN SPECIFIED,, EGYPT', '', 'Kelpwick, Egypt'],
    ['Kelpwick, None, Norway', '', 'Kelpwick, Norway'],
    ['Föhrhafen, 12, Fohrhafen, USA, United States', '', 'Föhrhafen, 12, Fohrhafen, USA'],
    ['', 'HEAD OFFICE,PELLWORTH', 'Head Office, Pellworth'],
  ])('names a place with %j for an address and %j for a name “%s”', (address, name, said) => {
    const places = said === '' ? [] : [{ words: said, country: '' }];
    const posting = postingIn([script({ ...POSTING, jobLocation: { name, address } })]);
    expect(posting).toMatchObject({ place: said, places });
  });

  it.each([
    ...'am an and de der of sur the upon'.split(' ').map((word) => `Kelp ${word} Mar`),
    ...'au aux de du des en la le les lès on sous sur the upon'
      .split(' ')
      .map((word) => `Kelp-${word}-Mar`),
    ...'UAE UK US USA APAC EMEA LATAM DACH CABA CDMX PACA'
      .split(' ')
      .map((code) => `${code} Kelpwick 12`),
    'Kelpwick (NSW)',
    'Kelpwick TX (Remote)',
    'US-TX-Kelpwick',
    'Kelpwick-Tx-Mar',
    ...['Kelpwick TX', 'Kelpwick NSW'].flatMap((town) => [`${town} Australia`, `${town} Canada`]),
    ...'de El La Le St'.split(' ').map((word) => `7100 ${word} Kelpière`),
    'Kelpwick K5P2T6',
    'Kelpwick KP1A2BC',
    "Kelp-d'Oise",
    "Kelp Dell'Adige",
    'Kelpuk',
  ])('writes “%s” so from capitals', (said) => {
    const jobLocation = said.toUpperCase();
    expect(postingIn([script({ ...POSTING, jobLocation })])?.place).toBe(said);
  });

  it('passes over a place that says nothing beside one that does', () => {
    const jobLocation = [
      'N/A',
      '42',
      { name: 'null', address: { addressLocality: '-' } },
      'KELPWICK',
    ];
    expect(postingIn([script({ ...POSTING, jobLocation })])).toMatchObject({
      place: 'Kelpwick',
      places: [{ words: 'Kelpwick', country: '' }],
    });
  });

  it('takes a remote job’s countries as any other’s, and none for what says nothing', () => {
    const state = (name: string) => ({ '@type': 'State', name });
    const from = ['DEU', 'N/A', state('Unspecified'), state('42'), state('NEW YORK'), 'NORWAY'];
    const remote = { jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: from };
    expect(postingIn([script({ ...POSTING, jobLocation: [], ...remote })])).toMatchObject({
      place: 'Remote (Germany, New York, Norway)',
      from: [
        { words: 'Germany', country: 'DE' },
        { words: 'New York', country: 'US' },
        { words: 'Norway', country: 'NORWAY' },
      ],
    });
  });

  it.each([
    ['N/A', ''],
    ['Undefined', ''],
    ['42', '42'],
  ])('is of %j as “%s”', (name, company) => {
    const posting = { ...POSTING, hiringOrganization: { name } };
    expect(postingIn([script(posting)])?.company).toBe(company);
  });

  it('names five places at most, counting the rest', () => {
    const towns = ['Rotterdam', 'Antwerp', 'Hamburg', 'Gdańsk', 'Bilbao', 'Genoa', 'Piraeus'];
    const data = {
      ...POSTING,
      jobLocation: towns.map((town) => ({ '@type': 'Place', address: { addressLocality: town } })),
    };

    expect(postingIn([script(data)])?.place).toBe(
      'Rotterdam; Antwerp; Hamburg; Gdańsk; Bilbao; and 2 more',
    );
  });

  it('reads pay written as text, one amount, or its currency on the posting', () => {
    const pay = (baseSalary: unknown, more: object = {}) =>
      postingIn([script({ ...POSTING, baseSalary, ...more })])?.facts.pay;

    expect(
      pay({
        currency: 'GBP',
        value: { minValue: '42,000', maxValue: '48,500.50', unitText: 'YEAR' },
      }),
    ).toEqual({ currency: 'GBP', min: 42000, max: 48500.5, per: 'year' });
    expect(pay({ currency: 'USD', value: { value: 31, unitText: 'HOUR' } })).toEqual({
      currency: 'USD',
      min: 31,
      max: 31,
      per: 'hour',
    });
    expect(pay({ value: { value: 5200, unitText: 'MONTH' } }, { salaryCurrency: 'eur' })).toEqual({
      currency: 'EUR',
      min: 5200,
      max: 5200,
      per: 'month',
    });
  });

  it('leaves out pay it can’t be sure of, and keeps the posting', () => {
    const pay = (baseSalary: unknown) => postingIn([script({ ...POSTING, baseSalary })])?.facts.pay;

    // No span: a year's or an hour's?
    expect(pay({ currency: 'EUR', value: { minValue: 60000, maxValue: 70000 } })).toBeUndefined();
    expect(
      pay({ currency: 'EUR', value: { minValue: 70000, maxValue: 60000, unitText: 'YEAR' } }),
    ).toBeUndefined();
    expect(pay({ currency: 'euros', value: { value: 60000, unitText: 'YEAR' } })).toBeUndefined();
    expect(pay('60k')).toBeUndefined();
    expect(postingIn([script({ ...POSTING, baseSalary: '60k' })])?.title).toBe(
      'Second Officer, Coastal Fleet',
    );
  });

  it('reads character references, and makes runs of spaces one', () => {
    const data = {
      ...POSTING,
      title: '  Deck &amp; Engine\n Rating &#8211; Night&#x2019;s  watch ',
    };

    expect(postingIn([script(data)])?.title).toBe('Deck & Engine Rating – Night’s watch');
  });

  it('skips data that isn’t JSON, and a posting with no title, for the next one', () => {
    expect(
      postingIn([
        '{ not json',
        script({ ...POSTING, title: ' ' }),
        script({ ...POSTING, title: 'Bosun' }),
      ])?.title,
    ).toBe('Bosun');
  });

  it('is none where the data names no posting', () => {
    expect(postingIn([])).toBeUndefined();
    expect(
      postingIn([script({ '@type': 'Organization', name: 'Harbour Ferries' })]),
    ).toBeUndefined();
    expect(postingIn([script(null), script(['text'])])).toBeUndefined();
  });
});

describe('a site’s name in its data', () => {
  it('is its organization’s, before its web site’s', () => {
    const data = [
      { '@type': 'WebSite', name: 'Harbour Ferries Careers' },
      { '@type': 'Organization', name: 'Harbour Ferries' },
    ];

    expect(siteNameIn([script(data)])).toBe('Harbour Ferries');
    expect(siteNameIn([script(data[0])])).toBe('Harbour Ferries Careers');
  });

  it('is none where the data names neither', () => {
    expect(siteNameIn([script(POSTING), '{ not json'])).toBe('');
  });
});
