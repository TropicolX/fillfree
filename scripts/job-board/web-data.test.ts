import { describe, expect, it } from 'vitest';
import { sitesIn } from './web-data';
import { jobsPage, quad, webOf } from './web-data.fixture';

/* The sites in a crawl's data, from made-up lines of it. */

const SITE = 'https://careers.northwind.example';
const read = (...lines: string[]) => sitesIn('part_0', webOf({ part_0: lines }).send);
const TYPE = '<http://www.w3.org/1999/02/22-rdf-syntax-ns#type>';
const JOB = '<http://schema.org/JobPosting>';

describe('the sites in a crawl’s data', () => {
  it('each have their jobs counted, by company, and their pages by how they’re written', async () => {
    const seen = await read(
      ...jobsPage(`${SITE}/jobs/1`, { title: 'Software Engineer', company: 'Northwind Freight' }),
      ...jobsPage(
        `${SITE}/jobs`,
        { title: 'Cook', company: ' Northwind freight ' },
        { title: 'Backend Developer', company: 'Northwind Ports' },
      ),
      ...jobsPage('http://jobs.kelpline.example/2', { title: 'Deckhand' }),
    );
    expect(seen).toEqual([
      {
        host: 'careers.northwind.example',
        page: `${SITE}/jobs/1`,
        jobs: 3,
        companies: new Map([
          ['northwind freight', 2],
          ['northwind ports', 1],
        ]),
        shapes: new Map([
          ['jobs/*', 1],
          ['jobs', 1],
        ]),
      },
      {
        host: 'jobs.kelpline.example',
        page: 'http://jobs.kelpline.example/2',
        jobs: 1,
        companies: new Map(),
        shapes: new Map([['*', 1]]),
      },
    ]);
  });

  it('are read from each way the same is written', async () => {
    const page = `${SITE}/jobs/3`;
    const [seen] = await read(
      // Another of the vocabulary's addresses, a name for a title, and a company in words.
      quad('_:a', TYPE, '<https://schema.org/JobPosting>', page),
      quad('_:a', '<https://schema.org/name>', '"Software Engineer"@en-gb', page),
      quad('_:a', 'hiringOrganization', '"N\\u00F8rthwind \\"Freight\\""', page),
      // One after what it's about, with a company that has an address of its own.
      quad('<https://northwind.example/#org>', 'name', '"Northwind	Freight"', page),
      quad(
        '<https://northwind.example/#b>',
        'hiringOrganization',
        '<https://northwind.example/#org>',
        page,
      ),
      quad('<https://northwind.example/#b>', 'title', '"Kelp\\end Backend Developer"', page),
      quad('<https://northwind.example/#b>', 'title', '"Cook"', page),
      quad('<https://northwind.example/#b>', TYPE, JOB, page),
    );
    expect(seen).toMatchObject({ jobs: 2 });
    expect(seen?.companies).toEqual(
      new Map([
        ['nørthwind "freight"', 1],
        ['northwind freight', 1],
      ]),
    );
  });

  it('are read whole from a long file, whatever its letters', async () => {
    // Enough of a letter that takes two bytes for the file to be cut in the middle of one.
    const company = `Fj${'ø'.repeat(200)}rd`;
    const pages = Array.from({ length: 3000 }, (_, i) =>
      jobsPage(`${SITE}/jobs/${String(i)}`, { title: 'Software Engineer', company }),
    );
    const [seen, ...others] = await read(...pages.flat());
    expect(others).toEqual([]);
    expect(seen).toMatchObject({ jobs: 3000 });
    expect(seen?.companies).toEqual(new Map([[company.toLowerCase(), 3000]]));
  });

  it('have no company from what isn’t one', async () => {
    const page = `${SITE}/jobs/5`;
    const [seen] = await read(
      quad('_:a', TYPE, JOB, page),
      quad('_:a', 'title', '<https://northwind.example/software-engineer>', page),
      quad('_:a', 'description', '"Software Engineer"', page),
      quad('_:a', 'hiringOrganization', '_:b', page),
      quad('_:b', TYPE, '<http://schema.org/Organization>', page),
    );
    expect(seen).toMatchObject({ jobs: 1, companies: new Map() });
  });

  it('have the ways their pages are written counted, but only so many of them', async () => {
    const job = { title: 'Cook' };
    const [seen] = await read(
      ...[
        ...Array.from({ length: 120 }, (_, i) => jobsPage(`${SITE}/${'k'.repeat(i + 1)}/1`, job)),
        ...[jobsPage(`${SITE}/k/2`, job), jobsPage(`${SITE}/crew/3`, job)],
      ].flat(),
    );
    expect([seen?.jobs, seen?.shapes.size]).toEqual([122, 100]);
    expect(seen?.shapes.get('k/*')).toBe(2);
  });

  it('are none of those whose pages have no job, no address or half a line', async () => {
    const seen = await read(
      quad('_:a', TYPE, '<http://schema.org/Organization>', SITE),
      quad('_:a', 'name', '"Northwind Freight"', SITE),
      ...jobsPage('not an address', { title: 'Software Engineer' }),
      '_:a <http://schema.org/title>',
      '',
      `_:a ${TYPE} <${SITE}/>`,
    );
    expect(seen).toEqual([]);
  });

  it('tell two pages’ things apart, though they’re called the same', async () => {
    const [seen] = await read(
      ...jobsPage(`${SITE}/jobs/1`, { title: 'Software Engineer', company: 'Northwind Freight' }),
      ...jobsPage(`${SITE}/jobs/2`, { title: 'Cook' }),
    );
    expect(seen).toMatchObject({ jobs: 2, companies: new Map([['northwind freight', 1]]) });
    expect([...(seen?.companies.values() ?? [])]).toEqual([1]);
  });

  it('are an error where the file isn’t there, or breaks off', async () => {
    const { send, asked } = webOf({});
    await expect(sitesIn('part_7', send)).rejects.toThrow('HTTP 503');
    expect(asked).toEqual(['part_7']);
    const whole = await webOf({ part_0: jobsPage(SITE, { title: 'Cook' }) }).send(
      'https://data.example/JobPosting/part_0.gz',
    );
    const half = (await whole.bytes()).slice(0, 60);
    await expect(sitesIn('part_0', () => Promise.resolve(new Response(half)))).rejects.toThrow();
  });
});
