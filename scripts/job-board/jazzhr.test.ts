import { describe, expect, it } from 'vitest';
import { jazzhr } from './jazzhr';

/* Made-up employers and jobs, in the shape JazzHR lists them and has their pages. */

const list = (...pages: string[]) =>
  `<?xml version="1.0" encoding="utf-8"?>
  <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    ${pages.map((page) => `<url><loc>https://${page}</loc></url>`).join('\n')}
  </urlset>`;
const script = (data: object) =>
  `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const page = (data: object, shown = '') =>
  `<html><head>${script(data)}</head><body>${shown}</body></html>`;
const JOB = {
  '@type': 'JobPosting',
  title: 'Harbour Pilot',
  description: '<p>5 years at sea</p>',
  datePosted: '2027-02-10',
  hiringOrganization: { '@type': 'Organization', name: 'Kelpline Ports' },
  jobLocation: { address: { addressLocality: 'Portland', addressRegion: 'OR' } },
};
/** A job as a page shows it. */
const shown = (title: string, place: string) => `
  <div class='job-header'>
    <div class='container'>
      <h2>${title}</h2>
      <div class="job-attributes-container">
        <div title="Location">
          <i class='fa fa-map-marker'></i>${place}        </div>
      </div>
    </div>
  </div>
  <div class='col col-xs-7 description' id="job-description">
    <div>Pilotage &amp; towing</div><ul><li>5 years at sea</li></ul>
  </div>
  <div class="resumator-mobile-apply-wrapper mobile">Apply</div>`;

describe('JazzHR’s lists', () => {
  it('have each employer’s jobs, by where their pages are, with their titles', () => {
    const file = list(
      'kelpline.applytojob.com/apply/aB1/Harbour-Pilot?source=GS',
      'tidewater.applytojob.com/apply/cD2/Diver',
      'kelpline.applytojob.com/apply/eF3',
      // Not a job's.
      'kelpline.applytojob.com/apply',
      'www.jazz.example/apply/gH4/Diver',
    );
    expect([...(jazzhr.readLists(file) ?? [])]).toEqual([
      [
        'kelpline.applytojob.com',
        [
          { page: 'apply/aB1', said: 'Harbour-Pilot' },
          { page: 'apply/eF3', said: '' },
        ],
      ],
      ['tidewater.applytojob.com', [{ page: 'apply/cD2', said: 'Diver' }]],
    ]);
  });

  it('are nothing where the file is another thing', () => {
    expect(jazzhr.readLists('<html><body>Down for repairs</body></html>')).toBeUndefined();
    const index = '<sitemapindex><sitemap><loc>https://x.example/1</loc></sitemap></sitemapindex>';
    expect(jazzhr.readLists(index)).toBeUndefined();
  });
});

describe('a job’s page on JazzHR', () => {
  it('gives the job, and what its employer is called', () => {
    expect(jazzhr.readPosting(page(JOB))).toMatchObject({
      company: 'Kelpline Ports',
      listed: {
        title: 'Harbour Pilot',
        places: ['Portland, OR'],
        postedAt: Date.parse('2027-02-10'),
      },
    });
  });

  it('gives the place it shows, which has its country', () => {
    const jobLocation = { address: { addressLocality: 'Haarlem' } };
    const read = jazzhr.readPosting(
      page({ ...JOB, jobLocation }, shown('Pilot', 'Haarlem, Netherlands')),
    );
    expect(read?.listed).toEqual({
      title: 'Harbour Pilot',
      place: 'Haarlem, Netherlands',
      postedAt: Date.parse('2027-02-10'),
      posting: [{ markup: '<p>5 years at sea</p>', escaped: true }],
    });
  });

  it('gives the town of one done from home, which it doesn’t show', () => {
    const job = { ...JOB, jobLocationType: 'TELECOMMUTE' };
    expect(jazzhr.readPosting(page(job, shown('Pilot', 'Remote')))).toEqual(
      jazzhr.readPosting(page(job)),
    );
  });

  it('gives the job it shows once its data is gone', () => {
    const employer = { '@type': 'Organization', name: 'Kelpline Ports', url: 'https://x.example/' };
    const read = jazzhr.readPosting(page(employer, shown('Cook &amp; Purser', 'Portland, OR')));
    expect(read?.company).toBe('Kelpline Ports');
    expect(read?.listed).toMatchObject({ title: 'Cook & Purser', place: 'Portland, OR' });
    expect(read?.listed.posting?.[0]?.markup.trim()).toBe(
      '<div>Pilotage &amp; towing</div><ul><li>5 years at sea</li></ul>\n  </div>',
    );
  });

  it('is nothing where it has no job', () => {
    expect(jazzhr.readPosting('<html>This job is closed.</html>')).toBeUndefined();
    expect(jazzhr.readPosting({ jobs: [] })).toBeUndefined();
  });
});
