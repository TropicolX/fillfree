import { describe, expect, it } from 'vitest';
import { jobLinksOn } from './job-links';
import type { Titles } from './known-titles';

const TITLES: Titles = {
  titles: new Set(['fleet planner', 'purser', 'kuchenhilfe']),
  roles: new Set(['pilot', 'cook']),
};
const SITE = 'https://kelpline.example';
const link = (to: string, inside = 'Read more') => `<a class="card" href="${to}">${inside}</a>`;
/** The links to jobs among some on a page of the site, less the site's own address. */
const among = (links: readonly string[], at = `${SITE}/careers`) =>
  [...jobLinksOn([{ at, markup: links.join('\n') }], TITLES)].map(
    ([page, said]) => [page.replace(SITE, ''), said] as const,
  );
const pages = (...links: string[]) => among(links).map(([page]) => page);

describe('the links to jobs on a site’s lists of them', () => {
  it('are those named like a job, by their address or by a part of what they say', () => {
    const links = [
      link('/careers/night-pilot'),
      link('/careers/3f2c', '<h3>Fleet Planner (m/f/d)</h3><p>Ystad</p><svg></svg>&nbsp;'),
    ];
    expect(among(links)).toEqual([
      ['/careers/night-pilot', ['Read more']],
      ['/careers/3f2c', ['Fleet Planner (m/f/d)', 'Ystad']],
    ]);
  });

  it.each(['purser.html', 'fleet_planner_12/', 'k%C3%BCchenhilfe', '2027+purser'])(
    'are read by the words of an address: %s',
    (name) => {
      expect(pages(link(`/careers/${name}`))).toEqual([`/careers/${name}`]);
    },
  );

  it('are not to the page with a job’s form, where its own is linked to', () => {
    const jobs = ['/jobs/night-pilot', '/jobs/purser/'];
    const forms = ['/jobs/night-pilot/apply', '/jobs/purser/Apply/'].map((to) =>
      link(to, 'Apply to Night Pilot'),
    );
    expect(pages(...jobs.map((to) => link(to)), ...forms)).toEqual(jobs);
    // By itself it's all there is of the job.
    expect(pages(...forms)).toHaveLength(2);
    // Nor is a job one whose title is only like that.
    expect(pages(link('/jobs'), link('/jobs/pilot-apply'))).toEqual(['/jobs/pilot-apply']);
  });

  it('are taken with the others written the same way, where three in ten are like a job', () => {
    const other = (at: number) => link(`/jobs/harbour-${'abcdefgh'.charAt(at)}`);
    const others = (count: number) => Array.from({ length: count }, (_, at) => other(at));
    const cooks = [link('/jobs/night-cook'), link('/jobs/day-cook'), link('/jobs/ships-cook')];
    expect(pages(...cooks, ...others(7))).toHaveLength(10);
    expect(pages(...cooks, ...others(8))).toEqual([]);
    // One written another way is by itself.
    expect(pages(...cooks, link('/jobs/life/benefits'))).toHaveLength(3);
  });

  it('are in a folder that says jobs, or anywhere on a host that does', () => {
    const links = [link('/pilot'), link('/team/pilot'), link('/vacatures/pilot'), link('/')];
    expect(among(links).map(([page]) => page)).toEqual(['/vacatures/pilot']);
    const at = 'https://careers.kelpline.example/';
    expect(among(links, at).map(([page]) => new URL(page).pathname)).toEqual([
      '/pilot',
      '/team/pilot',
      '/vacatures/pilot',
    ]);
  });

  it('are on the site itself, whichever way that’s written, and are pages', () => {
    expect(
      pages(
        link('http://www.kelpline.example/jobs/pilot'),
        link('https://tidewater.example/jobs/day-pilot'),
        link('https://shop.kelpline.example/jobs/sea-pilot'),
        link('/jobs/night-pilot.pdf'),
        '<script>show(\'<a href="/jobs/relief-pilot">Pilot</a>\')</script>',
      ),
    ).toEqual(['/jobs/pilot']);
  });

  it('are read whole where a path starts with two slashes, which isn’t a host then', () => {
    const links = [link(`${SITE}//`), link(`${SITE}//careers/night-pilot`)];
    expect(pages(...links)).toEqual(['//careers/night-pilot']);
  });

  it('are at the host the site is read at, by what its page says its addresses are by', () => {
    const base = '<base href="https://www.kelpline.example/">';
    expect(among([base, link('jobs/pilot')], `${SITE}/careers/`)).toEqual([
      ['/jobs/pilot', ['Read more']],
    ]);
  });

  it('are said without what styles them', () => {
    const inside = '<style>.a{margin:0}</style><h3>Night Pilot</h3>';
    expect(among([link('/jobs/12', inside)])).toEqual([['/jobs/12', ['Night Pilot']]]);
  });

  it('are found in no more time on a broken page', () => {
    const began = performance.now();
    for (const broken of ['<', '<a href="/jobs/pilot">', '<style>', '<b', '&']) {
      among([link('/jobs/pilot'), '<a href="/jobs/cook">', broken.repeat(300_000 / broken.length)]);
    }
    // Or on one that has the same link over and over.
    among(['<a href="/jobs/pilot">Cook'.repeat(100_000)]);
    expect(performance.now() - began).toBeLessThan(3000);
  });

  it('are each once, without where a visitor came from, with all that’s said to go there', () => {
    const lists = [
      { at: `${SITE}/`, markup: link('/jobs/?id=7&utm_source=front#top', 'Purser') },
      {
        at: `${SITE}/jobs/`,
        markup: link('/jobs/?utm_medium=list&id=7&gclid=1', 'Apply') + link('?id=8', 'Night cook'),
      },
    ];
    expect([...jobLinksOn(lists, TITLES)]).toEqual([
      [`${SITE}/jobs/?id=7`, ['Purser', 'Apply']],
      [`${SITE}/jobs/?id=8`, ['Night cook']],
    ]);
  });

  it('aren’t those that say more than a title does', () => {
    const about = `We look for a pilot ${'who knows these waters well '.repeat(4)}`;
    expect(pages(link('/jobs/harbour', about))).toEqual([]);
    expect(pages(link('/jobs/harbour', about.slice(0, 60)))).toEqual(['/jobs/harbour']);
  });
});
