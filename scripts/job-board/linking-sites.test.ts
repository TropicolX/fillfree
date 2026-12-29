import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Answer, Ask } from './ask';
import { readLinking } from './linking-sites';
import { readLinks } from './page-links';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'linking-sites-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

const GRAPH = 'cc-main-2027-jan-feb-mar';
const link = (at: string, says = 'Our crew') => `<a href="${at}">${says}</a>`;
const PILOT = 'https://jobs.lever.co/kelpline/3f2b8c1e-5a7d-4e90-9b16-2c8d7f4a1e05';

/** One that leads to another address. */
const leading = (from: string): Answer => ({ kind: 'answered', data: '', from });

/** What's at some addresses, a page by its markup. There's nothing at any other. */
type Web = Record<string, string | Answer>;

/** Reads some sites of a web, and gives what was said, who was found and what was asked for. */
async function linking(hosts: string[], web: Web) {
  writeFileSync(join(folder, 'linking.json'), JSON.stringify(hosts));
  const asked: string[] = [];
  const ask: Ask = (address, what, within) => {
    expect(within).toEqual({ once: true });
    expect(what).toBe(address.endsWith('/robots.txt') ? 'file' : 'lead');
    asked.push(address.replace('https://', ''));
    const there = web[address] ?? { kind: 'gone' };
    return Promise.resolve(typeof there === 'string' ? { kind: 'answered', data: there } : there);
  };
  const said = await readLinking(folder, GRAPH, ask);
  const { employers, sites } = readLinks(folder, GRAPH);
  return { said, asked, employers: employers.map(({ name }) => name).toSorted(), sites };
}

describe('the sites that link to a board', () => {
  it('are read from the front page on, until one of their pages links to somebody', async () => {
    const { said, asked, employers, sites } = await linking(
      ['kelpline.example', 'tidewater.example', 'quiet.example'],
      {
        'https://kelpline.example/': link('/crew') + link('/jobs') + link('/jobs/life'),
        'https://kelpline.example/jobs': link('/jobs/life') + link('/jobs/crew'),
        'https://kelpline.example/jobs/life':
          link('/jobs') + link('/jobs/crew') + link('/jobs/openings'),
        'https://kelpline.example/jobs/openings': link(PILOT) + link('/jobs/pilot'),
        'https://tidewater.example/':
          link('/jobs') + link('https://tidewater.bamboohr.com/careers') + link('/pricing'),
        'https://quiet.example/': link('/crew') + link('https://jobs.lever.co'),
      },
    );
    expect(said).toBe(
      `${GRAPH}: 3 of the 3 sites could be read, and 2 link to somebody: ` +
        '1 employers with a board, and 1 on job systems',
    );
    expect([employers, sites]).toEqual([['kelpline'], ['tidewater.bamboohr.com']]);
    // Nothing twice, and nothing once somebody's found, nor of a site with nothing about jobs.
    expect(asked.filter((page) => page.startsWith('kelpline'))).toEqual([
      'kelpline.example/robots.txt',
      ...['', 'jobs', 'jobs/life', 'jobs/crew', 'jobs/openings'].map(
        (page) => `kelpline.example/${page}`,
      ),
    ]);
    expect(asked.filter((page) => !page.startsWith('kelpline')).toSorted()).toEqual([
      ...['quiet.example/', 'quiet.example/robots.txt'],
      ...['tidewater.example/', 'tidewater.example/robots.txt'],
    ]);
  });

  it('are followed to their other hosts, and to a board they lead straight to', async () => {
    const { asked, employers } = await linking(['blog.northwind.example', 'jobs.klp.example'], {
      'https://blog.northwind.example/':
        link('https://careers.northwind.example/') + link('https://harbour.example/jobs'),
      'https://careers.northwind.example/': leading('https://jobs.ashbyhq.com/northwind'),
      'https://jobs.klp.example/': leading('https://apply.workable.com/klp/'),
    });
    expect(employers).toEqual(['klp', 'northwind']);
    expect(asked).toContain('careers.northwind.example/robots.txt');
    expect(asked.some((page) => page.startsWith('harbour'))).toBe(false);
  });

  it('are followed to the board they lead everything to, their robots.txt too', async () => {
    const all = leading('https://jobs.lever.co/kelpline');
    const { employers } = await linking(['careers.kelpline.example'], {
      'https://careers.kelpline.example/robots.txt': {
        ...all,
        data: '<h1>Kelpline</h1>',
      } as Answer,
      'https://careers.kelpline.example/': all,
    });
    expect(employers).toEqual(['kelpline']);
  });

  it('are followed to where a page of theirs is now, by the rules of the website it’s on', async () => {
    const shut = 'User-agent: *\nDisallow: /jobs';
    const { said, asked, employers } = await linking(
      ['kelpline.example', 'tidewater.example', 'klp.example', 'quiet.example'],
      {
        'https://kelpline.example/': leading('https://kelpline.example/en/'),
        'https://kelpline.example/en/': leading('https://www.kelpline.example/en/'),
        'https://www.kelpline.example/en/': link(PILOT),
        'https://tidewater.example/': leading('https://www.indeed.com/tidewater'),
        'https://www.indeed.com/tidewater': link(PILOT),
        'https://klp.example/robots.txt': shut,
        'https://klp.example/': leading('https://klp.example/jobs'),
        'https://klp.example/jobs': link(PILOT),
        'https://quiet.example/': leading('https://quiet.example/'),
      },
    );
    expect(employers).toEqual(['kelpline']);
    expect(said).toContain('1 of the 4 sites could be read, and 1 link to somebody');
    expect(asked).toContain('www.kelpline.example/robots.txt');
    expect(asked).not.toContain('www.indeed.com/tidewater');
    expect(asked).not.toContain('klp.example/jobs');
    // One that leads to itself is left in the end.
    expect(asked.filter((page) => page === 'quiet.example/')).toHaveLength(6);
  });

  it('are asked for three pages of each depth at most, two links deep', async () => {
    const pages = (from: string) =>
      ['a', 'b', 'c', 'd'].map((name) => link(`${from}/${name}`)).join('');
    const deep = (page: string) => [`https://klp.example/jobs${page}`, pages(`/jobs${page}`)];
    const names = ['a', 'b', 'c', 'd'];
    const { asked } = await linking(['klp.example'], {
      'https://klp.example/': pages('/jobs'),
      ...(Object.fromEntries([
        ...names.map((one) => deep(`/${one}`)),
        ...names.flatMap((one) => names.map((two) => deep(`/${one}/${two}`))),
      ]) as Web),
    });
    expect(asked.slice(2)).toEqual(
      ['a', 'b', 'c', 'a/a', 'a/b', 'a/c'].map((page) => `klp.example/jobs/${page}`),
    );
  });

  it('are read only as their robots.txt and their terms let a program', async () => {
    const shut = 'User-agent: *\nDisallow: /jobs';
    const web: Web = {
      'https://kelpline.example/robots.txt': shut,
      'https://kelpline.example/': link('/jobs'),
      'https://kelpline.example/jobs': link(PILOT),
      'https://tidewater.example/robots.txt': 'User-agent: *\nCrawl-delay: 90',
      'https://tidewater.example/': link(PILOT),
      'https://klp.example/robots.txt': { kind: 'failed', why: 'HTTP 503' },
      'https://klp.example/': link(PILOT),
      'https://quiet.example/robots.txt': leading('https://www.indeed.com/robots.txt'),
      'https://www.indeed.com/': link(PILOT),
    };
    const hosts = ['kelpline', 'tidewater', 'klp', 'quiet'].map((name) => `${name}.example`);
    const { said, asked, employers } = await linking(hosts, web);
    expect(employers).toEqual([]);
    expect(said).toContain('1 of the 4 sites could be read, and 0 link to somebody');
    expect(asked.filter((page) => !page.endsWith('/robots.txt'))).toEqual(['kelpline.example/']);
  });

  it('are read where a page of another breaks', async () => {
    const { said, employers } = await linking(['quiet.example', 'kelpline.example'], {
      'https://quiet.example/': { kind: 'answered', data: Object.create(null) as unknown },
      'https://kelpline.example/': link(PILOT),
    });
    expect(employers).toEqual(['kelpline']);
    expect(said.split('\n')).toEqual([
      expect.stringContaining('1 of the 2 sites could be read, and 1 link to somebody'),
      '  TypeError: Cannot convert object to primitive value',
    ]);
  });
});
