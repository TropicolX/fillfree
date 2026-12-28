import { describe, expect, it } from 'vitest';
import { jazzhr } from './jazzhr';

/* Made-up employers and jobs, in the shape JazzHR lists them and has their pages. */

const list = (...pages: string[]) =>
  `<?xml version="1.0" encoding="utf-8"?>
  <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    ${pages.map((page) => `<url><loc>https://${page}</loc></url>`).join('\n')}
  </urlset>`;
const page = (job: object) =>
  `<html><script type="application/ld+json">${JSON.stringify(job)}</script></html>`;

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
    const job = {
      '@type': 'JobPosting',
      title: 'Harbour Pilot',
      description: '<p>5 years at sea</p>',
      datePosted: '2027-02-10',
      hiringOrganization: { '@type': 'Organization', name: 'Kelpline Ports' },
      jobLocation: { address: { addressLocality: 'Portland', addressRegion: 'OR' } },
    };
    expect(jazzhr.readPosting(page(job))).toMatchObject({
      company: 'Kelpline Ports',
      listed: {
        title: 'Harbour Pilot',
        places: ['Portland, OR'],
        postedAt: Date.parse('2027-02-10'),
      },
    });
  });

  it('is nothing where it has no job', () => {
    expect(jazzhr.readPosting('<html>This job is closed.</html>')).toBeUndefined();
    expect(jazzhr.readPosting({ jobs: [] })).toBeUndefined();
  });
});
