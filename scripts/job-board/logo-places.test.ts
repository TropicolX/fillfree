import { describe, expect, it } from 'vitest';
import { frontOf, LEFT, OFFLINE } from './applitrack.fixture';
import { domainFor, iconsOn, logoOn, pageOf, placesOn, type Places } from './logo-places';

type On = Parameters<typeof pageOf>[0];
const on = (board: On['board'], name: string, company = 'Northwind Freight'): On => ({
  board,
  name,
  company,
});
/** An employer on Paylocity, whose list there goes by this. */
const ID = '4f0e8a52-0c1d-4b7e-9a36-1d2c3b4a5e6f';
const PAYLOCITYS = on('careers', `recruiting.paylocity.com/${ID}`);
/** What an employer's page has of it, where this is what comes, and from there: `job` is one it has. */
function placesFrom(its: On, came: unknown, from?: string, job?: string): Places | undefined {
  const page = pageOf(its, job);
  return page && placesOn(page, came, from);
}

/* The parts of each board's page that say it, as they're written there, for made-up employers. */

const GREENHOUSE = (logo: object) =>
  `<script>window.x={"board":{"name":"Northwind","logo":${JSON.stringify(logo)},"filters":{}}}</script>`;
const LEVER = (href: string) =>
  `<div class="main-header-content"><a href="${href}" class="main-header-logo"><img alt="Northwind ` +
  'logo" src="https://logos.example/northwind-1.png"></a></div>';
const ASHBY = (said: object) =>
  `<script>window.__appData = {"organization":${JSON.stringify(said)}};</script>`;
const PERSONIO = (href: string) =>
  `<div class="x logo-wrapper"><a href="${href}" aria-label="Northwind jobs" class="logo-wrapper">` +
  '<img src="https://logos.example/n/social/1.png" alt=""/></a></div>';
const RECRUITEE =
  '<link rel="shortcut icon" type="image/x-icon" href="https://logos.example/w_100/a.png">' +
  '<img class="x navigation-section-logo-image" src="/image/w_400/b.png"/>';
const TEAMTAILOR =
  '<link rel="apple-touch-icon" href="https://logos.example/icon/original.png?a=1&amp;b=2">' +
  '<img alt="Northwind career site" class="x logotype" src="https://logos.example/logo.png" />';
/** A page with a job on it, whose employer its data says this of. */
const JOB_AT = (whose: object) =>
  `<script type="application/ld+json">${JSON.stringify({
    ...{ '@type': 'JobPosting', title: 'Night Pilot' },
    hiringOrganization: { '@type': 'Organization', name: 'Northwind Freight', ...whose },
  })}</script>`;
/** Links in a page, to these addresses. */
const links = (...addresses: string[]) =>
  addresses.map((address) => `<a class="x" href="${address}">Read more</a>`).join('');

describe('an employer’s page on its board', () => {
  it.each<[string, On, string, 'lead' | 'list']>([
    [
      'Greenhouse',
      on('greenhouse', 'northwind'),
      'https://job-boards.greenhouse.io/northwind',
      'lead',
    ],
    [
      'Greenhouse’s in the EU',
      { ...on('greenhouse', 'northwind'), eu: true },
      'https://job-boards.eu.greenhouse.io/northwind',
      'lead',
    ],
    ['Lever', on('lever', 'northwind'), 'https://jobs.lever.co/northwind', 'lead'],
    [
      'Lever’s in the EU',
      { ...on('lever', 'northwind'), eu: true },
      'https://jobs.eu.lever.co/northwind',
      'lead',
    ],
    ['Ashby', on('ashby', 'Kelp & Line'), 'https://jobs.ashbyhq.com/Kelp%20%26%20Line', 'lead'],
    [
      'Workable',
      on('workable', 'northwind'),
      'https://apply.workable.com/api/v1/accounts/northwind?full=true',
      'list',
    ],
    ['Personio', on('personio', 'northwind'), 'https://northwind.jobs.personio.de/', 'lead'],
    ['Recruitee', on('recruitee', 'northwind'), 'https://northwind.recruitee.com/', 'lead'],
    ['Teamtailor', on('teamtailor', 'northwind'), 'https://northwind.teamtailor.com/', 'lead'],
    [
      'Teamtailor’s North American part',
      on('teamtailor', 'northwind.na'),
      'https://northwind.na.teamtailor.com/',
      'lead',
    ],
    [
      'BambooHR',
      on('careers', 'northwind.bamboohr.com'),
      'https://northwind.bamboohr.com/careers/company-info',
      'list',
    ],
    [
      'JazzHR',
      on('careers', 'northwind.applytojob.com'),
      'https://northwind.applytojob.com/apply',
      'lead',
    ],
    ['Gem', on('careers', 'jobs.gem.com/northwind'), 'https://jobs.gem.com/northwind', 'lead'],
    ['Paylocity', PAYLOCITYS, `https://recruiting.paylocity.com/recruiting/jobs/All/${ID}`, 'lead'],
    [
      'AppliTrack',
      on('careers', 'www.applitrack.com/kelpwick'),
      'https://www.applitrack.com/kelpwick/onlineapp/default.aspx',
      'lead',
    ],
    [
      'Work at a Startup',
      on('work-at-a-startup', 'northwind-2'),
      'https://www.workatastartup.com/companies/northwind-2',
      'lead',
    ],
  ])('is where %s has it', (_, its, address, what) => {
    expect(pageOf(its)).toMatchObject({ address, what });
  });

  it.each<[string, name: string, address: string, job?: string]>([
    ['CareerPlug', 'northwind.careerplug.com', '/account'],
    ['CareerPlug’s, on a domain of one company', 'northwind.sfagentjobs.com', '/account', 'jobs/7'],
    ['Zoho Recruit', 'northwind.zohorecruit.eu', '/careers'],
    ['Pinpoint', 'northwind.pinpointhq.com', '/en/postings/4f', 'en/postings/4f'],
    ['Gupy', 'northwind.gupy.io', '/', 'jobs/7'],
    ['Trakstar', 'northwind.hire.trakstar.com', '/jobs/fk0', 'jobs/fk0'],
    ['softgarden', 'northwind.softgarden.io', '/job/7', 'job/7'],
    ['Homerun', 'northwind.homerun.co', '/night-pilot/en', 'night-pilot/en'],
  ])('is where %s has it, or a job’s where that says it', (_, name, address, job) => {
    const page = pageOf(on('careers', name), job);
    expect(page).toMatchObject({ address: `https://${name}${address}`, what: 'lead' });
  });

  it.each<On>([
    on('careers', 'careers.northwind.example'),
    // Where only a job's page says it, and there's none.
    on('careers', 'northwind.pinpointhq.com'),
    on('careers', 'jobs.gem.com'),
    on('himalayas', 'northwind'),
    on('new-grad', 'Northwind'),
  ])('is none for $board, $name', (its) => {
    expect(pageOf(its)).toBeUndefined();
  });
});

describe('what an employer’s page has of it', () => {
  it('is its website and its logo on Greenhouse', () => {
    const its = on('greenhouse', 'northwind');
    const logo = { href: 'https://northwind.example', url: 'https://logos.example/n?1&2' };
    expect(placesFrom(its, GREENHOUSE(logo))).toEqual({
      site: 'https://northwind.example/',
      logo: 'https://logos.example/n?1&2',
    });
    expect(placesFrom(its, GREENHOUSE({ ...logo, href: null }))).toEqual({ logo: logo.url });
    expect(placesFrom(its, GREENHOUSE({ href: null, url: null }))).toEqual({});
    expect(placesFrom(its, '<title>Page not found</title>')).toEqual({});
  });

  it('is its logo on Lever, and the website it links to', () => {
    const its = on('lever', 'northwind');
    const logo = 'https://logos.example/northwind-1.png';
    expect(placesFrom(its, LEVER('https://northwind.example/careers'))).toEqual({
      site: 'https://northwind.example/careers',
      logo,
    });
    expect(placesFrom(its, LEVER('https://jobs.lever.co/northwind'))).toEqual({ logo });
    expect(placesFrom(its, '<title>Page not found</title>')).toEqual({});
  });

  it('has a square icon too on Ashby', () => {
    const its = on('ashby', 'northwind');
    const all = {
      logoSquareImageUrl: 'https://logos.example/square.png',
      logoWordmarkImageUrl: 'https://logos.example/wide.png',
      publicWebsite: 'https://northwind.example/say"so"',
    };
    expect(placesFrom(its, ASHBY(all))).toEqual({
      icon: 'https://logos.example/square.png',
      logo: 'https://logos.example/wide.png',
      site: 'https://northwind.example/say%22so%22',
    });
    expect(placesFrom(its, ASHBY({ ...all, logoSquareImageUrl: null, publicWebsite: '' }))).toEqual(
      { logo: 'https://logos.example/wide.png' },
    );
  });

  it('is what Workable says of its account', () => {
    const its = on('workable', 'northwind');
    const said = {
      name: 'Northwind',
      logo: 'https://logos.example/1',
      url: 'http://northwind.example',
    };
    expect(placesFrom(its, said)).toEqual({
      logo: 'https://logos.example/1',
      site: 'http://northwind.example/',
    });
    expect(placesFrom(its, { url: 'www.northwind.example' })).toEqual({
      site: 'https://www.northwind.example/',
    });
    expect(placesFrom(its, { ...said, logo: null, url: '' })).toEqual({});
    expect(placesFrom(its, 'not an account')).toEqual({});
  });

  it('is its logo on Personio, and the website it links to', () => {
    const its = on('personio', 'northwind');
    const logo = 'https://logos.example/n/social/1.png';
    expect(placesFrom(its, PERSONIO('https://northwind.jobs.personio.de'))).toEqual({ logo });
    expect(placesFrom(its, PERSONIO('https://northwind.jobs.personio.com'))).toEqual({ logo });
    expect(placesFrom(its, PERSONIO('https://northwind.example'))).toEqual({
      logo,
      site: 'https://northwind.example/',
    });
  });

  it('is its icon and its logo on Recruitee, the icon at a size that can be shown', () => {
    const its = on('recruitee', 'northwind');
    const pictures = {
      icon: 'https://logos.example/w_256/a.png',
      logo: 'https://northwind.recruitee.com/image/w_400/b.png',
    };
    expect(placesFrom(its, RECRUITEE)).toEqual(pictures);
    const named = links('https://harbour.example/', 'https://www.northwind.example/about');
    expect(placesFrom(its, RECRUITEE + named)).toEqual({
      ...pictures,
      site: 'https://www.northwind.example/about',
    });
    // What an employer writes there can link to anyone's.
    expect(placesFrom(its, RECRUITEE + links('https://harbour.example/'))).toEqual(pictures);
  });

  it('is all three on Teamtailor', () => {
    const its = on('teamtailor', 'northwind');
    expect(placesFrom(its, TEAMTAILOR + links('https://northwind.example/'))).toEqual({
      icon: 'https://logos.example/icon/original.png?a=1&b=2',
      logo: 'https://logos.example/logo.png',
      site: 'https://northwind.example/',
    });
  });

  it('is its logo on BambooHR, and on JazzHR its website and its logo', () => {
    const bamboo = on('careers', 'northwind.bamboohr.com');
    const said = (logoUrl: unknown) => ({ result: { name: 'Northwind', logoUrl } });
    expect(placesFrom(bamboo, said('https://logos.example/cropped.jpg?v=3'))).toEqual({
      logo: 'https://logos.example/cropped.jpg?v=3',
    });
    expect(placesFrom(bamboo, said(''))).toEqual({});
    expect(placesFrom(bamboo, { result: null })).toEqual({});
    const jazz = on('careers', 'northwind.applytojob.com');
    const page = `<a href="https://northwind.example/" class='btn btn-link btn-icon-right'>Site</a>`;
    expect(placesFrom(jazz, page)).toEqual({ site: 'https://northwind.example/' });
    expect(placesFrom(jazz, page.replace('https://northwind.example/', '/apply/jobs'))).toEqual({});
    expect(placesFrom(jazz, '<a href="/apply/jobs">Jobs</a>')).toEqual({});
    const theirs = '<img src="//files.example/resumator/customer_1/logos/2.png" alt="brand logo"/>';
    const jazzhrs = '<img alt="JazzHr" src="/img/v1.1/logos/jazzhr-logo.png" />';
    const logo = 'https://files.example/resumator/customer_1/logos/2.png';
    expect(placesFrom(jazz, jazzhrs + theirs)).toEqual({ logo });
    expect(placesFrom(jazz, theirs + page)).toEqual({ logo, site: 'https://northwind.example/' });
    expect(placesFrom(jazz, jazzhrs)).toEqual({});
  });

  it('is its picture on Gem, unless that’s Gem’s own', () => {
    const its = on('careers', 'jobs.gem.com/northwind');
    const page = (picture: string) =>
      `<meta property="og:title" content="Northwind"/><meta property="og:image" content="${picture}"/>`;
    const logo = 'https://logos.example/assets/1.png?a=1&b=2';
    expect(placesFrom(its, page(logo.replace('&', '&amp;')))).toEqual({ logo });
    expect(placesFrom(its, page('https://gem.com/img/gem-logo.png'))).toEqual({});
    expect(placesFrom(its, page(logo), 'https://www.gem.com/')).toEqual({});
    expect(placesFrom(its, '<title>Page not found</title>')).toEqual({});
  });

  it('is its website and its logo on Work at a Startup', () => {
    const its = on('work-at-a-startup', 'northwind-2');
    const page = (company: object) => {
      const data = JSON.stringify({
        props: { company: { name: 'Northwind', jobs: [], ...company } },
      });
      return `<div id="app" data-page="${data.replaceAll('"', '&quot;')}"></div>`;
    };
    const [site, logo] = ['https://northwind.example/', 'https://logos.example/n/1.png'];
    expect(placesFrom(its, page({ url: site, logoUrl: logo }))).toEqual({ site, logo });
    expect(placesFrom(its, page({ url: 'northwind.example', logoUrl: null }))).toEqual({ site });
    // Either can be there without the other.
    expect(placesFrom(its, page({ url: site }))).toEqual({ site });
    expect(placesFrom(its, page({ logoUrl: logo }))).toEqual({ logo });
    // Its front page, which has no one company.
    const front = page({}).replace('company&quot;:', 'hiringCompanies&quot;:');
    expect(placesFrom(its, front, 'https://www.workatastartup.com/')).toEqual({});
    expect(placesFrom(its, '<title>Page not found</title>')).toEqual({});
  });

  it('is its logo on CareerPlug, and the website its jobs’ data names', () => {
    const its = on('careers', 'northwind.careerplug.com');
    const drawn = (image: string) => `<div class="x brand-logo"> ${image} </div>`;
    const image = '<img alt="" src="/uploads/n.png">';
    const logo = 'https://northwind.careerplug.com/uploads/n.png';
    for (const page of [image, `<a href="/jobs"> ${image}</a>`]) {
      expect(placesFrom(its, drawn(page))).toEqual({ logo });
    }
    const site = 'https://northwind.example/';
    expect(placesFrom(its, drawn(image) + JOB_AT({ sameAs: site }))).toEqual({ logo, site });
    expect(placesFrom(its, '<img src="/uploads/other.png">')).toEqual({});
  });

  it('is the website that Zoho Recruit has of it', () => {
    const its = on('careers', 'northwind.zohorecruit.com');
    const page = (website: unknown) => {
      const data = JSON.stringify({ org_info: { company_name: 'Northwind', website } });
      return `<input type="hidden" value="${data.replaceAll('"', '&#34;')}" id="meta">`;
    };
    expect(placesFrom(its, page('northwind.example'))).toEqual({
      site: 'https://northwind.example/',
    });
    for (const website of ['', null, undefined, 'https://northwind.zohorecruit.com/']) {
      expect(placesFrom(its, page(website))).toEqual({});
    }
    expect(placesFrom(its, '<title>Careers</title>')).toEqual({});
  });

  it('is the logo and the website that Gupy has of it', () => {
    const its = on('careers', 'northwind.gupy.io');
    const [logo, site] = ['https://logos.example/n.png', 'https://northwind.example/'];
    const page = (urlSite: string | null) =>
      `<script>${JSON.stringify({ careerPage: { urlLogo: logo, sections: [{ urlSite }] } })}</script>`;
    expect(placesFrom(its, page(site))).toEqual({ logo, site });
    for (const none of [null, '']) expect(placesFrom(its, page(none))).toEqual({ logo });
  });

  it('is the logo and the website that Paylocity has of it', () => {
    const page = (data: object) =>
      `<script>window.pageData = ${JSON.stringify({ Jobs: [], ...data })};</script>`;
    const at = '/Recruiting/Jobs/GetLogoFileById?logoFileStoreId=41&moduleId=7';
    const logo = `https://recruiting.paylocity.com${at}`;
    const site = 'https://northwind.example/';
    expect(placesFrom(PAYLOCITYS, page({ LogoUrl: at, LogoHref: site }))).toEqual({ logo, site });
    expect(placesFrom(PAYLOCITYS, page({ LogoUrl: at, LogoHref: null }))).toEqual({ logo });
    expect(placesFrom(PAYLOCITYS, page({ LogoUrl: '', LogoHref: site }))).toEqual({ site });
    expect(placesFrom(PAYLOCITYS, '<div class="badjob"></div>')).toEqual({});
  });

  it('is the website of whichever district a site on AppliTrack belongs to', () => {
    const its = (company: string) => on('careers', 'www.applitrack.com/kelpwick', company);
    const [front, site] = [frontOf('Kelpwick Schools'), 'http://www.kelpwick.example/'];
    expect(placesFrom(its('Kelpwick Schools'), front)).toEqual({ site });
    expect(placesFrom(its('Kelpwick Schools'), frontOf('Kelpwick Schools Careers'))).toEqual({
      site,
    });
    expect(placesFrom(its('Pellworth Schools'), front)).toEqual({});
    expect(placesFrom(its('Kelpwick Schools'), LEFT)).toEqual({});
    expect(placesFrom(its('Kelpwick Schools'), OFFLINE)).toEqual({});
  });

  it('is what a job’s data says of whose it is, on the systems where that says it', () => {
    const its = on('careers', 'northwind.softgarden.io');
    const of = (whose: object) => placesFrom(its, JOB_AT(whose), undefined, 'job/7');
    const [logo, site] = ['https://logos.example/n.png', 'https://northwind.example/'];
    expect(of({ logo, sameAs: site })).toEqual({ logo, site });
    expect(of({ url: site })).toEqual({ site });
    // Its careers site on the system is no website of its own, whichever of the two says it.
    const there = 'https://northwind.softgarden.io/';
    expect(of({ sameAs: there, url: site })).toEqual({ site });
    expect(of({ sameAs: there, url: there })).toEqual({});
    expect(placesFrom(its, '<h1>Night Pilot</h1>', undefined, 'job/7')).toEqual({});
  });

  it('is nothing where its page leads to the system’s own', () => {
    const page = JOB_AT({ logo: 'https://logos.example/n.png' });
    const its = on('careers', 'northwind.softgarden.io');
    expect(placesFrom(its, page, 'https://www.softgarden.io/', 'job/7')).toEqual({});
  });

  it('is only its website where its page on the board leads there', () => {
    const its = on('greenhouse', 'northwind');
    const page = GREENHOUSE({ href: null, url: 'https://logos.example/n' });
    expect(placesFrom(its, page, 'https://www.northwind.example/careers')).toEqual({
      site: 'https://www.northwind.example/careers',
    });
    expect(placesFrom(its, page, 'https://boards.greenhouse.io/northwind')).toEqual({
      logo: 'https://logos.example/n',
    });
  });
});

describe('an employer that has left its board', () => {
  it.each([
    [on('careers', 'northwind.applytojob.com'), 'https://www.jazzhr.com/job-seekers'],
    [on('recruitee', 'northwind'), 'https://recruitee.com/'],
    [on('recruitee', 'northwind'), 'https://www.recruitee.com/'],
    [on('personio', 'northwind'), 'https://www.personio.com/'],
    // Nor is this its website.
    [on('greenhouse', 'northwind'), 'https://www.linkedin.com/company/northwind/jobs'],
  ])('has nothing there, as its page leads elsewhere: $0.board, to %s', (its, from) => {
    expect(placesFrom(its, RECRUITEE + links('https://northwind.example/'), from)).toEqual({});
  });
});

describe('a website that can be an employer’s', () => {
  it.each([
    'https://boards.greenhouse.io/northwind',
    'https://www.greenhouse.com/',
    'https://www.linkedin.com/company/northwind',
    'https://www.xing.com/pages/northwind',
    'https://www.kununu.com/de/northwind',
    'https://www.tiktok.com/@northwind',
  ])('isn’t %s', (address) => {
    expect(domainFor(address, 'Northwind Freight')).toBeUndefined();
    const said = { href: address, url: null };
    expect(placesFrom(on('greenhouse', 'northwind'), GREENHOUSE(said))).toEqual({});
    expect(placesFrom(on('personio', 'northwind'), PERSONIO(address))).toMatchObject({
      logo: 'https://logos.example/n/social/1.png',
    });
    expect(placesFrom(on('personio', 'northwind'), PERSONIO(address))).not.toHaveProperty('site');
  });

  it('is any other, and one of those where it’s that company', () => {
    expect(domainFor('https://jobs.harbour.example/', 'Northwind Freight')).toBe('harbour.example');
    expect(domainFor('https://careers.tiktok.com/', 'TikTok')).toBe('tiktok.com');
    expect(domainFor('https://boards.greenhouse.io/greenhouse', 'Greenhouse')).toBe(
      'greenhouse.io',
    );
    expect(domainFor('https://www.google.com/', 'Google LLC')).toBe('google.com');
    expect(domainFor('https://127.0.0.1/', 'Northwind')).toBeUndefined();
  });

  it('isn’t one of those where the names only start the same', () => {
    expect(domainFor('https://www.linkedin.com/company/link', 'Link')).toBeUndefined();
    expect(domainFor('https://jobs.lever.co/harbour', 'Lever Harbour')).toBeUndefined();
    const its = on('lever', 'link', 'Link');
    const page = LEVER('https://link.example/') + links('https://www.linkedin.com/company/link');
    expect(placesFrom(its, page)?.site).toBe('https://link.example/');
  });
});

describe('the website a page links to', () => {
  const siteFrom = (its: On, ...addresses: string[]) =>
    placesFrom(its, TEAMTAILOR + links(...addresses))?.site;
  const its = on('teamtailor', 'northwind');

  it('is the one by the employer’s name, whichever comes first', () => {
    const [other, own] = ['https://harbour.example/', 'https://northwind.example/en'];
    expect(siteFrom(its, other, own)).toBe(own);
    expect(siteFrom(its, own, other, 'https://jobs.northwind.example/')).toBe(own);
  });

  it('is the only one there is, whatever its name', () => {
    const parent = 'https://harbour.example/';
    expect(siteFrom(its, '/jobs', 'mailto:jobs@tidewater.example', parent, parent)).toBe(parent);
    expect(siteFrom(its, parent, 'https://tidewater.example/')).toBeUndefined();
  });

  it('is never the board’s, or a site with a page for every company', () => {
    expect(siteFrom(its, 'https://app.teamtailor.com/', 'https://www.teamtailor.com/')).toBe(
      undefined,
    );
    expect(siteFrom(its, 'https://tellent.com/')).toBeUndefined();
    expect(siteFrom(its, 'https://www.linkedin.com/company/northwind')).toBeUndefined();
  });

  it('can be what the board calls the employer', () => {
    const its = on('lever', 'northwind.example');
    const site = 'https://northwind.example/';
    expect(placesFrom(its, LEVER(site))?.site).toBe(site);
  });
});

describe('a website’s icons', () => {
  const AT = 'https://northwind.example/en/';
  const CUSTOM = [
    'https://northwind.example/apple-touch-icon.png',
    'https://northwind.example/favicon.ico',
  ];
  const link = (rel: string, href: string, more = '') =>
    `<link rel="${rel}" href="${href}" ${more}>`;

  it('are a phone’s first, then one drawn in lines, then the largest', () => {
    const page = [
      link('icon', '/16.png', 'sizes="16x16"'),
      link('icon', '/192.png', 'sizes="192x192"'),
      link('icon', '/any', 'type="image/svg+xml"'),
      link('stylesheet', '/icon.css'),
      link('mask-icon', '/mask.svg'),
      `<LINK REL='apple-touch-icon' HREF='touch.png?a&amp;b'>`,
    ].join('\n');
    expect(iconsOn(page, AT)).toEqual([
      'https://northwind.example/en/touch.png?a&b',
      'https://northwind.example/any',
      'https://northwind.example/192.png',
      ...CUSTOM,
    ]);
  });

  it('are by the largest of the sizes one has', () => {
    const page =
      link('icon', '/one.png', 'sizes="32x32"') + link('icon', '/a.ico', 'sizes="16x16 256X256"');
    expect(iconsOn(page, AT)[0]).toBe('https://northwind.example/a.ico');
  });

  it('are by its name’s ending where it doesn’t say it’s drawn in lines', () => {
    const page = link('icon', '/32.png', 'sizes="32x32"') + link('shortcut icon', '/a.svg?v=2');
    expect(iconsOn(page, AT)[0]).toBe('https://northwind.example/a.svg?v=2');
  });

  it('are where the page says its addresses start from, and each once', () => {
    const page = `<base href="https://files.example/n/">${link('icon', 'a.png')}${link('icon', 'a.png')}`;
    expect(iconsOn(page, AT)).toEqual(['https://files.example/n/a.png', ...CUSTOM]);
    const own = link('icon', '/favicon.ico');
    expect(iconsOn(own, AT)).toEqual([CUSTOM[1], CUSTOM[0]]);
    expect(iconsOn(`<base href="https://">${own}`, AT)).toEqual([CUSTOM[1], CUSTOM[0]]);
  });

  it('are found however the page is written', () => {
    const page = '<link rel=stylesheet href=/icon.css><link rel="Shortcut Icon" href=/a.png>';
    expect(iconsOn(page, AT)).toEqual(['https://northwind.example/a.png', ...CUSTOM]);
  });

  it('are where they’d be by custom on a page that names none it can use', () => {
    const page =
      link('icon', 'data:image/png;base64,AAAA') + link('icon', '') + link('icon', 'https://');
    expect(iconsOn(page, AT)).toEqual(CUSTOM);
  });
});

describe('the logo at the top of a website’s page', () => {
  const AT = 'https://northwind.example/en/';
  const LOGO = 'https://northwind.example/en/a.png';

  it.each([
    [
      'its address',
      '<img alt="" src="/files/Logo.png">',
      'https://northwind.example/files/Logo.png',
    ],
    ['its words', '<img src="a.png" alt="Northwind Freight logo">', LOGO],
    ['its style', "<IMG CLASS='site-logo' SRC='a.png?b&amp;c'>", `${LOGO}?b&c`],
    ['itself, over two lines', '<img\n  id=logo\n  src=a.png\n>', LOGO],
  ])('is the picture that’s said to be one by %s', (_, picture, address) => {
    expect(logoOn(`<img src="/sea.jpg">${picture}`, AT)).toBe(address);
  });

  it('is the first of them', () => {
    const page =
      '<a class="logo"><img src="/sea.jpg"></a><img id="logo" src="a.png"><img src="/b-logo.png">';
    expect(logoOn(page, AT)).toBe(LOGO);
  });

  it.each(['Facebook', 'linkedIn', 'XING', 'flag', 'flags'])('is none of %s', (whose) => {
    const theirs = `<img src="/social-${whose}-Logo.svg"><img alt="${whose} logo" src="/b.svg">`;
    expect(logoOn(theirs, AT)).toBeUndefined();
    expect(logoOn(`${theirs}<img alt="Boxing and flagship logo" src="a.png">`, AT)).toBe(LOGO);
  });

  it.each([
    ...['catalogo/sea.jpg', 'Dialogo-1.jpg', 'analogo.jpg', 'logout.svg'],
    ...['Logopädie.jpg', 'logopaedie.jpg', 'logopedia.jpg'],
  ])('is no picture with the word in another, as in %s', (path) => {
    const other = `<img src="/${path}">`;
    expect(logoOn(other, AT)).toBeUndefined();
    expect(logoOn(`${other}<img src="/medialogo.png">`, AT)).toBe(
      'https://northwind.example/medialogo.png',
    );
  });

  it('is by nothing in the site’s own name', () => {
    const at = 'https://www.logo-works.example/';
    const sea =
      '<img src="https://www.logo-works.example/sea.jpg" alt="Logo-Works"><img src="//files.logo-works.example/b.jpg">';
    expect(logoOn(sea, at)).toBeUndefined();
    expect(logoOn(`${sea}<img src="/logo-works-logo.png">`, at)).toBe(`${at}logo-works-logo.png`);
    const flag = 'https://flag.example/logo.png';
    expect(logoOn(`<img src="${flag}">`, 'https://flag.example/')).toBe(flag);
    // It's no word of its own here.
    for (const short of ['https://go.example/', 'https://log.example/']) {
      expect(logoOn('<img src="/logo.png">', short)).toBe(`${short}logo.png`);
    }
  });

  it('is what’s shown once the page has been scrolled to it', () => {
    const waiting = 'data:image/gif;base64,AAAA';
    for (const later of ['data-src', 'data-lazy-src']) {
      expect(logoOn(`<img alt="logo" src="${waiting}" ${later}="a.png">`, AT)).toBe(LOGO);
      expect(logoOn(`<img alt="logo" src="/wait.png" ${later}="a.png">`, AT)).toBe(LOGO);
      expect(logoOn(`<img alt="logo" ${later}="" src="a.png">`, AT)).toBe(LOGO);
    }
    expect(logoOn(`<img alt="logo" src="${waiting}">`, AT)).toBeUndefined();
  });

  it('is by where the page says its addresses start from', () => {
    const base = '<base href="https://files.example/n/">';
    expect(logoOn(`${base}<img alt="logo" src="a.png">`, AT)).toBe('https://files.example/n/a.png');
  });

  it('is none where the page has none it can use', () => {
    for (const page of [
      '',
      '<p>Our logo</p>',
      '<img alt="logo">',
      '<img alt=logo src="http://">',
    ]) {
      expect(logoOn(page, AT)).toBeUndefined();
    }
  });
});
