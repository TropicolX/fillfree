import { gzipSync } from 'node:zlib';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ON_SITES } from './careers-shares';
import { find } from './find';
import { writeLinks } from './page-links';
import { webGraph } from './web-graph.fixture';

const ASHBY = 'com,ashbyhq,jobs)/';
const WORKABLE = 'com,workable,apply)/';
const BAMBOOHR = 'com,bamboohr,';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});
const read = (name: string) => JSON.parse(readFileSync(join(folder, name), 'utf8')) as unknown;

/**
 * Common Crawl with these crawls, newest first, each with employers on Ashby, Workable and BambooHR,
 * and these web graphs, each with its hosts.
 */
function web(all: Record<string, string[] | 'down'>, linked: Record<string, string[]> = {}) {
  const asked: string[] = [];
  const send: typeof fetch = (input, init) => {
    const { pathname } = new URL(new Request(input).url);
    const [from] = [all, linked].filter(
      (_, at) => pathname === ['/collinfo.json', '/graphinfo.json'][at],
    );
    if (from !== undefined) {
      return Promise.resolve(Response.json(Object.keys(from).map((id) => ({ id }))));
    }
    const graph = /^\/projects\/hyperlinkgraph\/([\w-]+)\//.exec(pathname)?.[1];
    if (graph !== undefined) {
      if (pathname.endsWith('.paths.gz')) asked.push(graph);
      return webGraph(graph, linked[graph] ?? []).send(input, init);
    }
    const [crawl = '', , file = ''] = pathname.split('/').slice(3);
    const names = all[crawl] ?? 'down';
    if (file === 'cluster.idx') asked.push(crawl);
    if (names === 'down') return Promise.resolve(new Response('', { status: 503 }));
    const lines = names
      .flatMap((name) => [
        `jobs.ashbyhq.com/${name}`,
        `apply.workable.com/${name}`,
        `${name}.bamboohr.com/careers`,
      ])
      .map((page) => {
        const [host = '', path = ''] = page.split('/');
        const said = JSON.stringify({ url: `https://${page}`, status: '200' });
        return `${host.split('.').reverse().join(',')})/${path} 2027 ${said}\n`;
      });
    const block = gzipSync(lines.join(''));
    return Promise.resolve(
      file === 'cluster.idx'
        ? new Response(`com,ashbyhq,jobs)/ 2027\tcdx.gz\t0\t${String(block.length)}\t1`)
        : new Response(new Uint8Array(block), { status: 206 }),
    );
  };
  return { send, asked };
}
const on = (...names: string[]) => names.map((name) => ({ board: 'ashby' as const, name }));
/** The same web on a day the server with the lists of crawls and graphs doesn't answer. */
const withoutLists =
  (send: typeof fetch): typeof fetch =>
  (input, init) =>
    new URL(new Request(input).url).hostname === 'index.commoncrawl.org'
      ? Promise.reject(new TypeError('fetch failed'))
      : send(input, init);
/** Finds the employers on Ashby alone, or on other hosts. */
const findOn = (
  send: typeof fetch,
  hosts = [ASHBY],
  say: (line: string) => void = () => undefined,
) => find(folder, say, send, hosts);

describe('find', () => {
  it('adds each employer once, crawl by crawl, and says how many each had', async () => {
    const said: string[] = [];
    const { send } = web({ second: ['northwind', 'harbour'], first: ['harbour', 'kelpline'] });
    await findOn(send, [ASHBY], (line) => said.push(line));

    expect(read('employers.json')).toEqual(on('northwind', 'harbour', 'kelpline'));
    expect(read('crawls.json')).toEqual({ second: [ASHBY], first: [ASHBY] });
    expect(said).toEqual([
      'second: 2 new, 2 in all; on job systems, 0 and 0',
      'first: 1 new, 3 in all; on job systems, 0 and 0',
    ]);
  });

  it('adds the sites on job systems too, each once, crawl by crawl', async () => {
    const said: string[] = [];
    const { send } = web({ second: ['northwind', 'harbour'], first: ['harbour', 'kelpline'] });
    await findOn(send, [BAMBOOHR], (line) => said.push(line));
    expect(read('on-systems.json')).toEqual(
      ['northwind', 'harbour', 'kelpline'].map((name) => `${name}.bamboohr.com`),
    );
    expect(said.at(-1)).toBe('first: 0 new, 0 in all; on job systems, 1 and 3');

    // A later crawl adds to them.
    const { send: later } = web({ third: ['kelpline', 'tidewater'], second: [], first: [] });
    await findOn(later, [BAMBOOHR]);
    expect(read('on-systems.json')).toHaveLength(4);
    expect(read('employers.json')).toEqual([]);
  });

  it('reads a system’s own list of its employers once a month', async () => {
    const CAREERPLUG = 'com,careerplug,';
    const asked: string[] = [];
    const { send: crawled } = web({});
    const send: typeof fetch = (input, init) => {
      const { hostname, pathname } = new URL(new Request(input).url);
      if (hostname !== 's3.amazonaws.com') return crawled(input, init);
      asked.push(pathname);
      const page = 'https://app.careerplug.com/https://kelpline.careerplug.org/accounts/7';
      return Promise.resolve(new Response(`<urlset><url><loc>${page}</loc></url></urlset>`));
    };
    const said: string[] = [];
    const on = (day: string) =>
      find(folder, (line) => said.push(line), send, [CAREERPLUG], Date.parse(day));
    await on('2027-01-04');
    expect(read('on-systems.json')).toEqual(['kelpline.careerplug.com']);
    expect(said).toEqual([
      'careerplug.com’s own list, 2027-01: 0 new, 0 in all; on job systems, 1 and 1',
    ]);

    await on('2027-01-30');
    expect(asked).toHaveLength(1);
    await on('2027-02-01');
    expect(asked).toHaveLength(2);
    expect(said).toHaveLength(2);
  });

  it('reads the other systems’ lists where one can’t be read, and fails for that one', async () => {
    const { send: crawled } = web({});
    const answers: Record<string, () => Response> = {
      apscareerportal_com: () => new Response('', { status: 403 }),
      otrecruit_com: () => {
        const page = 'https://app.otrecruit.com/https://kelpline.otrecruit.com/accounts/7';
        return new Response(`<urlset><url><loc>${page}</loc></url></urlset>`);
      },
    };
    const asked: string[] = [];
    const send: typeof fetch = (input, init) => {
      const { hostname, pathname } = new URL(new Request(input).url);
      const [, , name = ''] = pathname.split('/');
      const answer = answers[name];
      if (hostname !== 's3.amazonaws.com' || answer === undefined) return crawled(input, init);
      asked.push(name);
      return Promise.resolve(answer());
    };
    const both = ['com,apscareerportal,', 'com,otrecruit,'];
    const again = () => find(folder, () => undefined, send, both, Date.parse('2027-01-04'));
    await expect(again()).rejects.toThrow(/apscareerportal_com/);
    expect(read('on-systems.json')).toEqual(['kelpline.otrecruit.com']);
    // Only the one that failed is asked for again.
    await expect(again()).rejects.toThrow(/apscareerportal_com/);
    expect(asked).toEqual(['apscareerportal_com', 'otrecruit_com', 'apscareerportal_com']);
  });

  it('reads only the crawls it hasn’t, and leaves what’s known of an employer', async () => {
    const northwind = { board: 'ashby', name: 'northwind', company: 'Northwind Freight' };
    writeFileSync(join(folder, 'employers.json'), JSON.stringify([northwind]));
    writeFileSync(join(folder, 'crawls.json'), JSON.stringify({ first: [ASHBY] }));
    const { send, asked } = web({ second: ['northwind', 'harbour'], first: ['kelpline'] });
    await findOn(send);

    expect(asked).toEqual(['second']);
    expect(read('employers.json')).toEqual([northwind, ...on('harbour')]);
    expect(read('crawls.json')).toEqual({ first: [ASHBY], second: [ASHBY] });
  });

  it('reads a crawl again for a board that’s new here, and only for that one', async () => {
    const { send, asked } = web({ second: ['northwind'], first: ['harbour'] });
    await findOn(send);
    // Ashby's are taken out once their boards are gone, and one stays out.
    writeFileSync(join(folder, 'employers.json'), JSON.stringify(on('northwind')));
    await findOn(send, [ASHBY, WORKABLE]);

    expect(asked).toEqual(['second', 'first', 'second', 'first']);
    expect(read('employers.json')).toEqual([
      ...on('northwind'),
      { board: 'workable', name: 'northwind' },
      { board: 'workable', name: 'harbour' },
    ]);
    const both = [ASHBY, WORKABLE];
    expect(read('crawls.json')).toEqual({ second: both, first: both });
    await findOn(send, both);
    expect(asked).toHaveLength(4);
  });

  it('adds those a web graph has a host of too, and reads each graph once', async () => {
    const said: string[] = [];
    const linked = { 'jan-feb': ['kelpline.bamboohr.com', 'tidewater.bamboohr.com'] };
    const { send, asked } = web({ first: ['kelpline'] }, linked);
    await findOn(send, [ASHBY, BAMBOOHR], (line) => said.push(line));

    expect(read('on-systems.json')).toEqual(['kelpline.bamboohr.com', 'tidewater.bamboohr.com']);
    // Ashby's employers are all on one host, which a graph says nothing more of.
    expect(read('crawls.json')).toEqual({ first: [ASHBY, BAMBOOHR], 'jan-feb': [BAMBOOHR] });
    expect(said.at(-1)).toBe('jan-feb: 0 new, 1 in all; on job systems, 1 and 2');
    await findOn(send, [ASHBY, BAMBOOHR]);
    expect(asked).toEqual(['first', 'jan-feb']);
  });

  it('reads a year of web graphs at most, and none where no employer has a host of its own', async () => {
    const names = Array.from({ length: 14 }, (_, index) => `graph-${String(index)}`);
    const { send, asked } = web({}, Object.fromEntries(names.map((name) => [name, ['zoo.com']])));
    await findOn(send);
    expect(asked).toEqual([]);
    await findOn(send, [BAMBOOHR]);
    expect(asked).toEqual(names.slice(0, 12));
  });

  it('adds those that a crawl’s pages link to, each once, on a day the crawls can’t be read too', async () => {
    const said: string[] = [];
    const say = (line: string) => said.push(line);
    const links = (crawl: string, names: string[], sites: string[] = []) => {
      mkdirSync(join(folder, 'crawled'), { recursive: true });
      writeLinks(join(folder, 'crawled'), crawl, { employers: on(...names), sites });
    };
    writeFileSync(join(folder, 'employers.json'), JSON.stringify(on('northwind')));
    links('first', ['northwind', 'harbour'], ['kelpline.bamboohr.com']);
    links('second', ['harbour', 'tidewater']);
    const { send } = web({ third: 'down' });
    await expect(findOn(send, [ASHBY], say)).rejects.toThrow('HTTP 503');
    expect(read('employers.json')).toEqual(on('northwind', 'harbour', 'tidewater'));
    expect(read('on-systems.json')).toEqual(['kelpline.bamboohr.com']);

    // One that's taken out once its board is gone stays out, and what's found since is added.
    writeFileSync(join(folder, 'employers.json'), JSON.stringify(on('northwind', 'tidewater')));
    links('first', ['northwind', 'harbour'], ['kelpline.bamboohr.com', 'klp.bamboohr.com']);
    links('second', ['harbour', 'tidewater', 'klp']);
    await expect(findOn(send, [ASHBY], say)).rejects.toThrow('HTTP 503');
    expect(read('employers.json')).toEqual(on('northwind', 'tidewater', 'klp'));
    expect(read('on-systems.json')).toEqual(['kelpline.bamboohr.com', 'klp.bamboohr.com']);
    expect(said).toEqual([
      'links in first: 1 new, 2 in all; on job systems, 1 and 1',
      'links in second: 1 new, 3 in all; on job systems, 0 and 1',
      'links in first: 0 new, 2 in all; on job systems, 1 and 2',
      'links in second: 1 new, 3 in all; on job systems, 0 and 2',
    ]);
  });

  it('adds those that the careers sites it has read link to', async () => {
    mkdirSync(join(folder, 'careers'));
    const links = { employers: on('northwind'), sites: ['kelpline.bamboohr.com'] };
    writeLinks(join(folder, 'careers'), ON_SITES, links);
    const said: string[] = [];
    await findOn(web({}).send, [ASHBY], (line) => said.push(line));
    expect(read('employers.json')).toEqual(on('northwind'));
    expect(read('on-systems.json')).toEqual(['kelpline.bamboohr.com']);
    expect(said).toEqual(['links in careers sites: 1 new, 1 in all; on job systems, 1 and 1']);
  });

  it('takes a list of crawls alone as read for the first four boards', async () => {
    writeFileSync(join(folder, 'crawls.json'), JSON.stringify(['first']));
    const { send, asked } = web({ second: [], first: ['kelpline'] });
    await findOn(send, [ASHBY, WORKABLE]);
    expect(asked).toEqual(['second']);
    await findOn(send, [ASHBY, WORKABLE, 'com,example,jobs)/']);
    expect(asked).toEqual(['second', 'second', 'first']);
  });

  it('keeps what it found before a crawl it can’t read, to go on from there', async () => {
    const { send } = web({ second: ['northwind'], first: 'down' });
    await expect(findOn(send)).rejects.toThrow('HTTP 503');

    expect(read('employers.json')).toEqual(on('northwind'));
    expect(read('crawls.json')).toEqual({ second: [ASHBY] });
  });

  it('goes by the crawls and the graphs it had where their lists can’t be read', async () => {
    const [older, newer] = ['CC-MAIN-2027-05', 'CC-MAIN-2027-09'];
    const graph = 'cc-main-2027-jan-feb-mar';
    const known = { [older]: [ASHBY], [newer]: [ASHBY], [graph]: [] };
    writeFileSync(join(folder, 'crawls.json'), JSON.stringify({ ...known, 'links in a': ['b'] }));
    const all = web(
      { [older]: ['northwind'], [newer]: ['harbour'] },
      { [graph]: ['kelpline.bamboohr.com'] },
    );
    const without = withoutLists(all.send);
    const said: string[] = [];
    await findOn(without, [ASHBY, BAMBOOHR], (line) => said.push(line));
    expect(all.asked).toEqual([newer, older, graph]);
    expect(read('on-systems.json')).toEqual(
      ['harbour', 'northwind', 'kelpline'].map((name) => `${name}.bamboohr.com`),
    );
    expect(said).toContain('TypeError: fetch failed, so it goes by the 2 it had');
    // With none known there's nothing to go by.
    writeFileSync(join(folder, 'crawls.json'), '{}');
    await expect(findOn(without)).rejects.toThrow('fetch failed');
  });

  it('takes the graphs it had by the month they end in, and the newest dozen', async () => {
    const graphs = [
      'cc-main-2027-oct-nov-dec',
      'cc-main-2027-sep-oct-nov',
      'cc-main-2027-aug-sep-oct',
      'cc-main-2027-jul-aug-sep',
      'cc-main-2027-jun-jul-aug',
      'cc-main-2027-may-jun-jul',
      'cc-main-2027-apr-may-jun',
      'cc-main-2027-mar-apr-may',
      'cc-main-2027-feb-mar-apr',
      'cc-main-2027-jan-feb-mar',
      'cc-main-2026-27-dec-jan-feb',
      'cc-main-2026-27-nov-dec-jan',
      'cc-main-2026-oct-nov-dec',
    ];
    const known = Object.fromEntries(graphs.toReversed().map((graph) => [graph, []]));
    writeFileSync(join(folder, 'crawls.json'), JSON.stringify({ 'CC-MAIN-2027-51': [], ...known }));
    const all = web({ 'CC-MAIN-2027-51': [] }, Object.fromEntries(graphs.map((one) => [one, []])));
    await findOn(withoutLists(all.send), [BAMBOOHR]);
    expect(all.asked).toEqual(['CC-MAIN-2027-51', ...graphs.slice(0, 12)]);
  });

  it('reads two years of crawls at most', async () => {
    const names = Array.from({ length: 30 }, (_, index) => `crawl-${String(index)}`);
    const { send, asked } = web(Object.fromEntries(names.map((name) => [name, []])));
    await findOn(send);
    expect(asked).toEqual(names.slice(0, 24));
  });
});
