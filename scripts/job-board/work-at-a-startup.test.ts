import { describe, expect, it } from 'vitest';
import { drawnFrom } from '../../src/boards/work-at-a-startup.fixture';
import { workedOut } from './collect';
import { siteOf, systemOf } from './systems';
import { workAtAStartup } from './work-at-a-startup';

/* Made-up startups, in the shape Work at a Startup's pages give them. */

const HOST = 'www.workatastartup.com';
const SITE = `${HOST}/northwind-freight`;
const { listAt, readList, names, postingAt, readPosting } = workAtAStartup;

const JOB = {
  ...{ id: 4021, title: 'Route Planner', location: 'Ystad, M, SE', jobType: 'Full-time' },
  descriptionHtml: '<p>We sail every night.</p>',
  ...{ skills: ['Sonar'], minExperience: '3+ years', sponsorsVisa: 'Will sponsor' },
  ...{ salaryRange: '$90K - $120K', equityRange: null, interviewProcessHtml: null },
};
const COMPANY = { name: 'Northwind Freight', slug: 'northwind-freight', description: 'Ferries' };

/** A job as it's read from its page. */
const posted = (job: object = {}) =>
  readPosting(drawnFrom({ job: { ...JOB, ...job }, company: COMPANY }));

describe('a company on Work at a Startup', () => {
  it('is a site there, by its name in its page’s address', () => {
    expect(systemOf(SITE)).toBe(workAtAStartup);
    expect(siteOf(HOST, 'northwind-freight')).toBe(SITE);
    expect(listAt(SITE, 1)).toBe(`https://${HOST}/companies/northwind-freight`);
    expect(listAt(`${HOST}/k&p`, 1)).toBe(`https://${HOST}/companies/k%26p`);
  });

  it('has each of its jobs by its number', () => {
    const jobs = [{ id: 4021, title: 'Route Planner' }, { id: 4022 }, { title: 'Diver' }, null];
    const open = { id: 4023, minExperience: 'Any (new grads ok)' };
    const list = readList(drawnFrom({ company: { ...COMPANY, jobs: [...jobs, open] } }));
    expect(list).toEqual([
      { page: '4021', said: '{"id":4021,"title":"Route Planner"}', company: 'Northwind Freight' },
      { page: '4022', said: '{"id":4022}', company: 'Northwind Freight' },
      // What's read of what it says is in it, so one read before that was is read again.
      { page: '4023', said: `${JSON.stringify(open)} for no years`, company: 'Northwind Freight' },
    ]);
    expect(postingAt?.(SITE, '4021')).toBe(`https://${HOST}/jobs/4021`);
    expect(readList(drawnFrom({ company: { ...COMPANY, jobs: [] } }))).toEqual([]);
    // Its front page, say, where a company's page has moved.
    expect(readList(drawnFrom({ hiringCompanies: [], jobs: [] }))).toBeUndefined();
    expect(readList('<p>Back soon</p>')).toBeUndefined();
  });

  it('is found on the pages that name it: the front page’s, and any other company’s', () => {
    const front = {
      hiringCompanies: [
        { name: 'Kelpline', path: '/companies/kelpline', logoUrl: null },
        // One in another shape takes none of the others with it.
        ...[{ name: 'Quiet Harbour' }, { path: '/companies/' }, { path: '/jobs/4021' }, null],
        { name: 'Harbour Ferries', path: '/companies/harbour-ferries', logoUrl: null },
      ],
      jobs: [{ id: 1, companySlug: 'pike-and-harrow' }, { id: 2 }],
    };
    expect(names?.from).toBe(`https://${HOST}/`);
    expect(names?.sitesIn(drawnFrom(front))).toEqual([
      `${HOST}/kelpline`,
      `${HOST}/harbour-ferries`,
      `${HOST}/pike-and-harrow`,
    ]);
    const page = { company: { ...COMPANY, jobs: [] }, otherCompanies: [{ slug: 'inkwell-maps' }] };
    expect(names?.sitesIn(drawnFrom(page))).toEqual([`${HOST}/inkwell-maps`]);
    expect(names?.sitesIn('<p>Back soon</p>')).toEqual([]);
  });
});

describe('a job on Work at a Startup, as it’s collected', () => {
  it('has what its page says of it, with its posting', () => {
    expect(posted()).toEqual({
      company: 'Northwind Freight',
      listed: {
        title: 'Route Planner',
        ...{ place: 'Ystad, Sweden', countries: ['SE'] },
        pay: { min: 90_000, max: 120_000, currency: 'USD', per: 'year' },
        posting: expect.arrayContaining([
          { markup: '<p>We sail every night.</p>' },
          expect.objectContaining({ under: ['Pay, visa and hours'] }),
        ]) as unknown,
      },
    });
  });

  it('asks for what its words do too, where they have no heading for that', () => {
    const words = '<p>You have 5 years at sea.</p><p>Fluent German is required.</p>';
    const asks = (job: object) => {
      const { listed, company = '' } = posted(job) ?? {};
      return listed && workedOut({ ...listed, job: '4021' }, company).asks;
    };
    for (const skills of [[], ['Sonar']]) {
      const any = { skills, minExperience: 'Any (new grads ok)' };
      expect(asks({ ...any, descriptionHtml: words })).toMatchObject({
        ...{ years: 5, languages: ['German'] },
      });
      expect(asks(any)).toMatchObject({ years: 0 });
    }
  });

  it('is none where its page has moved, or has no words of it', () => {
    expect(readPosting(drawnFrom({ hiringCompanies: [], jobs: [] }))).toBeUndefined();
    expect(readPosting('<p>Back soon</p>')).toBeUndefined();
    expect(posted({ descriptionHtml: '' })).toBeUndefined();
    expect(posted({ title: ' ' })).toBeUndefined();
  });

  it.each<[string | null, string[], string[] | undefined, remote?: true]>([
    ['Reno, NV, US', ['Reno, NV, US'], ['US']],
    ['Kelpwick, ON, CA', ['Kelpwick, ON, CA'], ['CA']],
    ['Pune, MH, IN', ['Pune, India'], ['IN']],
    // The code of a state can be a country's too: Erie isn't in Panama.
    ['Erie, PA', ['Erie, PA'], undefined],
    ['Ystad, SE', ['Ystad, Sweden'], ['SE']],
    ['MH, IN', ['India'], ['IN']],
    // A province of Canada's, and towns in California by their short names, one a state's code too.
    ['ON, CA', ['ON, CA'], ['CA']],
    ['SF, CA', ['SF, CA'], undefined],
    ['LA, CA', ['LA, CA'], undefined],
    ['CA, US', ['CA, US'], ['US']],
    ['SE', ['Sweden'], ['SE']],
    ['Norway', ['Norway'], ['NO']],
    // The state or the country.
    ['Georgia', ['Georgia'], undefined],
    ['Kelpwick', ['Kelpwick'], undefined],
    ['', [''], undefined],
    [null, [''], undefined],
    // A town twice, by its region's code and its name; and a country beside a town in it.
    ['Pune, MH, IN / Pune, Maharashtra, IN', ['Pune, India'], ['IN']],
    ['Reno, NV, US / Reno, Nevada, US', ['Reno, NV, US'], ['US']],
    // Its state's code is one of Australia's as well.
    ['Kelpwick, WA, US / Kelpwick, Washington, US', ['Kelpwick, WA, US'], ['US']],
    ['Kelpwick, ON, CA / Kelpwick, Ontario, CA', ['Kelpwick, ON, CA'], ['CA']],
    ['IN / Pune, MH, IN', ['Pune, India'], ['IN']],
    // Two towns of one name.
    ['Portland, OR, US / Portland, ME, US', ['Portland, OR, US', 'Portland, ME, US'], ['US']],
    ['Portland, OR / Portland, ME', ['Portland, OR', 'Portland, ME'], undefined],
    ['Reno, NV, US / Ystad, M, SE', ['Reno, NV, US', 'Ystad, Sweden'], ['US', 'SE']],
    [
      'Haarlem, NH, NL / Haarlem, WC, ZA',
      ['Haarlem, Netherlands', 'Haarlem, South Africa'],
      ['NL', 'ZA'],
    ],
    ['Remote', ['Remote'], undefined, true],
    ['Remote (US)', ['Remote (United States)'], ['US'], true],
    ['Remote (US; CA)', ['Remote (United States, Canada)'], ['US', 'CA'], true],
    ['Remote (Reno, NV, US; SE)', ['Remote (Reno, NV, US; Sweden)'], ['US', 'SE'], true],
    ['Remote (US; Reno, NV, US)', ['Remote (United States)'], ['US'], true],
    [
      'Remote (NO; SE; Reno, NV, US)',
      ['Remote (Norway; Sweden; Reno, NV, US)'],
      ['NO', 'SE', 'US'],
      true,
    ],
    ['US / Remote (US)', ['Remote (United States)'], ['US'], true],
    ['Reno, NV, US / Remote (US)', ['Reno, NV, US', 'Remote (United States)'], ['US']],
    ['Reno, NV, US / Remote', ['Reno, NV, US', 'Remote'], ['US']],
    [
      'Remote (Reno, NV, US; Ogden, UT, US; Boise, ID, US; Ystad, M, SE)',
      ['Remote (United States, Sweden)'],
      ['US', 'SE'],
      true,
    ],
  ])('is where its page says: “%s”', (location, places, countries, isRemote) => {
    const { listed } = posted({ location }) ?? {};
    expect(listed?.title).toBe(JOB.title);
    expect(listed?.places ?? [listed?.place]).toEqual(places);
    expect(listed?.countries).toEqual(countries);
    expect(listed?.workplace).toBe(isRemote && 'remote');
  });

  it.each([
    ['$90K - $120K', [90_000, 120_000, 'USD', 'year']],
    ['$100K', [100_000, 100_000, 'USD', 'year']],
    ['€3K - €7K EUR / monthly', [3000, 7000, 'EUR', 'month']],
    ['$25 / hourly', [25, 25, 'USD', 'hour']],
    ['$90K - $120K CAD', [90_000, 120_000, 'CAD', 'year']],
    ['₹1.5M - ₹2.5M', [1_500_000, 2_500_000, 'INR', 'year']],
    ['£55K - £70.5K', [55_000, 70_500, 'GBP', 'year']],
    // No year's pay, and not said what it's for.
    ['$3K - $5K', undefined],
    ['₹50K - ₹80K', undefined],
    ['Competitive', undefined],
    [null, undefined],
  ])('pays what its page says: “%s”', (salaryRange, pay) => {
    const { listed } = posted({ salaryRange }) ?? {};
    expect(listed?.title).toBe(JOB.title);
    const { min, max, currency, per } = listed?.pay ?? {};
    expect(min === undefined ? undefined : [min, max, currency, per]).toEqual(pay);
  });
});
