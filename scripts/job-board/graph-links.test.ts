import { mkdirSync, mkdtempSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sitesLinking } from './graph-links';
import { linkedGraph } from './web-graph.fixture';

/** Where the graph's files are while they're read. */
let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'graph-links-'));
  mkdirSync(join(folder, 'tmp'));
  vi.stubEnv('TMPDIR', join(folder, 'tmp'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  // However it went, none is left behind: they're long. Neither of these goes where one is.
  rmdirSync(join(folder, 'tmp'));
  rmdirSync(folder);
});

const GRAPH = 'cc-main-2027-jan-feb-mar';
/** The sites that link to a board in a graph with these links, its hosts in two files. */
async function linking(...links: [from: string, to: string][][]) {
  const hosts = [...new Set(links.flat(2))];
  const half = Math.ceil(hosts.length / 2);
  const { send } = linkedGraph(GRAPH, [hosts.slice(0, half), hosts.slice(half)], links);
  return { sites: await sitesLinking(GRAPH, send), send };
}

describe('the sites that link to a board in a web graph', () => {
  it('are those with a link to one where every employer is on the same host', async () => {
    const { sites } = await linking(
      [
        ['www.kelpline.example', 'jobs.lever.co'],
        ['www.kelpline.example', 'boards.greenhouse.io'],
        ['careers.northwind.example', 'jobs.ashbyhq.com'],
        ['tidewater.example', 'kelpline.example'],
        // A board's other hosts have no employer's page, and these only look like the one that has.
        ['tidewater.example', 'www.lever.co'],
        ['tidewater.example', 'help.jobs.lever.co'],
        ['tidewater.example', 'jobs.lever.co.tidewater.example'],
        ['tidewater.example', 'jobs.co-lever'],
      ],
      [
        ['harbour.example', 'job-boards.eu.greenhouse.io'],
        ['kelpwick.example', 'www.applitrack.com'],
        ['pellworth.example', 'applitrack.com'],
        ['saltmarsh.example', 'help.applitrack.com'],
        // Each employer on Teamtailor has a host of its own, which names it already.
        ['brightwater.example', 'brightwater.teamtailor.com'],
        ['jobs.lever.co', 'klp.example'],
      ],
    );
    expect(sites).toEqual([
      'careers.northwind.example',
      'harbour.example',
      'kelpwick.example',
      'pellworth.example',
      'www.kelpline.example',
    ]);
  });

  it('are none of the boards’ own, or of those left out, and one with “www.” and without', async () => {
    const { sites } = await linking([
      ['www.lever.co', 'jobs.lever.co'],
      ['boards.greenhouse.io', 'job-boards.greenhouse.io'],
      ['kelpline.teamtailor.com', 'jobs.lever.co'],
      ['kelpline.bamboohr.com', 'jobs.lever.co'],
      ['www.indeed.com', 'jobs.lever.co'],
      ['kelpline.example', 'jobs.lever.co'],
      ['www.kelpline.example', 'jobs.lever.co'],
    ]);
    expect(sites).toEqual(['kelpline.example']);
  });

  it('are none where nothing links to one', async () => {
    const { sites } = await linking([['kelpline.example', 'tidewater.example']]);
    expect(sites).toEqual([]);
  });

  it('aren’t told where a file of its links can’t be read to its end', async () => {
    const { send } = await linking([['kelpline.example', 'jobs.lever.co']]);
    const cut: typeof fetch = async (input) => {
      const answer = await send(input);
      if (!new Request(input).url.includes('/edges/')) return answer;
      return new Response((await answer.arrayBuffer()).slice(0, -9));
    };
    await expect(sitesLinking(GRAPH, cut)).rejects.toThrow('Couldn’t look through');
  });
});
