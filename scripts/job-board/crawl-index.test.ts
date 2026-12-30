import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { findPages } from './crawl-index';

let folder = '';
/** Where a file of the index is while it's read. */
let temporary = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'crawl-index-'));
  temporary = join(folder, 'tmp');
  mkdirSync(temporary);
  vi.stubEnv('TMPDIR', temporary);
});
afterEach(() => {
  vi.unstubAllEnvs();
  // However it went, no file is left behind: they're long.
  expect(readdirSync(temporary)).toEqual([]);
  rmSync(folder, { recursive: true });
});

const CRAWL = 'CC-MAIN-2027-09';
const ARCHIVE = 'https://data.commoncrawl.org';

/** A page's line in the index. */
function lineOf(url: string): string {
  const { hostname, pathname } = new URL(url);
  const key = `${hostname.split('.').reverse().join(',')})${pathname}`;
  const saw = { url, status: '200', 'mime-detected': 'text/html' };
  const at = { filename: 'crawl-data/a.warc.gz', offset: '4096', length: '900' };
  return `${key} 20270301090000 ${JSON.stringify({ ...saw, ...at })}`;
}

/** An archive with a crawl's index, in one file for each few pages. */
function archive(...indexes: string[][]) {
  const files = new Map<string, Buffer>();
  const paths = indexes.map((pages, i) => {
    const path = `cc-index/collections/${CRAWL}/indexes/cdx-0000${String(i)}.gz`;
    files.set(path, gzipSync(pages.map((page) => `${lineOf(page)}\n`).join('')));
    return path;
  });
  const others = [`cc-index/collections/${CRAWL}/metadata.yaml`, `cc-index/${CRAWL}/cluster.idx`];
  files.set(`crawl-data/${CRAWL}/cc-index.paths.gz`, gzipSync([...others, ...paths].join('\n')));
  const asked: string[] = [];
  const send: typeof fetch = (input) => {
    const path = new Request(input).url.replace(`${ARCHIVE}/`, '');
    asked.push(path);
    const file = files.get(path);
    if (file === undefined) return Promise.resolve(new Response('', { status: 404 }));
    return Promise.resolve(new Response(new Uint8Array(file)));
  };
  return { send, asked };
}

const ALL = { at: 1, of: 1 };
const found = (share = '1-of-1') =>
  JSON.parse(readFileSync(join(folder, 'pages', `${share}.json`), 'utf8')) as { host: string }[];
const hosts = (share?: string) => found(share).map(({ host }) => host);

describe('the sites with jobs in a crawl’s index', () => {
  it('are those with a page that looks like a job’s, with where the crawl has it', async () => {
    const { send } = archive([
      'https://kelpline.example/blog/night-pilot',
      'https://northwind.example/careers/night-pilot',
      'https://northwind.example/careers/ships-cook',
      'https://northwind.example/crew/careers/night-pilot',
    ]);
    expect(await findPages(folder, CRAWL, ALL, { send })).toBe(
      `${CRAWL}, 1-of-1: 1 sites with 2 pages like a job’s, and 0 more with a list of jobs, in 1 files of its index`,
    );
    const at = { file: 'crawl-data/a.warc.gz', from: 4096, length: 900 };
    const some = ['night-pilot', 'ships-cook'].map((name) => ({
      ...at,
      address: `https://northwind.example/careers/${name}`,
    }));
    expect(found()).toEqual([{ host: 'northwind.example', pages: 2, some }]);
  });

  it('are those too that have a list of jobs alone, and are counted apart', async () => {
    const { send } = archive([
      'https://kelpline.example/careers',
      'https://northwind.example/careers',
      'https://northwind.example/careers/night-pilot',
      'https://tidewater.example/en/jobs',
    ]);
    expect(await findPages(folder, CRAWL, ALL, { send })).toContain(
      '1 sites with 1 pages like a job’s, and 2 more with a list of jobs, in 1 files',
    );
    expect(hosts()).toEqual(['kelpline.example', 'northwind.example', 'tidewater.example']);
  });

  it('are only those with a page where the lists aren’t asked for', async () => {
    const { send } = archive([
      'https://kelpline.example/careers',
      'https://northwind.example/careers',
      'https://northwind.example/careers/night-pilot',
    ]);
    expect(await findPages(folder, CRAWL, ALL, { send, withLists: false })).toContain(
      '1 sites with 1 pages like a job’s, and 1 more with a list of jobs, which are left out, in 1 files',
    );
    expect(hosts()).toEqual(['northwind.example']);
  });

  it('are none that are left out, or whose jobs come from their boards', async () => {
    const { send } = archive([
      'https://kelpline.teamtailor.com/jobs',
      'https://kelpline.breezy.hr/jobs',
      'https://northwind.bamboohr.com/jobs/night-pilot',
      'https://northwind.breezy.hr/jobs/night-pilot',
      'https://northwind.teamtailor.com/jobs/482137-night-pilot',
      'http://northwind.jobs.personio.de/job/482137',
    ]);
    await findPages(folder, CRAWL, ALL, { send });
    expect(found()).toEqual([]);
  });

  it('are a share of them, by the files of its index', async () => {
    const sites = ['a.example', 'b.example', 'c.example', 'd.example', 'e.example'];
    const { send, asked } = archive(...sites.map((site) => [`https://${site}/jobs/night-pilot`]));
    await findPages(folder, CRAWL, { at: 1, of: 2 }, { send });
    await findPages(folder, CRAWL, { at: 2, of: 2 }, { send });
    expect(readdirSync(join(folder, 'pages')).toSorted()).toEqual(['1-of-2.json', '2-of-2.json']);
    expect(hosts('1-of-2').toSorted()).toEqual(['a.example', 'c.example', 'e.example']);
    expect(hosts('2-of-2').toSorted()).toEqual(['b.example', 'd.example']);
    expect(asked.filter((path) => path.includes('cdx-'))).toHaveLength(5);
  });

  it('are none in a file of it with no such page, which is no failure', async () => {
    const { send } = archive(['https://kelpline.example/'], []);
    const said = await findPages(folder, CRAWL, ALL, { send });
    expect(said).toContain(
      '0 sites with 0 pages like a job’s, and 0 more with a list of jobs, in 2 files',
    );
  });

  it('aren’t told where a file of it can’t be read to its end', async () => {
    const { send } = archive(['https://kelpline.example/jobs/night-pilot']);
    const cut: typeof fetch = async (input) => {
      const answer = await send(input);
      if (!new Request(input).url.includes('cdx-')) return answer;
      return new Response((await answer.arrayBuffer()).slice(0, -9));
    };
    await expect(findPages(folder, CRAWL, ALL, { send: cut })).rejects.toThrow(
      'Couldn’t look through',
    );
  });

  describe('that doesn’t come at once', () => {
    /** An index of two files, each refused some times before it comes. */
    function refusing(times: number) {
      const { send } = archive(
        ['https://kelpline.example/jobs/night-pilot'],
        ['https://northwind.example/jobs/night-pilot'],
      );
      const tried = new Map<string, number[]>();
      const busy: typeof fetch = (input) => {
        const { url } = new Request(input);
        const at = [...(tried.get(url) ?? []), Date.now()];
        tried.set(url, at);
        return at.length <= times
          ? Promise.resolve(new Response('', { status: 503 }))
          : send(input);
      };
      return { busy, tried };
    }
    /** What a run says, however long it waits between, or why it failed. */
    async function inNoTime(send: typeof fetch): Promise<string> {
      vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      let said = '';
      void findPages(folder, CRAWL, ALL, { send }).then(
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

    it('is asked for again, ten seconds later at the soonest', async () => {
      const { busy, tried } = refusing(2);
      expect(await inNoTime(busy)).toContain('2 sites with 2 pages');
      const waits = [...tried.values()].map((at) =>
        at.slice(1).map((time, i) => time - (at[i] ?? 0)),
      );
      // The list of its files, and each of the two.
      expect(waits).toEqual([1, 2, 3].map(() => [10_000, 30_000]));
    });

    it('fails the share where it never does, once the files in hand have come', async () => {
      const names = ['a', 'b', 'c', 'd', 'e'];
      const { send, asked } = archive(
        ...names.map((name) => [`https://${name}.example/jobs/1000`]),
      );
      // The first is refused for the last time after 100 seconds, and the two beside it take longer.
      const slow: typeof fetch = async (input) => {
        const { url } = new Request(input);
        const answer = await send(input);
        if (url.endsWith('cdx-00000.gz')) return new Response('', { status: 503 });
        if (url.includes('cdx-')) await new Promise((done) => setTimeout(done, 150_000));
        return answer;
      };
      expect(await inNoTime(slow)).toContain('HTTP 503');
      const files = asked.flatMap((path) => /cdx-(\d+)/.exec(path)?.slice(1) ?? []);
      expect(files).toEqual(['00000', '00001', '00002', '00000', '00000', '00000']);
      expect(existsSync(join(folder, 'pages'))).toBe(false);
    });
  });
});
