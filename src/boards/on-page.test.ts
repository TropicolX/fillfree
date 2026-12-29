import { describe, expect, it } from 'vitest';
import { employersOn, jobsPagesOn } from './on-page';

describe('the employers a page’s addresses name', () => {
  it.each([
    ['Greenhouse', 'https://job-boards.greenhouse.io/kelpline', 'greenhouse'],
    ['Lever', 'https://jobs.lever.co/kelpline/', 'lever'],
    ['Ashby', 'https://jobs.ashbyhq.com/kelpline?utm_source=site', 'ashby'],
    ['Workable', 'https://apply.workable.com/kelpline/', 'workable'],
    ['Recruitee', 'https://kelpline.recruitee.com/', 'recruitee'],
    ['Teamtailor', 'https://kelpline.teamtailor.com/jobs', 'teamtailor'],
    ['Personio', 'https://kelpline.jobs.personio.de', 'personio'],
  ])('reads a link to its page on %s', (_, address, board) => {
    const page = `<p>Kelpline</p><a class="b" href="${address}">Open roles</a>`;
    expect(employersOn(page)).toStrictEqual([{ board, company: 'kelpline' }]);
  });

  it.each([
    ['Greenhouse’s', 'https://boards-api.greenhouse.io/v1/boards/kelpline/jobs', 'greenhouse'],
    ['Lever’s', 'https://api.lever.co/v0/postings/kelpline?mode=json', 'lever'],
    ['Ashby’s', 'https://api.ashbyhq.com/posting-api/job-board/kelpline', 'ashby'],
    ['Workable’s', 'https://apply.workable.com/api/v3/accounts/kelpline/jobs', 'workable'],
    [
      'Workable’s widget’s',
      'https://apply.workable.com/api/v1/widget/accounts/kelpline',
      'workable',
    ],
  ])('reads what a script asks %s API for', (_, address, board) => {
    const page = `<script>fetch('${address}').then((answer) => answer.json())</script>`;
    expect(employersOn(page)).toStrictEqual([{ board, company: 'kelpline' }]);
  });

  it('says which are on a board’s EU instance, by its page or by its API', () => {
    const inEu = (address: string) => employersOn(`<a href="${address}">Jobs</a>`);
    const greenhouse = [{ board: 'greenhouse', company: 'kelpline', eu: true }];
    const lever = [{ board: 'lever', company: 'kelpline', eu: true }];
    expect(inEu('https://job-boards.eu.greenhouse.io/kelpline')).toStrictEqual(greenhouse);
    const asked = 'https://boards-api.eu.greenhouse.io/v1/boards/kelpline/jobs';
    expect(inEu(asked)).toStrictEqual(greenhouse);
    expect(inEu('https://jobs.eu.lever.co/kelpline')).toStrictEqual(lever);
    expect(inEu('https://api.eu.lever.co/v0/postings/kelpline')).toStrictEqual(lever);
  });

  it('reads the script that draws a board in the page, with no scheme of its own', () => {
    const page = `<script src="//boards.greenhouse.io/embed/job_board/js?for=kelpline"></script>`;
    expect(employersOn(page)).toStrictEqual([{ board: 'greenhouse', company: 'kelpline' }]);
  });

  it('reads an employer’s old address on Workable, but not Workable’s own', () => {
    expect(employersOn('<a href="https://kelpline.workable.com">Jobs</a>')).toStrictEqual([
      { board: 'workable', company: 'kelpline' },
    ]);
    expect(employersOn('<a href="https://kelpline.workable.com/j/0A1B2C">Diver</a>')).toStrictEqual(
      [{ board: 'workable', company: 'kelpline' }],
    );
    const own = ['www', 'help', 'resources', 'get', 'jobs'].map((name) => `${name}.workable.com`);
    expect(employersOn(own.map((host) => `<a href="https://${host}/x">x</a>`).join(''))).toEqual(
      [],
    );
  });

  it.each([
    ['slashes escaped in a script', String.raw`{"url":"https:\/\/jobs.lever.co\/kelpline"}`],
    [
      'slashes by number in a script',
      String.raw`{"url":"https:\u002F\u002Fjobs.lever.co\u002fkelpline"}`,
    ],
    ['slashes by number in markup', 'href="https:&#x2F;&#x2F;jobs.lever.co&#47;kelpline"'],
  ])('reads %s', (_, page) => {
    expect(employersOn(page)).toStrictEqual([{ board: 'lever', company: 'kelpline' }]);
  });

  it.each([
    ['an attribute', 'embed/job_app?token=41&amp;for=kelpline'],
    ['an attribute, by number', 'embed/job_app?token=41&#38;for=kelpline'],
    ['a script', String.raw`embed/job_app?token=41\u0026for=kelpline`],
  ])('reads an “&” escaped in %s', (_, rest) => {
    expect(employersOn(`"https://boards.greenhouse.io/${rest}"`)).toStrictEqual([
      { board: 'greenhouse', company: 'kelpline' },
    ]);
  });

  it.each([
    ['a value in an attribute', '<div data-props="{&quot;to&quot;:&quot;AT&quot;}">'],
    [
      'a value in an attribute, by number',
      '<div data-to="[&#34;AT&#34;]" data-at="[&#x27;AT&#x27;]">',
    ],
    ['markup in an attribute', '<div data-html="&lt;a&gt;AT&lt;/a&gt;">'],
    ['a value escaped twice', '<div data-props="{&amp;quot;to&amp;quot;:&amp;quot;AT&amp;quot;}">'],
  ])('ends an address where it ends in %s', (_, page) => {
    expect(employersOn(page.replaceAll('AT', 'https://jobs.lever.co/kelpline'))).toStrictEqual([
      { board: 'lever', company: 'kelpline' },
    ]);
    expect(employersOn(page.replaceAll('AT', 'https://kelpline.recruitee.com'))).toStrictEqual([
      { board: 'recruitee', company: 'kelpline' },
    ]);
  });

  it.each([
    ['a full stop', 'Apply at https://jobs.lever.co/kelpline.'],
    ['a question mark', 'Seen https://jobs.lever.co/kelpline?'],
    ['curly quotes and a full stop', 'It’s on “https://jobs.lever.co/kelpline.”'],
    ['a space by name', 'https://jobs.lever.co/kelpline&nbsp;for divers'],
    ['a space by number', 'https://jobs.lever.co/kelpline&#160;for divers'],
    ['a quote by name', '&ldquo;https://jobs.lever.co/kelpline&rdquo;'],
  ])('leaves out %s after an address', (_, words) => {
    expect(employersOn(`<p>${words}</p>`)).toStrictEqual([{ board: 'lever', company: 'kelpline' }]);
  });

  it('keeps the full stops within an address', () => {
    expect(employersOn('<p>https://jobs.ashbyhq.com/kelpline.example.</p>')).toStrictEqual([
      { board: 'ashby', company: 'kelpline.example' },
    ]);
  });

  it('finds none in an address a script fills in', () => {
    const filled = [
      'https://api.lever.co/v0/postings/${site}?mode=json',
      'https://jobs.ashbyhq.com/${name}/embed',
      'https://${site}.recruitee.com/api/offers',
    ];
    expect(employersOn(filled.map((at) => `fetch(\`${at}\`)`).join(';'))).toEqual([]);
  });

  it('gives each once, whatever its capitals, the one named most often first', () => {
    const links = [
      'https://jobs.lever.co/tidewater',
      'https://jobs.ashbyhq.com/Kelpline',
      'https://jobs.ashbyhq.com/kelpline/0a1b',
    ];
    const page = links.map((href) => `<li><a href='${href}'>Job</a></li>`).join('\n');
    expect(employersOn(page)).toStrictEqual([
      { board: 'ashby', company: 'Kelpline' },
      { board: 'lever', company: 'tidewater' },
    ]);
  });

  it('finds none in other addresses, nor in a board’s that names no employer', () => {
    const others = ['https://kelpline.example/careers', 'https://apply.workable.com/j/0A1B2C'];
    expect(employersOn(others.map((href) => `<a href="${href}">Jobs</a>`).join(''))).toEqual([]);
    expect(employersOn('Kelpline is on jobs.lever.co, they say.')).toEqual([]);
  });
});

describe('the pages of a site a page links to for its jobs', () => {
  const HOME = 'https://www.kelpline.example/';
  const isOnSite = (host: string) => /(?:^|\.)kelpline\.example$/u.test(host);
  const pagesOn = (markup: string, at = HOME) => jobsPagesOn(markup, at, isOnSite);

  it.each([
    '/careers',
    '/company/jobs',
    '/join-us',
    '/work-with-us',
    '/we-are-hiring',
    '/open-positions',
    '/karriere',
    '/stellenangebote',
    '/vacatures',
    '/recrutement',
    '/empleo',
    '/vagas',
  ])('goes by a link’s address: %s', (path) => {
    expect(pagesOn(`<a href="${path}">More</a>`)).toEqual([new URL(path, HOME).href]);
  });

  it.each([
    'Careers',
    '<span>We’re</span> hiring',
    'Join our team',
    '<span>Join</span> <span>our team</span>',
    'Work\n   with us',
    'Join&nbsp;us',
    'Work with us',
    'Offene Stellen',
    'Nous rejoindre : recrutement',
    'Trabaja con nosotros',
    'Lavora con noi',
  ])('goes by what a link says: %s', (said) => {
    expect(pagesOn(`<a class="x" href='/a/people'>${said}</a>`)).toEqual([`${HOME}a/people`]);
  });

  it('goes by a host of the site’s own for them, but not once it’s there', () => {
    expect(pagesOn('<a href="https://jobs.kelpline.example">See</a>')).toEqual([
      'https://jobs.kelpline.example/',
    ]);
    const paths = ['/', '/faq', '/life', '/team', '/open-positions'];
    const page = paths.map((href) => `<a href="${href}">See</a>`).join('');
    expect(pagesOn(page, 'https://careers.kelpline.example/start')).toEqual([
      'https://careers.kelpline.example/open-positions',
    ]);
  });

  it.each([
    ['with no quotes', '<a class=nav href=/careers>Careers</a>'],
    ['with a “>” in what’s before it', `<a class="[&>svg]:w-4" href="/careers">Careers</a>`],
    ['with one in single quotes', `<a class='[&>svg]:w-4' href="/careers">Careers</a>`],
    ['after one that isn’t closed', '<a href="/about">About us <a href="/careers">See</a>'],
    [
      'with a like attribute before it',
      '<a data-href="/x" x:href="/y" href="/careers">Careers</a>',
    ],
    [
      'with “href” in the words of another of its attributes',
      '<a title="Set href=/blog" href="/careers">Careers</a>',
    ],
  ])('reads a link %s', (_, page) => {
    expect(pagesOn(page)).toEqual([`${HOME}careers`]);
  });

  it('leaves out other sites, other kinds of link, and the page they’re on', () => {
    const links = [
      'https://tidewater.example/careers',
      'mailto:jobs@kelpline.example',
      'intent://www.kelpline.example/jobs',
      'https://www.kelpline.example/jobs#open',
      'https://[/careers',
    ];
    const page = links.map((href) => `<a href="${href}">Careers</a>`).join('');
    expect(pagesOn(page, 'https://www.kelpline.example/jobs#all')).toEqual([]);
  });

  it('leaves out links that aren’t about jobs, though a word in them is like it', () => {
    const page = `
      <a href="/about"><img src="/careers.webp" alt="">About us</a>
      <a href="/blog/rejoin-us">Our work with ports</a>
      <a href="/shop/subcareer">Rejoin</a>`;
    expect(pagesOn(page)).toEqual([]);
  });

  it('gives each once, three at most, the shortest first', () => {
    const paths = [
      '/careers/night-diver',
      '/careers/purser',
      '/careers#top',
      '/careers',
      '/jobs/9',
    ];
    const page = paths.map((href) => `<a href="${href}">Job</a>`).join('');
    expect(pagesOn(page)).toEqual(['jobs/9', 'careers', 'careers/purser'].map((to) => HOME + to));
  });

  it.each([
    ['another folder', '<base href="/en/">', 'en/careers'],
    ['another folder, among other attributes', "<base target='_top' href=/en/>", 'en/careers'],
    ['nowhere', '<base target="_top">', 'team/careers'],
    ['an address that isn’t one', '<base href="https://[/">', 'team/careers'],
    ['a comment, which says nothing', '<!-- <base href="/en/"> -->', 'team/careers'],
    ['a comment, then a tag', '<!-- <base href="/en/"> --><base href="/no/">', 'no/careers'],
    ['a script that never ends', `<script>'<base href="/en/">'`, 'team/careers'],
    ['a script, which says nothing', `<script>'<base href="/en/">'</script>`, 'team/careers'],
    [
      'a script, then a tag',
      `<script>'<base href="/en/">'</script ><base href=/no/>`,
      'no/careers',
    ],
  ])('reads an address by what the page says they’re by: %s', (_, base, page) => {
    expect(pagesOn(`${base}<a href="careers">Careers</a>`, `${HOME}team/crew`)).toEqual([
      HOME + page,
    ]);
  });

  it('finds none where what they’re by can lead nowhere', () => {
    expect(pagesOn('<base href="about:blank"><a href="careers">Careers</a>')).toEqual([]);
  });

  it('reads an escaped address', () => {
    expect(pagesOn('<a href="/careers?a=1&amp;b=2">Careers</a>')).toEqual([
      `${HOME}careers?a=1&b=2`,
    ]);
  });
});

it.each([
  ['links that never end', '<a href='],
  ['links whose quotes never end', '<a href="'],
  ['links whose quotes are in one another', `<a '"`],
  ['links with none', '<a x '],
  ['tags in a link that never end', '<a href=x><b'],
  ['tags that say what addresses are by and never end', '<base href="'],
  ['scripts that never end', '<script>'],
  ['comments that never end', '<!--'],
  ['signs', '<'],
  ['slashes', '//'],
  ['addresses with nothing after them', 'https://. '],
  ['full stops', '//.'],
  ['ampersands', '&'],
])('reads a long page of %s in no time', (_, piece) => {
  const page = `<a href="/careers">Careers${piece.repeat(300_000 / piece.length)}`;
  const began = performance.now();
  employersOn(page);
  jobsPagesOn(page, 'https://kelpline.example/', () => true);
  expect(performance.now() - began).toBeLessThan(1000);
});
