import { describe, expect, it } from 'vitest';
import { systemOf } from './systems';
import { zohorecruit } from './zohorecruit';

/* Made-up jobs, in the shape Zoho Recruit's pages have them. */

const HOST = 'northwindfreight.zohorecruit.com';
const system = zohorecruit.find((one) => one.domain === 'zohorecruit.com');
if (system === undefined) throw new Error('None on zohorecruit.com');
const { listAt, whoseElse, readList, postingAt, readPosting } = system;

const job = (over: object = {}) => ({
  id: '4401',
  Posting_Title: 'Harbour Pilot',
  Publish: true,
  Is_Locked: false,
  City: 'Ystad',
  State: null,
  Country: 'Sweden',
  Remote_Job: false,
  Date_Opened: '2027-02-04',
  Job_Description: 'Bring ships in. 5 years at sea & a “steady” hand',
  ...over,
});

const inField = (words: string) =>
  words.replaceAll('&', '&amp;').replaceAll('"', '&#34;').replaceAll('<', '&lt;');
const field = (value: string, id = 'jobs') => `<input type="hidden" value="${value}" id="${id}">`;
/** What a page says of whose its site is. */
const whose = (over: object = {}) => {
  const org_info = { company_name: 'Northwind Freight', type: 'internal', ...over };
  return field(inField(JSON.stringify({ is_system: true, org_info })), 'meta');
};
/** A careers page. */
const page = (...jobs: unknown[]) => whose() + field(inField(JSON.stringify(jobs)));
/** A job's own page. */
const own = (over: object = {}) => {
  const data = JSON.stringify([job(over)]);
  const escaped = data
    .replaceAll('\\', '\\\\')
    .replace(/["'<&]/g, (one) => `\\x${one.charCodeAt(0).toString(16)}`)
    .replaceAll('/', '\\/')
    .replaceAll('-', '\\-');
  return `<script>var page = 1;\nvar jobs = JSON.parse('${escaped}');\nvar id = '7';</script>`;
};

describe('a list on Zoho Recruit', () => {
  it('has each open job by where its page is, with its posting where that’s whole', () => {
    const cut = 'Bring ships in, and take them...';
    const jobs = [
      job(),
      job({ id: '4402', Job_Description: cut }),
      job({ id: '4403', Job_Description: undefined }),
      job({ id: '4404', Job_Description: null }),
      // Filled, but kept on show.
      job({ id: '4405', Publish: false, Is_Locked: true, Keep_on_Career_Site: true }),
      job({ id: '4406', Is_Locked: true }),
      job({ id: '4408', Publish: false }),
      job({ id: '../4407' }),
      'Diver',
    ];
    const read = readList(page(...jobs));
    expect(read?.map((one) => [one.page, one.posting !== undefined])).toEqual([
      ['jobs/Careers/4401', true],
      ['jobs/Careers/4402', false],
      ['jobs/Careers/4403', false],
      ['jobs/Careers/4404', false],
    ]);
    expect(postingAt?.(HOST, 'jobs/Careers/4402')).toBe(`https://${HOST}/jobs/Careers/4402`);
    expect(listAt(HOST, 1)).toBe(`https://${HOST}/careers`);
    expect(system).toMatchObject({ listIs: 'page', postingIs: 'page' });
  });

  it('says something else of a job once anything in it has changed, or its employer’s name', () => {
    const saidOf = (over?: object, its?: object) => {
      const [first] = readList(whose(its) + field(inField(JSON.stringify([job(over)])))) ?? [];
      return first?.said;
    };
    expect(saidOf()).toBe(saidOf());
    expect(saidOf({ Industry: 'Shipping' })).not.toBe(saidOf());
    expect(saidOf({}, { company_name: 'Northwind Group' })).not.toBe(saidOf());
    // What else is said of the employer isn't kept with a job.
    expect(saidOf({}, { website: 'https://northwind.example' })).toBe(saidOf());
  });

  it('can have none, and can’t be read where it’s some other page', () => {
    expect(readList(page())).toEqual([]);
    expect(readList(whose())).toBeUndefined();
    expect(readList(field('[{'))).toBeUndefined();
    expect(readList(field('{}'))).toBeUndefined();
  });

  it('isn’t an employer’s where the site is gone, or in the edition for agencies', () => {
    const [ours, theirs] = [whose(), whose({ type: 'staffing' })];
    expect([ours, theirs].map((said) => whoseElse?.(said + page(job())))).toEqual([
      undefined,
      'agency',
    ]);
    expect(whoseElse?.('<html><title>Page does not exist</title></html>')).toBe('gone');
    expect(whoseElse?.('<title>Careers</title>')).toBeUndefined();
  });
});

describe('a posting on Zoho Recruit', () => {
  const read = (over?: object) => readPosting(job(over))?.listed;

  it('is read from its list', () => {
    expect(read()).toMatchObject({
      title: 'Harbour Pilot',
      places: ['Ystad, Sweden'],
      countries: ['SE'],
      postedAt: Date.parse('2027-02-04'),
    });
    expect(JSON.stringify(read()?.posting)).toContain('5 years at sea & a “steady” hand');
  });

  it('is read from its own page, where its words have their markup', () => {
    const Job_Description = "<p>Bring ships in.</p>\n<p>The harbour's “own” \\ 5/6</p>";
    const listed = readPosting(own({ Job_Description }))?.listed;
    expect(listed).toMatchObject({ title: 'Harbour Pilot', places: ['Ystad, Sweden'] });
    expect(listed?.posting?.[0]?.markup).toBe(Job_Description);
    expect(readPosting(own({ Is_Locked: true }))).toBeUndefined();
    expect(readPosting('<title>Page does not exist</title>')).toBeUndefined();
  });

  it('is remote where it says so, from its country where it has one', () => {
    expect(read({ Remote_Job: true, City: null })).toMatchObject({
      workplace: 'remote',
      places: ['Remote (Sweden)'],
      countries: ['SE'],
    });
    const anywhere = read({ Remote_Job: true, City: null, Country: null });
    expect(anywhere).toMatchObject({ workplace: 'remote', place: 'Remote' });
    expect(read({ City: null, Country: null })?.workplace).toBeUndefined();
  });
});

it('calls an employer what its careers page does, unless it hides that', () => {
  const named = (over: object) =>
    readList(whose(over) + field(inField(JSON.stringify([job()]))))?.[0]?.company;
  expect(named({})).toBe('Northwind Freight');
  expect(named({ company_name: 'Kelpline - Recruitment Portal' })).toBe('Kelpline');
  expect(named({ hide_company_name: false })).toBe('Northwind Freight');
  for (const over of [{ hide_company_name: true }, { company_name: '' }, { company_name: null }]) {
    expect(named(over)).toBeUndefined();
  }
  expect(readList(field(inField(JSON.stringify([job()]))))?.[0]).toMatchObject({
    page: 'jobs/Careers/4401',
    company: undefined,
  });
});

it('is on a domain for each part of the world its employers’ data is kept in', () => {
  const domains = ['zohorecruit.eu', 'zohorecruit.com.au', 'zohorecruit.com'];
  expect(domains.map((domain) => systemOf(`northwind.${domain}`)?.domain)).toEqual(domains);
  expect(zohorecruit.map((one) => one.readList(page(job()))?.length)).toEqual(
    zohorecruit.map(() => 1),
  );
});
