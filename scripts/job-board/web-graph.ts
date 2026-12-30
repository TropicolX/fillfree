import { pipeline } from 'node:stream/promises';
import { constants, createGunzip, gunzipSync } from 'node:zlib';
import { got, linesOf, whoseAre, type Seen } from './crawl';

/*
 * The employers with a host of their own on a board or a job system, found in Common Crawl's web
 * graph: it has each host that a page the crawls read leads to, so those they never read are in it
 * too. Its hosts are some 50 files of them in order, their names from the end, so all of a board's
 * are in one or two. A new graph comes out about once a month, over the three newest crawls.
 */

const GRAPHS = 'https://index.commoncrawl.org/graphinfo.json';
const FILES = 'https://data.commoncrawl.org';

/** The web graphs there are, newest first. */
export async function graphs(send: typeof fetch = fetch): Promise<string[]> {
  const all = (await (await got(GRAPHS, send)).json()) as { id: string }[];
  return all.map(({ id }) => id);
}

/** The host of a graph's line: its number there, and its name from the end. */
const hostOf = (line = '') => line.slice(line.indexOf('\t') + 1);

/** How much of a file is asked for to see its first line. */
const START = 4096;

/** The first host of a file, which is unzipped only as far as was asked for. */
async function firstOf(address: string, send: typeof fetch): Promise<string> {
  const answer = await got(address, send, `bytes=0-${String(START - 1)}`);
  const start = gunzipSync(await answer.arrayBuffer(), { finishFlush: constants.Z_SYNC_FLUSH });
  return hostOf(start.toString('utf8').split('\n')[0]);
}

/** The files that can hold hosts whose names start in one of some ways. */
async function filesOf(
  graph: string,
  starts: readonly string[],
  send: typeof fetch,
): Promise<string[]> {
  const list = await got(
    `${FILES}/projects/hyperlinkgraph/${graph}/host/${graph}-host-vertices.paths.gz`,
    send,
  );
  const files = gunzipSync(await list.arrayBuffer())
    .toString('utf8')
    .split('\n')
    .filter(Boolean);
  const all: { address: string; first: string }[] = [];
  for (const file of files) {
    const address = `${FILES}/${file}`;
    all.push({ address, first: await firstOf(address, send) });
  }
  return all
    .filter(({ first }, at) => {
      const next = all[at + 1]?.first;
      return starts.some(
        (start) => first < `${start}\x7f` && (next === undefined || next >= start),
      );
    })
    .map(({ address }) => address);
}

/** The hosts that a graph has whose names from the end start in one of some ways ("com.varbi."). */
export async function hostsIn(
  graph: string,
  send: typeof fetch,
  starts: readonly string[],
): Promise<string[]> {
  const found: string[] = [];
  for (const address of await filesOf(graph, starts, send)) {
    const { body } = await got(address, send);
    if (body === null) throw new Error(`Nothing at ${address}`);
    await pipeline(body, createGunzip(), async (chunks: AsyncIterable<Uint8Array>) => {
      for await (const line of linesOf(chunks)) {
        const host = hostOf(line);
        if (!starts.some((start) => host.startsWith(start))) continue;
        found.push(host.split('.').reverse().join('.'));
      }
    });
  }
  return found;
}

/**
 * The employers a graph has hosts of on some of the boards and the systems, each once. The hosts are
 * as `crawl.ts` has them, and only one that each employer's own are under says who they are.
 */
export async function employersLinked(
  graph: string,
  send: typeof fetch,
  hosts: readonly string[],
): Promise<Seen> {
  const { add, seen } = whoseAre();
  const starts = hosts.map((host) => host.replaceAll(',', '.'));
  for (const host of await hostsIn(graph, send, starts)) add(`https://${host}/`);
  return seen();
}
