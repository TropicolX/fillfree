import { describe, expect, it } from 'vitest';
import { paylocity } from './paylocity';

/* Made-up employers, on pages in the shape of Paylocity's. */

const ID = '4f0e8a52-0c1d-4b7e-9a36-1d2c3b4a5e6f';
const SITE = `recruiting.paylocity.com/${ID}`;
const PAGE = `recruiting/jobs/Details/4402/${ID}`;

const TOWN = { City: 'Ogden', State: 'UT', Zip: '84401', Country: 'USA' };
const job = (over: object = {}) => ({
  JobId: 4402,
  JobTitle: 'Harbour Pilot',
  LocationName: 'The old quay',
  ShouldDisplayLocation: true,
  PublishedDate: '2027-02-10T09:00:00-06:00',
  Description: '',
  IsInternal: false,
  JobLocation: TOWN,
  IsRemote: false,
  ...over,
});
const drawnFrom = (data: string) =>
  `<html><script>window.pageData = ${data};</script><script>start({});</script></html>`;
const list = (jobs: unknown[], over: object = {}) =>
  drawnFrom(
    JSON.stringify({ ModuleTitle: 'Northwind Freight', LogoHref: null, Jobs: jobs, ...over }),
  );
const GONE = '<div class="badjob"><h1>Job Not Found</h1></div>';

const inList = (over?: object) => paylocity.readList(list([job(over)]), SITE)?.[0];
const placeOf = (over: object) => inList(over)?.listed?.place;

describe('a list on Paylocity', () => {
  it('has each job by where its page is, with what it says of the job', () => {
    expect(paylocity.readList(list([job()]), SITE)).toEqual([
      {
        page: PAGE,
        said: '["Harbour Pilot","Ogden, UT",null]',
        listed: {
          title: 'Harbour Pilot',
          place: 'Ogden, UT',
          countries: ['US'],
          postedAt: Date.parse('2027-02-10T15:00:00Z'),
        },
      },
    ]);
    expect(paylocity.readList(list([]), SITE)).toEqual([]);
  });

  it('is none where it’s in another shape', () => {
    expect(paylocity.readList('<html>Back soon</html>', SITE)).toBeUndefined();
    expect(paylocity.readList(drawnFrom('{"Jobs": [}'), SITE)).toBeUndefined();
    expect(paylocity.readList(list([], { Jobs: null }), SITE)).toBeUndefined();
  });

  it('leaves out what isn’t a job, or is for its employer’s own people', () => {
    const jobs = ['nothing', job({ JobTitle: ' ' }), job({ IsInternal: true }), job({ JobId: 7 })];
    expect(paylocity.readList(list(jobs), SITE)?.map(({ page }) => page)).toEqual([
      `recruiting/jobs/Details/7/${ID}`,
    ]);
  });

  it('says where a job is by its town, or by what its employer calls the place', () => {
    expect(placeOf({ JobLocation: { ...TOWN, City: 'Ogden ' } })).toBe('Ogden, UT');
    expect(placeOf({ JobLocation: { ...TOWN, State: null } })).toBe('Ogden');
    expect(placeOf({ JobLocation: { ...TOWN, City: ' ' } })).toBe('The old quay');
    expect(placeOf({ JobLocation: null })).toBe('The old quay');
    expect(placeOf({ JobLocation: null, LocationName: null })).toBe('');
  });

  it('says nothing of a place its employer doesn’t show', () => {
    expect(placeOf({ ShouldDisplayLocation: false })).toBe('');
    expect(placeOf({ ShouldDisplayLocation: null })).toBe('Ogden, UT');
  });

  it('has a job’s country, where that’s one that’s known', () => {
    const inCountry = (Country: string | null) =>
      inList({ JobLocation: { ...TOWN, Country } })?.listed?.countries;
    expect(inCountry('Sweden')).toEqual(['SE']);
    expect(inCountry('Kelpland')).toBeUndefined();
    expect(inCountry(null)).toBeUndefined();
  });

  it('says that a job is done remotely, and what it says of it is then something else', () => {
    const remote = inList({ IsRemote: true });
    expect(remote?.listed?.workplace).toBe('remote');
    expect(remote?.said).not.toBe(inList()?.said);
    expect(inList({ PublishedDate: '2027-02-11T09:00:00Z' })?.said).toBe(inList()?.said);
  });

  it('is where its employer’s own address says', () => {
    expect(paylocity.listAt(SITE, 1)).toBe(
      `https://recruiting.paylocity.com/recruiting/jobs/All/${ID}`,
    );
  });

  it('has its employer’s website, where that’s an address', () => {
    const websiteOf = (LogoHref: unknown) => paylocity.websiteOn?.(list([], { LogoHref }));
    expect(websiteOf('https://northwind.example/careers')).toBe(
      'https://northwind.example/careers',
    );
    expect(websiteOf('www.northwind.example')).toBe('https://www.northwind.example/');
    for (const none of [null, '', '/careers']) expect(websiteOf(none)).toBeUndefined();
  });
});

describe('who a list on Paylocity is of', () => {
  const nameOf = (ModuleTitle: unknown) => paylocity.companyOn?.(list([job()], { ModuleTitle }));

  it.each([
    ['Northwind Freight ', 'Northwind Freight'],
    ['Northwind Job Openings', 'Northwind'],
    ['Northwind Freight Career Opportunities', 'Northwind Freight'],
    ['Northwind Jobs', 'Northwind'],
    ['Northwind - Job Openings', 'Northwind'],
    ['Northwind | Jobs', 'Northwind'],
    ['Northwind Careers', 'Northwind'],
    ['All Hands Ferries', 'All Hands Ferries'],
    ['Open Water Jobs', 'Open Water'],
    ['Harbour Opportunities', 'Harbour Opportunities'],
  ])('is the employer it’s named for: %s', (title, name) => {
    expect(nameOf(title)).toBe(name);
    expect(paylocity.whoseElse?.(list([job()], { ModuleTitle: title }))).toBeUndefined();
  });

  it.each([
    'All Jobs ',
    'Current Job Openings',
    'Our Careers',
    'Job Openings - Harbour',
    'All Jobs | Harbour',
    'Our Careers - Harbour',
    'Career Opportunities',
    'Current Employment Openings',
    'All Open Positions',
    'Default',
    'DO NOT USE - Harbour',
    '',
    7,
  ])('is nobody where it’s named for none: %s', (title) => {
    expect(nameOf(title)).toBeUndefined();
    expect(paylocity.whoseElse?.(list([job()], { ModuleTitle: title }))).toBe('gone');
  });

  it('is nobody any more once it’s gone', () => {
    expect(paylocity.whoseElse?.(GONE)).toBe('gone');
    expect(paylocity.whoseElse?.('<html>Back soon</html>')).toBeUndefined();
  });
});

const PARTS =
  '<div class="job-listing-header">Description</div> <div><p>We sail every night.</p></div>' +
  '<div class="job-listing-header">Requirements</div> <div><ul><li>5 years at sea</li></ul></div>' +
  '</div> <div class="preview-bottom-apply-btn"> <a href="#">Apply</a></div>';
const DATA = {
  '@type': 'JobPosting',
  title: 'Harbour Pilot',
  hiringOrganization: { name: 'NORTHWIND FREIGHT LLC' },
  baseSalary: {
    '@type': 'MonetaryAmount',
    currency: 'USD',
    value: { '@type': 'QuantitativeValue', minValue: 30, maxValue: 34, unitText: 'HOUR' },
  },
};
const way = (id: string, name: string) =>
  `<a href="https://recruiting.paylocity.com/recruiting/jobs/All/${id}/x" class="breadcrumb-link" title="x">${name}</a>`;
const posting = ({ parts = PARTS, data = '', ways = way(ID, 'All Jobs') } = {}) =>
  `<html>${ways}<script type="application/ld+json">${data}</script>${parts}</html>`;
const read = (page: string) => paylocity.readPosting(page, inList());

describe('a posting on Paylocity', () => {
  it('adds what its page says to what its list does', () => {
    expect(read(posting({ data: JSON.stringify(DATA) }))).toEqual({
      listed: {
        ...inList()?.listed,
        pay: { min: 30, max: 34, currency: 'USD', per: 'hour' },
        posting: [
          { under: ['Description'], markup: ' <div><p>We sail every night.</p></div>' },
          {
            under: ['Requirements'],
            markup: ' <div><ul><li>5 years at sea</li></ul></div></div> ',
          },
        ],
      },
      company: undefined,
    });
  });

  it('is what its list says where its page has no more', () => {
    expect(read(posting({ parts: '' }))?.listed).toEqual(inList()?.listed);
  });

  it('is none once the job is gone', () => {
    expect(read(GONE)).toBeUndefined();
    expect(paylocity.readPosting(posting())).toBeUndefined();
  });

  it('is of the company in its group that it’s with', () => {
    const its = (name: string) => way(ID, 'All Jobs') + way(ID.replace('4', '5'), name);
    expect(read(posting({ ways: its('Harbour &amp; Sons') }))?.company).toBe('Harbour & Sons');
    expect(read(posting({ ways: its('Kelpline Jobs') }))?.company).toBe('Kelpline');
    const back = way(ID, 'View All Jobs').replace('breadcrumb-link', 'back');
    expect(read(posting({ ways: way(ID, 'All Jobs') + back }))?.company).toBeUndefined();
  });

  it('is where its list says', () => {
    expect(paylocity.postingAt?.(SITE, PAGE)).toBe(`https://recruiting.paylocity.com/${PAGE}`);
    const onAnother = PAGE.replace(ID, ID.replace('4', '5'));
    expect(paylocity.jobOn?.(PAGE)).toBe('recruiting.paylocity.com/4402');
    expect(paylocity.jobOn?.(onAnother)).toBe('recruiting.paylocity.com/4402');
  });
});

it.each([
  [`recruiting/jobs/All/${ID}/Northwind-Freight`, ID],
  [`Recruiting/Jobs/All/${ID.toUpperCase()}`, ID],
  [PAGE, ID],
  ['recruiting/jobs/Details/4402/Northwind-Freight/Ogden', undefined],
  [`recruiting/jobs/All/${ID}7`, undefined],
])('finds an employer on Paylocity by its list in an address: %s', (path, name) => {
  expect(paylocity.nameIn?.(path)).toBe(name);
});
