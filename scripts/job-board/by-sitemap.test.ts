import { describe, expect, it } from 'vitest';
import { bySitemap } from './by-sitemap';
import { systemOf } from './systems';

/* Made-up employers on the systems that are read by a site's sitemap. */

const GUPY = 'northwind.gupy.io';
const TRAKSTAR = 'northwind.hire.trakstar.com';
const HOMERUN = 'northwind.homerun.co';
const SOFTGARDEN = 'northwind.softgarden.io';

/** The system a site is on. */
function on(host: string) {
  const system = bySitemap.find((one) => one === systemOf(host));
  if (system === undefined) throw new Error(`None for ${host}`);
  return system;
}

const mapOf = (...addresses: string[]) =>
  `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${addresses
    .map((one) => `<url><loc>${one}</loc></url>`)
    .join('')}</urlset>`;
const page = (over: object = {}, around = '') => {
  const posting = {
    '@type': 'JobPosting',
    title: 'Harbour Pilot',
    description: '<h3>Requirements</h3><p>5 years at sea</p>',
    datePosted: '2027-02-04',
    hiringOrganization: { name: 'Northwind Freight' },
    jobLocation: { address: { addressLocality: 'Ystad', addressCountry: 'Sweden' } },
    ...over,
  };
  return `<script type="application/ld+json">${JSON.stringify(posting)}</script>${around}`;
};

describe('a list on a system read by sitemaps', () => {
  it.each([
    [
      GUPY,
      ['', 'jobs/4401', 'jobs/4402', 'job/eyJqb2JJZCI6NDQwM30=?jobBoardSource=search'],
      ['jobs/4401', 'jobs/4402'],
    ],
    [
      TRAKSTAR,
      ['jobs', 'jobs/fk0x1y', 'jobs/fk0x1z/', 'jobs/fk0x1z/apply'],
      ['jobs/fk0x1y', 'jobs/fk0x1z'],
    ],
    [
      HOMERUN,
      ['', '?lang=en', 'about-us', 'diver', 'diver/en', 'diver/en/apply', 'night-cook/nl/apply'],
      ['diver', 'night-cook'],
    ],
    [
      SOFTGARDEN,
      ['de/imprint', 'get-connected', 'job/4401/Matros-m-w-d-?l=de', 'job/4402', 'job/4403x'],
      ['job/4401', 'job/4402'],
    ],
  ])('has the pages of jobs alone, on %s', (host, pages, jobs) => {
    const { readList, postingAt } = on(host);
    const read = readList(mapOf(...pages.map((one) => `https://${host}/${one}`)));
    expect(read).toEqual(jobs.map((one) => ({ page: one, said: '' })));
    expect(postingAt?.(host, 'jobs/1')).toBe(`https://${host}/jobs/1`);
  });

  it('is a file at the site’s root, that leads to pages', () => {
    expect(on(GUPY).listAt(GUPY, 1)).toBe(`https://${GUPY}/sitemap.xml`);
    expect(on(GUPY)).toMatchObject({ listIs: 'file', postingIs: 'page' });
  });

  it('has those of an employer’s own domain by where they are here', () => {
    expect(on(HOMERUN).readList(mapOf('https://jobs.northwind.example/diver/en/apply'))).toEqual([
      { page: 'diver', said: '' },
    ]);
  });

  it('can have none, and can’t be read where it’s something else', () => {
    const { readList } = on(GUPY);
    expect(readList(mapOf())).toEqual([]);
    expect(readList('<html><body>Nothing here</body></html>')).toBeUndefined();
    const files =
      '<sitemapindex><sitemap><loc>https://a.example/1.xml</loc></sitemap></sitemapindex>';
    expect(readList(files)).toBeUndefined();
  });
});

describe('a posting on one of them', () => {
  it('is read by its page’s data', () => {
    expect(on(SOFTGARDEN).readPosting(page())).toMatchObject({
      company: 'Northwind Freight',
      listed: { title: 'Harbour Pilot', places: ['Ystad, Sweden'], countries: ['SE'] },
    });
    expect(on(SOFTGARDEN).readPosting('<p>Harbour Pilot</p>')).toBeUndefined();
  });

  it('isn’t one where it’s for people to be thought of later', () => {
    const { readPosting } = on(GUPY);
    const said = (jobType: string) => page({}, `<script>${JSON.stringify({ jobType })}</script>`);
    expect(readPosting(said('vacancy_type_effective'))?.listed.title).toBe('Harbour Pilot');
    expect(readPosting(said('vacancy_type_talent_pool'))).toBeUndefined();
  });
});
