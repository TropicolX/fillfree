import { describe, expect, it } from 'vitest';
import { thingsOn } from './microdata';

const JOB = 'itemscope itemtype="https://schema.org/JobPosting"';
const job = (held: string, tag = 'div') => thingsOn(`<${tag} ${JOB}>${held}</${tag}>`);

describe('the things a page’s markup names', () => {
  it('are what each tag in them says, by its words or its content', () => {
    const held = `<h1 itemprop="title">Harbour <b>Pilot</b>  &amp; Crew</h1><p>Not marked</p>
      <meta itemprop="datePosted" content="2027-01-04">
      <time itemprop="validThrough" datetime="2027-02-01">In a month</time>`;
    expect(job(held)).toEqual([
      {
        '@type': ['https://schema.org/JobPosting'],
        title: 'Harbour Pilot & Crew',
        datePosted: '2027-01-04',
        validThrough: '2027-02-01',
      },
    ]);
  });

  it('are in one another, as the tags are', () => {
    const place = (town: string) =>
      `<span itemprop="jobLocation" itemscope itemtype="http://schema.org/Place">
        <span itemprop="address" itemscope><meta itemprop="addressLocality" content="${town}"></span>
      </span>`;
    const [one] = job(`${place('Haarlem')}${place('Kelpwick')}<b itemprop="title">Cook</b>`);
    expect(one).toMatchObject({
      title: 'Cook',
      jobLocation: [
        { address: { addressLocality: 'Haarlem' } },
        { '@type': ['http://schema.org/Place'], address: { addressLocality: 'Kelpwick' } },
      ],
    });
  });

  it('have a description as it’s marked up, the longest there is', () => {
    const held = '<p>Bring <span>ships</span> in.</p>';
    const [one] = job(
      ['We’re by the sea.', held, '']
        .map((d) => `<span itemprop="description">${d}</span>`)
        .join(''),
    );
    expect(one?.['description']).toBe(held);
  });

  it('are alone where there’s one, whatever words there were for it before', () => {
    const [one] = job(`<b itemprop="hiringOrganization">Kelpline</b>
      <div itemprop="hiringOrganization" itemscope><b itemprop="name">Kelpline Ports</b></div>
      <b itemprop="hiringOrganization">Kelpline</b>`);
    expect(one?.['hiringOrganization']).toEqual({ '@type': [''], name: 'Kelpline Ports' });
    const place = (town: string) =>
      `<i itemprop="jobLocation" itemscope content="Ystad"><b itemprop="name">${town}</b></i>`;
    const said = `${place('Haarlem')}${place('Kelpwick')}<b itemprop="jobLocation">Ystad</b>`;
    expect(job(said)[0]?.['jobLocation']).toMatchObject([
      { name: 'Haarlem' },
      { name: 'Kelpwick' },
    ]);
  });

  it('are named by the first word on each', () => {
    const [one] = job('<b itemprop="title">Cook</b><b itemprop="title name">Pastry chef</b>');
    expect(one).toMatchObject({ title: 'Cook', name: 'Pastry chef' });
  });

  it.each([
    '<h1 itemprop="title"></h1>',
    '<meta itemprop="title" content=" ">',
    '<a itemprop="title" href="/"><img src="cook.png" alt="Cook"></a>',
  ])('are named by the next where the first has no words: %s', (first) => {
    expect(job(`${first}<b itemprop="title">Cook</b><b itemprop="title">Chef</b>`)).toMatchObject([
      { title: 'Cook' },
    ]);
  });

  it.each([
    ['<meta itemprop="description" content="<p>Bring ships in.</p>">', '<p>Bring ships in.</p>'],
    ["<meta content = '<b>Ships</b>' itemprop=description>", '<b>Ships</b>'],
    ['<meta itemprop="description" content="At sea for <5 years">', 'At sea for <5 years'],
  ])('have a description with markup in an attribute: %s', (tag, description) => {
    expect(job(`${tag}<b itemprop="title">Cook</b>`)).toMatchObject([
      { title: 'Cook', description },
    ]);
  });

  it('are in one another to twenty deep, and past that a page didn’t close them', () => {
    const page = '<div itemprop="a" itemscope><b itemprop="b">'.repeat(50);
    const depthOf = (thing: unknown): number =>
      typeof thing === 'object' && thing !== null && 'a' in thing ? 1 + depthOf(thing.a) : 1;
    const [one, ...others] = thingsOn(page);
    expect([depthOf(one), others]).toEqual([20, []]);
    // Each that says it's of no other starts again.
    expect(thingsOn(`${page}<div itemscope>${page}`).map(depthOf)).toEqual([20, 20]);
  });

  it('are each on their own where one doesn’t say it’s of the other', () => {
    const things = thingsOn(
      `<div ${JOB}><b itemprop="title">Cook</b><div itemscope itemtype="https://schema.org/Thing">
        <b itemprop="name">Kelpline</b></div></div><b itemprop="title">Nobody’s</b>
      <div ${JOB}><b itemprop="title">Purser</b></div>`,
    );
    expect(things).toMatchObject([{ title: 'Cook' }, { name: 'Kelpline' }, { title: 'Purser' }]);
    expect(things).toHaveLength(3);
  });

  it.each([
    ['in single quotes, or none', "<meta itemprop='title' content=Cook>"],
    ['in capitals', '<META ITEMPROP="title" CONTENT="Cook">'],
    ['after another like it', '<meta data-content="x" itemprop="title" content="Cook">'],
    ['before the same again', '<meta itemprop="title" content="Cook" content="Chef">'],
    ['after one that has them in it', `<b title="<i itemprop='x' itemscope>" itemprop=title>Cook`],
    ['before a sign in quotes', '<b title="a > b" itemprop="title">Cook</b>'],
    ['with a quote that has no other', '<b class=it’s" itemprop="title">Cook</b>'],
    ['after one in capitals', '<B itemprop="title">Cook</b> Chef'],
    ['before a comment with no end', '<b itemprop="title">Cook<!-- s</b>'],
    [
      'past a tag that holds nothing',
      '<link itemprop="title" href="/cook">Chef <b itemprop="title">Cook</b>',
    ],
    ['past a comment', '<!-- <b itemprop="title">Chef</b> --><b itemprop="title">Cook</b>'],
    ['past a script', '<script>"<b itemprop=title>Chef</b>"</script><b itemprop="title">Cook</b>'],
    ['past a style', '<STYLE>/*<b itemprop=title>Chef</b>*/</STYLE><b itemprop="title">Cook</b>'],
    ['with a tag of its name in it', '<b itemprop="title"><b>Co</b>ok</b><b>s</b>'],
    [
      'with one in it that isn’t closed',
      '<b itemprop="title"><i itemprop="name">Cook</b> Chef</i>',
    ],
    ['where nothing closes it', '<b itemprop="title">Cook'],
  ])('are read %s', (_, held) => {
    const [one] = thingsOn(`<div ${JOB}>${held}`);
    expect(String(one?.['title']).replace('Co ok', 'Cook')).toBe('Cook');
  });

  it('are there though it’s said that they’re of another, where they’re in none', () => {
    const page = '<DIV ITEMPROP="mainEntity" ITEMSCOPE><b itemprop="title">Cook</b></DIV>';
    expect(thingsOn(page)).toEqual([{ '@type': [''], title: 'Cook' }]);
  });

  it('have no words from a tag that holds nothing', () => {
    const [one] = job('<link itemprop="name" href="/cook"><b itemprop="title">Cook</b>');
    expect(one).toEqual({ '@type': ['https://schema.org/JobPosting'], title: 'Cook' });
  });

  it('are none on a page that marks none', () => {
    expect(
      thingsOn('<h1 class="itemprop">Cook</h1><p title="itemscope">We’re by the sea.'),
    ).toEqual([]);
  });

  it.each([
    ['comments', '<!--'],
    ['scripts', '<script '],
    ['scripts with no end', '<script>'],
    ['quotes', '<a title="'],
    ['quotes in turn', `<a b='"`],
    ['quotes with tags in them', '<a b="<'],
    ['quotes after quotes', `<a b='<a c="`],
    ['values', '<a b="c" '],
    ['spaces', '<a b=      '],
    ['tags', '<b '],
    ['things in things', `<div ${JOB} itemprop="a">`],
    ['names', '<b itemprop="title">'],
    ['jobs with a name', `<div ${JOB}><b itemprop="title">Cook`],
    ['descriptions', '<p itemprop="description">Bring ships in.'],
    ['places', '<i itemprop="jobLocation" itemscope></i>'],
    ['tags to close', '</div>'],
    ['tags in tags', '<div>'],
  ])('are found as fast after many %s that nothing closes', (_, piece) => {
    const page = `<div ${JOB}><b itemprop="title">Cook</b>${piece.repeat(50_000)}`;
    const from = performance.now();
    expect(thingsOn(page)[0]?.['title']).toBe('Cook');
    expect(performance.now() - from).toBeLessThan(1000);
  });
});
