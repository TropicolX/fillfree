import { describe, expect, it } from 'vitest';
import { careerplug } from './careerplug';
import type { InList } from './systems';

/* Made-up jobs, in the shape CareerPlug's pages have them. */

const NORTHWIND = { '@type': 'Organization', name: 'Northwind Freight, LLC' };
const PEACHQUAY = { addressLocality: 'Peachquay', addressRegion: 'GA', postalCode: '30900' };
const where = (address: object) => ({
  jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', ...address } },
});
const job = (over: object = {}) => ({
  '@type': 'JobPosting',
  title: 'Harbour Pilot',
  description: 'Bring ships in.\nQualifications\n5 years at sea',
  datePosted: '2027-02-04T20:44:36+00:00',
  employmentType: 'PART_TIME',
  identifier: { '@type': 'PropertyValue', name: 'CareerPlug Job ID', value: '4401' },
  hiringOrganization: NORTHWIND,
  ...where({ ...PEACHQUAY, addressCountry: 'US' }),
  baseSalary: {
    '@type': 'MonetaryAmount',
    currency: 'USD',
    value: { '@type': 'QuantitativeValue', unitText: 'HOUR', minValue: '18.00', maxValue: '23.00' },
  },
  ...over,
});

/** The system as it is on one of its domains. */
function on(domain: string) {
  const system = careerplug.find((one) => one.domain === domain);
  if (system === undefined) throw new Error(`None on ${domain}`);
  return system;
}
const { listAt, readList, readPosting } = on('careerplug.com');

const BODY = '<body class="careers microsite  microsite-v2 ">';
const listOf = (...jobs: unknown[]) =>
  JSON.stringify({
    '@type': 'ItemList',
    itemListElement: jobs.map((item, i) => ({ '@type': 'ListItem', position: i + 1, item })),
  });
const page = (...scripts: string[]) =>
  scripts.map((one) => `<script type="application/ld+json">${one}</script>`).join('') + BODY;

describe('a list on CareerPlug', () => {
  it('has each job by where its page is, with its posting', () => {
    expect(readList(page(listOf(job())))).toEqual([
      { page: 'jobs/4401', said: expect.any(String) as string, posting: job() },
    ]);
  });

  it('has none where its page has none, and can’t be read where it’s some other page', () => {
    expect(readList(page())).toEqual([]);
    expect(readList(page('{"@type": "Organization"}', '{broken'))).toEqual([]);
    expect(readList(page('{"itemListElement": [{"name": "Careers"}]}'))).toEqual([]);
    expect(readList(page(`${listOf(job())},`))).toBeUndefined();
    expect(readList(page('{"itemListElement": "Harbour Pilot"}', listOf(job())))).toBeUndefined();
    expect(readList('<body class="login">')).toBeUndefined();
    expect(readList('')).toBeUndefined();
  });

  it('leaves out what has no page there', () => {
    const withId = (value: unknown) => job({ identifier: { value } });
    const pages = readList(page(listOf(withId('../4402'), withId(null), 7, withId('4403'))));
    expect(pages?.map((one: InList) => one.page)).toEqual(['jobs/4403']);
  });

  it('has one that can’t be read too, as the page is still a full one with it', () => {
    const nameless = job({ hiringOrganization: null });
    expect(readList(page(listOf(nameless)))).toHaveLength(1);
    expect(readPosting(nameless)).toBeUndefined();
    expect(readPosting(job({ jobLocation: null }))?.listed.title).toBe('Harbour Pilot');
  });

  it('says something else of a job once anything in it has changed', () => {
    const saidOf = (over?: object) => readList(page(listOf(job(over))))?.[0]?.said;
    expect(saidOf()).toBe(saidOf());
    expect(saidOf({ description: 'Steer.' })).not.toBe(saidOf());
  });

  it('starts at the careers page, and goes on in its pages of jobs', () => {
    const host = 'northwind.careerplug.com';
    expect(listAt(host, 1)).toBe(`https://${host}/account`);
    expect(listAt(host, 2)).toBe(`https://${host}/jobs?page=2`);
  });
});

describe('a posting on CareerPlug', () => {
  const read = (over?: object) => readPosting(job(over));
  const wordsOf = (over?: object) => JSON.stringify(read(over)?.listed.posting);

  it('is read by its data', () => {
    expect(read()).toMatchObject({
      company: 'Northwind Freight, LLC',
      listed: {
        title: 'Harbour Pilot',
        places: ['Peachquay, GA, United States'],
        countries: ['US'],
        pay: { currency: 'USD', min: 18, max: 23, per: 'hour' },
        postedAt: Date.parse('2027-02-04T20:44:36Z'),
      },
    });
    expect(wordsOf()).toContain('5 years at sea');
  });

  it('is by who the employer is, without which of its places, but with whose agent', () => {
    const by = (name: string) => job({ hiringOrganization: { name } });
    expect(readPosting(by('Quiet Harbour - Quay 4'))?.company).toBe('Quiet Harbour');
    const agent = by('Alex Rivera - Kelp & Line Agent');
    expect(on('sfagentjobs.com').readPosting(agent)?.company).toBe(
      'Alex Rivera - Kelp & Line Agent',
    );
    expect(on('r365hire.com').readPosting(agent)?.company).toBe('Alex Rivera');
    for (const domain of ['careerplug.com', 'sfagentjobs.com']) {
      expect(on(domain).readPosting(by('N/A'))).toMatchObject({ company: undefined });
    }
  });

  it('is open to where a remote one is done from', () => {
    const remote = {
      jobLocation: undefined,
      jobLocationType: 'TELECOMMUTE',
      applicationLocationRequirement: { '@type': 'Country', name: 'USA' },
    };
    expect(read(remote)?.listed).toMatchObject({ countries: ['US'], workplace: 'remote' });
    const { applicationLocationRequirement: _none, ...anywhere } = remote;
    expect(read(anywhere)?.listed.countries).toBeUndefined();
  });

  it('has what its employer’s template left blank', () => {
    const left =
      '{{ account.name }} needs a {{job.name}} at {{ job.location.street }} ' +
      '{{ job.location.city }}, {{ job.location.state }} {{ job.location.zip }}, by {{ the quay }}.';
    expect(wordsOf({ description: left })).toContain(
      'Northwind Freight, LLC needs a Harbour Pilot at  Peachquay, GA 30900, by {{ the quay }}.',
    );
    const nowhere = { description: left, jobLocation: undefined };
    expect(wordsOf(nowhere)).toContain('needs a Harbour Pilot at  ,  , by {{ the quay }}.');
  });

  it('is nothing where it can’t be read', () => {
    expect(read({ title: undefined })).toBeUndefined();
    expect(read({ title: '' })).toBeUndefined();
    expect(readPosting('')).toBeUndefined();
  });
});
