import { gzipSync } from 'node:zlib';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { find } from './find';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});
const read = (name: string) => JSON.parse(readFileSync(join(folder, name), 'utf8')) as unknown;

/** Common Crawl with these crawls, newest first, each with employers on Ashby by name. */
function web(all: Record<string, string[] | 'down'>) {
  const asked: string[] = [];
  const send: typeof fetch = (input) => {
    const { pathname } = new URL(new Request(input).url);
    if (pathname === '/collinfo.json') {
      return Promise.resolve(Response.json(Object.keys(all).map((id) => ({ id }))));
    }
    const [crawl = '', , file = ''] = pathname.split('/').slice(3);
    const names = all[crawl] ?? 'down';
    if (file === 'cluster.idx') asked.push(crawl);
    if (names === 'down') return Promise.resolve(new Response('', { status: 503 }));
    const lines = names.map((name) => {
      const url = `https://jobs.ashbyhq.com/${name}`;
      return `com,ashbyhq,jobs)/${name} 2027 ${JSON.stringify({ url, status: '200' })}\n`;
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
const on = (...names: string[]) => names.map((name) => ({ board: 'ashby', name }));

describe('find', () => {
  it('adds each employer once, crawl by crawl, and says how many each had', async () => {
    const said: string[] = [];
    const { send } = web({ second: ['northwind', 'harbour'], first: ['harbour', 'kelpline'] });
    await find(folder, (line) => said.push(line), send);

    expect(read('employers.json')).toEqual(on('northwind', 'harbour', 'kelpline'));
    expect(read('crawls.json')).toEqual(['second', 'first']);
    expect(said).toEqual(['second: 2 new, 2 in all', 'first: 1 new, 3 in all']);
  });

  it('reads only the crawls it hasn’t, and leaves what’s known of an employer', async () => {
    const northwind = { board: 'ashby', name: 'northwind', company: 'Northwind Freight' };
    writeFileSync(join(folder, 'employers.json'), JSON.stringify([northwind]));
    writeFileSync(join(folder, 'crawls.json'), JSON.stringify(['first']));
    const { send, asked } = web({ second: ['northwind', 'harbour'], first: ['kelpline'] });
    await find(folder, () => undefined, send);

    expect(asked).toEqual(['second']);
    expect(read('employers.json')).toEqual([northwind, ...on('harbour')]);
    expect(read('crawls.json')).toEqual(['first', 'second']);
  });

  it('keeps what it found before a crawl it can’t read, to go on from there', async () => {
    const { send } = web({ second: ['northwind'], first: 'down' });
    await expect(find(folder, () => undefined, send)).rejects.toThrow('HTTP 503');

    expect(read('employers.json')).toEqual(on('northwind'));
    expect(read('crawls.json')).toEqual(['second']);
  });

  it('reads two years of crawls at most', async () => {
    const names = Array.from({ length: 30 }, (_, index) => `crawl-${String(index)}`);
    const { send, asked } = web(Object.fromEntries(names.map((name) => [name, []])));
    await find(folder, () => undefined, send);
    expect(asked).toEqual(names.slice(0, 24));
  });
});
