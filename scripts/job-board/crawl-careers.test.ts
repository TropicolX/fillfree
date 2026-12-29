import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { findCrawled } from './crawl-careers';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'crawl-careers-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

const CRAWL = 'CC-MAIN-2027-09';
const ARCHIVE = 'https://data.commoncrawl.org';

/** A page with a job at a company on it, none where it's not said. */
const jobAt = (company?: string) => {
  const hiringOrganization = company === undefined ? undefined : { name: company };
  const job = { '@type': 'JobPosting', title: 'Night Pilot', hiringOrganization };
  return `<script type="application/ld+json">${JSON.stringify(job)}</script>`;
};
const NO_JOB = '<h1>Night Pilot</h1>';

/** What each page of the web had when the crawl read it, by its address. */
type Web = Record<string, string>;

/**
 * An archive with a crawl of some pages, its index in one file for each few of them. What was asked
 * for is by its path there, a page's without which part of the file it's in.
 */
function archive(...indexes: Web[]) {
  const files = new Map<string, Buffer>();
  const paths = indexes.map((web, i) => {
    const warc = `crawl-data/${CRAWL}/${String(i)}.warc.gz`;
    let pages = Buffer.alloc(0);
    const lines = Object.entries(web).map(([url, page]) => {
      const record = `WARC/1.0\r\nWARC-Type: response\r\n\r\nHTTP/1.1 200 OK\r\nServer: x\r\n\r\n${page}`;
      const zipped = gzipSync(record);
      const { hostname, pathname } = new URL(url);
      const key = `${hostname.split('.').reverse().join(',')})${pathname}`;
      const [offset, length] = [String(pages.length), String(zipped.length)];
      pages = Buffer.concat([pages, zipped]);
      const saw = { url, status: '200', 'mime-detected': 'text/html' };
      return `${key} 20270301090000 ${JSON.stringify({ ...saw, filename: warc, offset, length })}`;
    });
    files.set(warc, pages);
    const path = `cc-index/collections/${CRAWL}/indexes/cdx-0000${String(i)}.gz`;
    files.set(path, gzipSync(`${lines.join('\n')}\n`));
    return path;
  });
  const others = [`cc-index/collections/${CRAWL}/metadata.yaml`, `cc-index/${CRAWL}/cluster.idx`];
  files.set(`crawl-data/${CRAWL}/cc-index.paths.gz`, gzipSync([...others, ...paths].join('\n')));
  const asked: string[] = [];
  const send: typeof fetch = (input, init) => {
    const { url, headers } = new Request(input, init);
    const path = url.replace(`${ARCHIVE}/`, '');
    asked.push(path);
    const file = files.get(path);
    if (file === undefined) return Promise.resolve(new Response('', { status: 404 }));
    const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(headers.get('range') ?? '') ?? [];
    const part = from === undefined ? file : file.subarray(Number(from), Number(to) + 1);
    return Promise.resolve(new Response(new Uint8Array(part)));
  };
  return { send, asked };
}

const ALL = { at: 1, of: 1 };
const found = (share = '1-of-1'): unknown =>
  JSON.parse(readFileSync(join(folder, 'crawled', `${CRAWL}.${share}.json`), 'utf8'));
/** The hosts of the careers sites among some pages. */
const hosts = async (web: Web) => {
  await findCrawled(folder, CRAWL, ALL, archive(web).send);
  return Object.keys(found() as object).toSorted();
};

describe('the careers sites in a crawl', () => {
  it('are those with a job on a page that looks like one’s, with how its address is written', async () => {
    const { send } = archive({
      'https://brightwater.example/careers/night-pilot': NO_JOB,
      'https://kelpline.example/blog/night-pilot': jobAt('Kelpline'),
      'https://northwind.example/crew/careers/night-pilot': jobAt('Northwind Freight'),
      'https://northwind.example/jobs/purser-104232': NO_JOB,
      'https://northwind.example/jobs/night-pilot-104233': jobAt('Northwind Freight'),
      'https://northwind.example/jobs/ships-cook-104235': jobAt('Northwind Freight'),
    });
    expect(await findCrawled(folder, CRAWL, ALL, send)).toBe(
      `${CRAWL}.1-of-1: 1 careers sites of the 2 with pages like a job’s, in 1 files; 0 pages unread`,
    );
    expect(found()).toEqual({ 'northwind.example': ['jobs/*'] });
  });

  it('are one employer’s, or its site’s own among others', async () => {
    const on = (host: string, ...companies: (string | undefined)[]): Web =>
      Object.fromEntries(
        companies.map((name, i) => [`https://${host}/jobs/pilot-${String(i)}`, jobAt(name)]),
      );
    const its = {
      ...on('careers.kelpline.example', 'Kelpline', 'Kelpline Ports', 'Tidewater'),
      ...on('klp.example', 'Quiet Harbour', 'Quiet Harbour GmbH'),
      ...on('tidewater.co.uk', 'Tidewater Nets', 'Brightwater'),
    };
    const others = {
      ...on('harbourjobs.example', 'Kelpline', 'Tidewater', 'Brightwater'),
      ...on('nobody.example', undefined, undefined),
      ...on('pilots.example', 'Kelpline', 'Tidewater', 'Kelpline'),
    };
    expect(await hosts({ ...its, ...others })).toEqual([
      'careers.kelpline.example',
      'klp.example',
      'tidewater.co.uk',
    ]);
  });

  it('are none that are left out, whose pages aren’t opened either', async () => {
    const { send, asked } = archive({
      'https://northwind.breezy.hr/jobs/night-pilot': jobAt('Northwind Freight'),
      'https://northwind.bamboohr.com/jobs/night-pilot': jobAt('Northwind Freight'),
    });
    await findCrawled(folder, CRAWL, ALL, send);
    expect(found()).toEqual({});
    expect(asked.filter((path) => path.endsWith('.warc.gz'))).toEqual([]);
  });

  it('are a share of them, by the files of its index', async () => {
    const site = (host: string) => ({ [`https://${host}/jobs/night-pilot`]: jobAt('Northwind') });
    const { send, asked } = archive(...['a.example', 'b.example', 'c.example'].map(site));
    await findCrawled(folder, CRAWL, { at: 1, of: 2 }, send);
    await findCrawled(folder, CRAWL, { at: 2, of: 2 }, send);
    expect(readdirSync(join(folder, 'crawled')).toSorted()).toEqual([
      `${CRAWL}.1-of-2.json`,
      `${CRAWL}.2-of-2.json`,
    ]);
    expect(found('1-of-2')).toEqual({ 'a.example': ['jobs/*'], 'c.example': ['jobs/*'] });
    expect(found('2-of-2')).toEqual({ 'b.example': ['jobs/*'] });
    expect(asked.filter((path) => path.includes('cdx-'))).toHaveLength(3);
  });

  it('are none in a file of its index with no such page, which is no failure', async () => {
    const { send } = archive({ 'https://kelpline.example/': NO_JOB }, {});
    const said = await findCrawled(folder, CRAWL, ALL, send);
    expect(said).toContain('0 careers sites of the 0 with pages like a job’s, in 2 files');
  });

  it('aren’t told where a file of its index can’t be read to its end', async () => {
    const { send } = archive({ 'https://kelpline.example/jobs/night-pilot': jobAt('Kelpline') });
    const cut: typeof fetch = async (input, init) => {
      const answer = await send(input, init);
      if (!new Request(input).url.includes('cdx-')) return answer;
      return new Response((await answer.arrayBuffer()).slice(0, -9));
    };
    await expect(findCrawled(folder, CRAWL, ALL, cut)).rejects.toThrow('Couldn’t look through');
  });

  /** What a run says, however long it waits between, or why it failed. */
  async function inNoTime(send: typeof fetch): Promise<string> {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    let said = '';
    void findCrawled(folder, CRAWL, ALL, send).then(
      (words) => {
        said = words;
      },
      (error: unknown) => {
        said = String(error);
      },
    );
    while (said === '') {
      await vi.advanceTimersByTimeAsync(1000);
      await new Promise((next) => setImmediate(next));
    }
    return said;
  }
  const SITES = {
    'https://kelpline.example/jobs/night-pilot': jobAt('Kelpline'),
    'https://northwind.example/jobs/night-pilot': jobAt('Northwind Freight'),
  };

  it('are found where something didn’t come at first', async () => {
    const { send, asked } = archive(SITES);
    const tried = new Map<string, number>();
    // Everything but the list of files is refused the first two times.
    const busy: typeof fetch = (input, init) => {
      const { url, headers } = new Request(input, init);
      const what = `${url} ${headers.get('range') ?? ''}`;
      tried.set(what, (tried.get(what) ?? 0) + 1);
      const isRefused = !url.endsWith('paths.gz') && (tried.get(what) ?? 0) < 3;
      return isRefused ? Promise.resolve(new Response('', { status: 503 })) : send(input, init);
    };
    const said = await inNoTime(busy);
    expect(said).toContain('2 careers sites of the 2 with pages like a job’s');
    expect(said).toContain('; 0 pages unread');
    expect(asked).toHaveLength(4);
  });

  it('are found without a page that never comes, but not without a file of the index', async () => {
    const { send } = archive(SITES);
    const without =
      (what: RegExp): typeof fetch =>
      (input, init) => {
        const { url, headers } = new Request(input, init);
        const isRefused = what.test(`${url} ${headers.get('range') ?? ''}`);
        return isRefused ? Promise.reject(new TypeError('terminated')) : send(input, init);
      };
    const said = await inNoTime(without(/warc\.gz bytes=0-/));
    expect(said).toContain('1 careers sites of the 2 ');
    expect(said).toContain('; 1 pages unread');
    expect(found()).toEqual({ 'northwind.example': ['jobs/*'] });
    expect(await inNoTime(without(/cdx-/))).toBe('TypeError: terminated');
  });
});
