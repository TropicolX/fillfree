import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { crawls, employersIn, whoseAre } from './crawl';

const CRAWL = 'CC-MAIN-2027-09';
const INDEXES = `https://data.commoncrawl.org/cc-index/collections/${CRAWL}/indexes`;

/**
 * An address's line in the index: the host from the end and without its "www.", the time, then what
 * the crawl saw.
 */
function row(url: string, status = '200') {
  const { hostname, pathname, search } = new URL(url);
  const path = decodeURI(pathname).toLowerCase();
  const host = hostname
    .replace(/^www\./, '')
    .split('.')
    .reverse()
    .join(',');
  const key = `${host})${path}${search}`;
  return `${key} 20270301090000 ${JSON.stringify({ url, status, mime: 'text/html' })}`;
}

/** A crawl's index with these blocks of lines in one file, and what was asked for. */
function index(...blocks: string[][]) {
  const zipped = blocks.map((lines) => gzipSync(`${lines.join('\n')}\n`));
  const file = Buffer.concat(zipped);
  let from = 0;
  const list = blocks.map((lines, at) => {
    const length = zipped[at]?.length ?? 0;
    const start = lines[0]?.split(' ').slice(0, 2).join(' ') ?? '';
    const line = [start, 'cdx-00001.gz', from, length, at + 1].join('\t');
    from += length;
    return line;
  });
  const asked: string[] = [];
  const send: typeof fetch = (input, init) => {
    const { url, headers } = new Request(input, init);
    const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(headers.get('range') ?? '') ?? [];
    asked.push(url.replace(`${INDEXES}/`, ''));
    if (url === `${INDEXES}/cluster.idx`) return Promise.resolve(new Response(list.join('\n')));
    if (url !== `${INDEXES}/cdx-00001.gz` || start === undefined || end === undefined) {
      return Promise.resolve(new Response('', { status: 404 }));
    }
    const part = file.subarray(Number(start), Number(end) + 1);
    return Promise.resolve(new Response(new Uint8Array(part), { status: 206 }));
  };
  return { send, asked };
}

const BEFORE = row('https://apply.example.com/a');
const AFTER = row('https://zebra.example.org/z');

describe('employersIn', () => {
  it('names each employer a board has a page of, once', async () => {
    const { send } = index([
      BEFORE,
      row('https://jobs.ashbyhq.com/northwind'),
      row('https://jobs.ashbyhq.com/northwind/3f2a9c1e'),
      row('https://apply.workable.com/harbour-ferries/j/7C1D2E3F4A/'),
      row('http://boards.greenhouse.io/brightwater/jobs/4417702', '301'),
      row('https://boards.greenhouse.io/embed/job_board?for=kelpline'),
      row('https://job-boards.eu.greenhouse.io/tidewater'),
      AFTER,
    ]);
    expect((await employersIn(CRAWL, send)).employers).toEqual([
      { board: 'ashby', name: 'northwind' },
      { board: 'workable', name: 'harbour-ferries' },
      { board: 'greenhouse', name: 'brightwater' },
      { board: 'greenhouse', name: 'kelpline' },
      { board: 'greenhouse', name: 'tidewater', eu: true },
    ]);
  });

  it('keeps a name as it’s written on the boards that tell “Harbour” from “harbour”', async () => {
    const hosts = [
      'jobs.lever.co',
      'jobs.ashbyhq.com',
      'apply.workable.com',
      'job-boards.greenhouse.io',
    ];
    const { send } = index(
      [BEFORE],
      hosts.flatMap((host) => ['Harbour', 'harbour'].map((name) => row(`https://${host}/${name}`))),
    );
    expect((await employersIn(CRAWL, send)).employers).toEqual([
      { board: 'lever', name: 'Harbour' },
      { board: 'lever', name: 'harbour' },
      { board: 'ashby', name: 'harbour' },
      { board: 'workable', name: 'Harbour' },
      { board: 'workable', name: 'harbour' },
      { board: 'greenhouse', name: 'harbour' },
    ]);
  });

  it('tells Lever’s EU employers from its others, and takes Greenhouse’s for one', async () => {
    const { send } = index([
      row('https://jobs.eu.lever.co/northwind'),
      row('https://jobs.lever.co/northwind'),
      row('https://job-boards.eu.greenhouse.io/northwind'),
      row('https://job-boards.greenhouse.io/northwind'),
      row('https://boards.greenhouse.io/harbour'),
      row('https://boards.eu.greenhouse.io/harbour'),
    ]);
    expect((await employersIn(CRAWL, send)).employers).toEqual([
      { board: 'lever', name: 'northwind', eu: true },
      { board: 'lever', name: 'northwind' },
      { board: 'greenhouse', name: 'northwind', eu: true },
      { board: 'greenhouse', name: 'harbour', eu: true },
    ]);
  });

  it('names Recruitee’s employers by their hosts, and none by its own pages', async () => {
    const { send } = index([
      BEFORE,
      row('https://harbour.recruitee.com/'),
      row('https://harbour.recruitee.com/o/skipper/c/new'),
      row('https://recruitee.com/pricing'),
      row('https://support.recruitee.com/en/articles/1'),
      row('https://tidewater.recruitee.com/l/en/o/deckhand', '302'),
      row('https://recruiteers.com/a'),
    ]);
    expect((await employersIn(CRAWL, send)).employers).toEqual([
      { board: 'recruitee', name: 'harbour' },
      { board: 'recruitee', name: 'tidewater' },
    ]);
  });

  it('names Teamtailor’s employers so too, those that lead to a site of their own among them', async () => {
    const { send } = index([
      BEFORE,
      row('https://brightwater.teamtailor.com/', '301'),
      row('https://kelpline.teamtailor.com/sv/jobs/12-skeppare'),
      row('https://tidewater.na.teamtailor.com/jobs'),
      row('https://www.teamtailor.com/en/pricing/'),
    ]);
    expect((await employersIn(CRAWL, send)).employers).toEqual([
      { board: 'teamtailor', name: 'brightwater' },
      { board: 'teamtailor', name: 'kelpline' },
      { board: 'teamtailor', name: 'tidewater.na' },
    ]);
  });

  it('names Personio’s once, whichever of its two sites their pages are on', async () => {
    const { send } = index([
      BEFORE,
      row('https://kelpline-ports.jobs.personio.com/job/2904417?language=en'),
      row('https://tidewater.jobs.personio.com/'),
      row('https://harbour.recruitee.com/'),
      row('https://brightwater.jobs.personio.de/job/7'),
      row('https://kelpline-ports.jobs.personio.de/search.json'),
      row('https://www.personio.de/preise/'),
    ]);
    expect((await employersIn(CRAWL, send)).employers).toEqual([
      { board: 'personio', name: 'kelpline-ports' },
      { board: 'personio', name: 'tidewater' },
      { board: 'recruitee', name: 'harbour' },
      { board: 'personio', name: 'brightwater' },
    ]);
  });

  it('gives the hosts employers have on a job system, each once, and none of its own', async () => {
    const { send } = index([
      BEFORE,
      row('https://bamboohr.com/pricing'),
      row('https://help.bamboohr.com/hc/en-us'),
      row('https://embed.bamboohr.com/js/embed.js'),
      row('https://images.kelpline.bamboohr.com/logo'),
      row('https://kelpline.bamboohr.com/careers'),
      row('https://kelpline.bamboohr.com/careers/65'),
      row('https://northwind.bamboohr.com/jobs/', '301'),
      row('https://tidewater.bamboohr.com/careers', '404'),
      row('https://harbour.recruitee.com/'),
    ]);
    expect(await employersIn(CRAWL, send)).toEqual({
      employers: [{ board: 'recruitee', name: 'harbour' }],
      sites: ['kelpline.bamboohr.com', 'northwind.bamboohr.com'],
    });
  });

  it('gives the sites on a system that has all of them on one host, and no customer’s trials', async () => {
    const { send } = index([
      BEFORE,
      row('https://jobs.gem.com/'),
      row('https://jobs.gem.com/careers/am9i-1'),
      row('https://jobs.gem.com/harbour-ats-1/am9i-2'),
      row('https://jobs.gem.com/harbour-sandbox'),
      row('https://jobs.gem.com/kelpline/am9i-3'),
      row('https://jobs.gem.com/kelpline/am9i-4'),
      row('https://jobs.gem.com/northwind-com'),
      row('https://jobs.gem.com/robots.txt'),
      // Those there are found on its own pages.
      row('https://www.workatastartup.com/companies/tidewater'),
    ]);
    expect((await employersIn(CRAWL, send)).sites).toEqual([
      'jobs.gem.com/kelpline',
      'jobs.gem.com/northwind-com',
    ]);
  });

  it('gives those whose addresses there have something else first', async () => {
    const id = '4f0e8a52-0c1d-4b7e-9a36-1d2c3b4a5e6f';
    const { send } = index([
      BEFORE,
      row('https://recruiting.paylocity.com/recruiting/jobs/Details/4402/Kelpline/Ystad'),
      row(`https://recruiting.paylocity.com/Recruiting/Jobs/All/${id.toUpperCase()}/Kelpline`),
      row(`https://recruiting.paylocity.com/recruiting/jobs/All/${id}`),
    ]);
    expect((await employersIn(CRAWL, send)).sites).toEqual([`recruiting.paylocity.com/${id}`]);
  });

  it('gives those on a host with “www.” by it, however their addresses are written', async () => {
    const { send } = index([
      row('http://applitrack.com/Kelpton/OnlineApp/default.aspx'),
      row('https://www.applitrack.com/kelpwick/onlineapp/jobpostings/view.asp?all=1'),
      row('https://www.applitrack.com/pellworth-sd/onlineapp/'),
      row('https://www.applitrack.com/clear.gif'),
      row('https://a1.applitrack.com/saltmarsh/onlineapp/'),
    ]);
    expect((await employersIn(CRAWL, send)).sites).toEqual([
      'www.applitrack.com/kelpton',
      'www.applitrack.com/kelpwick',
      'www.applitrack.com/pellworth-sd',
    ]);
  });

  it('takes nobody by the address of a system that names its own', () => {
    expect(whoseAre().add('https://www.workatastartup.com/tidewater')).toBe(false);
  });

  it('goes on past an address that can’t be read', async () => {
    const broken = `com,bamboohr,harbour)/ 2027 ${JSON.stringify({ url: 'https://[', status: '200' })}`;
    const { send } = index([broken, row('https://northwind.bamboohr.com/careers')]);
    expect((await employersIn(CRAWL, send)).sites).toEqual(['northwind.bamboohr.com']);
  });

  it('leaves out pages that weren’t there, and pages that name nobody', async () => {
    const { send } = index([
      row('https://jobs.ashbyhq.com/gone', '404'),
      row('https://jobs.ashbyhq.com/'),
      row('https://apply.workable.com/j/7C1D2E3F4A'),
      row('https://boards.greenhouse.io/robots.txt', '500'),
    ]);
    expect((await employersIn(CRAWL, send)).employers).toEqual([]);
  });

  it('leaves out names no employer could have', async () => {
    const { send } = index([
      row('https://boards.greenhouse.io/north%2Fwind'),
      row(`https://boards.greenhouse.io/embed/job_board?for=${'n'.repeat(101)}`),
      row('https://boards.greenhouse.io/northwind'),
    ]);
    expect((await employersIn(CRAWL, send)).employers).toEqual([
      { board: 'greenhouse', name: 'northwind' },
    ]);
  });

  it('reads an address with a “{” in it', async () => {
    const { send } = index([row('https://jobs.ashbyhq.com/northwind/{job}')]);
    expect((await employersIn(CRAWL, send)).employers).toEqual([
      { board: 'ashby', name: 'northwind' },
    ]);
  });

  it('asks only for the blocks that can hold a board’s addresses', async () => {
    const { send, asked } = index(
      [row('https://island.co/a')],
      // Lever's and Ashby's first addresses are in blocks that start before them.
      [row('https://jobs.kelp.co/a'), row('https://jobs.lever.co/northwind')],
      [row('https://jobs.lever.co/tidewater'), row('https://abacus.com/a')],
      [row('https://arbor.com/a')],
      [row('https://jobs.asda.com/a'), row('https://jobs.ashbyhq.com/kelpline')],
      // Workable's and Greenhouse's would come after this one's first.
      [row('https://news.example.com/a')],
      [row('https://zebra.example.xyz/z')],
      [row('https://zoo.example.xyz/z')],
    );
    expect((await employersIn(CRAWL, send)).employers.map(({ name }) => name)).toEqual([
      'northwind',
      'tidewater',
      'kelpline',
    ]);
    expect(asked).toEqual(['cluster.idx', ...Array<string>(4).fill('cdx-00001.gz')]);
  });

  it('reads only the hosts it’s given, and asks for no other’s blocks', async () => {
    const { send, asked } = index(
      [row('https://jobs.lever.co/tidewater')],
      [row('https://abbey.com/a'), row('https://jobs.ashbyhq.com/kelpline')],
      [row('https://apply.workable.com/harbour')],
      [row('https://zebra.example.org/z')],
    );
    expect((await employersIn(CRAWL, send, ['com,ashbyhq,jobs)/'])).employers).toEqual([
      { board: 'ashby', name: 'kelpline' },
    ]);
    expect(asked).toEqual(['cluster.idx', 'cdx-00001.gz']);
  });

  it('reads a board in the index’s last block', async () => {
    const { send } = index([BEFORE], [row('https://job-boards.greenhouse.io/northwind')]);
    expect((await employersIn(CRAWL, send)).employers).toEqual([
      { board: 'greenhouse', name: 'northwind' },
    ]);
  });

  it('fails where a part of the index can’t be had, and never gives what it has so far', async () => {
    const { send } = index([row('https://jobs.ashbyhq.com/northwind')]);
    const half: typeof fetch = (input, init) =>
      new Request(input).url.endsWith('.gz')
        ? Promise.resolve(new Response('', { status: 503 }))
        : send(input, init);
    await expect(employersIn(CRAWL, half)).rejects.toThrow('HTTP 503');
  });
});

describe('crawls', () => {
  it('names them as the index lists them, newest first', async () => {
    const send: typeof fetch = (input) =>
      Promise.resolve(
        new Request(input).url === 'https://index.commoncrawl.org/collinfo.json'
          ? Response.json([{ id: CRAWL }, { id: 'CC-MAIN-2027-05' }])
          : new Response('', { status: 404 }),
      );
    expect(await crawls(send)).toEqual([CRAWL, 'CC-MAIN-2027-05']);
  });
});
