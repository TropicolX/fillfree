import { gunzipSync } from 'node:zlib';
import { postingAt } from '../../src/boards/posting';
import { Employer } from '../../src/feed/employer-board';
import { keyOf, type OnBoard } from './collect';

/*
 * The employers with a board, found in Common Crawl's index of the public web: no board lists its
 * employers, but each has pages of its own, named in their addresses. A crawl's index is some 300
 * files of addresses in order, in compressed blocks of 3,000, with a list of where each block
 * starts. So a board's addresses are a few dozen blocks out of a million, each asked for alone.
 * A new crawl comes out about once a month.
 */

const CRAWLS = 'https://index.commoncrawl.org/collinfo.json';
const indexOf = (crawl: string) =>
  `https://data.commoncrawl.org/cc-index/collections/${crawl}/indexes`;

/**
 * The boards' hosts, as the index has them: from the end, and in order. On Personio, Recruitee and
 * Teamtailor each employer has a host of its own, so their lines are how all of theirs start.
 */
export const HOSTS: readonly string[] = [
  'co,lever,eu,jobs)/',
  'co,lever,jobs)/',
  'com,ashbyhq,jobs)/',
  'com,personio,jobs,',
  'com,recruitee,',
  'com,teamtailor,',
  'com,workable,apply)/',
  'de,personio,jobs,',
  'io,greenhouse,boards)/',
  'io,greenhouse,eu,boards)/',
  'io,greenhouse,eu,job-boards)/',
  'io,greenhouse,job-boards)/',
];
/** After every address of a host. */
const END = '\x7f';

/** A block of the index: the file it's in, and where. */
interface Block {
  file: string;
  from: number;
  length: number;
}

/** What a request gave, or an error: a crawl read in part would look like one with fewer employers. */
async function got(address: string, send: typeof fetch, range?: string): Promise<Response> {
  const headers = { 'user-agent': 'job-board-collector/1.0', ...(range && { range }) };
  const answer = await send(address, { headers });
  if (!answer.ok) throw new Error(`HTTP ${String(answer.status)} from ${address}`);
  return answer;
}

/** The crawls there are, newest first. */
export async function crawls(send: typeof fetch = fetch): Promise<string[]> {
  const all = (await (await got(CRAWLS, send)).json()) as { id: string }[];
  return all.map(({ id }) => id);
}

/** A stream's lines, one at a time. */
async function* linesOf(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = '';
  for await (const chunk of body) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
    rest = lines.pop() ?? '';
    yield* lines;
  }
  if (rest !== '') yield rest;
}

/** The blocks that hold some hosts' addresses. A block's line says its first address. */
async function blocksOf(
  crawl: string,
  hosts: readonly string[],
  send: typeof fetch,
): Promise<Block[]> {
  const { body } = await got(`${indexOf(crawl)}/cluster.idx`, send);
  if (body === null) throw new Error(`No index of ${crawl}`);
  const found: Block[] = [];
  let last: { first: string; block: Block } | undefined;
  for await (const line of linesOf(body)) {
    const [first = '', file = '', from, length] = line.split('\t');
    // The one before can hold a host's first addresses, after others.
    if (last !== undefined) {
      const { first: start, block } = last;
      if (hosts.some((host) => start < host + END && first >= host)) found.push(block);
    }
    last = { first, block: { file, from: Number(from), length: Number(length) } };
    if (first > `${hosts.at(-1) ?? ''}${END}`) return found;
  }
  if (last !== undefined) found.push(last.block);
  return found;
}

/** The employer an address on a board is of, where the feed reads that board. */
function employerOf(address: string): OnBoard | undefined {
  const { board, company, eu } = postingAt(address.replace(/^http:/, 'https:')) ?? {};
  if (board === undefined || board === 'workday' || company === undefined) return undefined;
  // Anyone can write an address, and one name no employer could have would spoil the whole list.
  if (!Employer.shape.name.safeParse(company).success) return undefined;
  // Lever and Workable tell "Harbour" from "harbour".
  const name = board === 'greenhouse' || board === 'ashby' ? company.toLowerCase() : company;
  return { board, name, ...(eu === true && { eu }) };
}

/** The employers a crawl saw pages of on some of the boards' hosts, each once. */
export async function employersIn(
  crawl: string,
  send: typeof fetch = fetch,
  hosts: readonly string[] = HOSTS,
): Promise<OnBoard[]> {
  const found = new Map<string, OnBoard>();
  for (const { file, from, length } of await blocksOf(crawl, hosts, send)) {
    const range = `bytes=${String(from)}-${String(from + length - 1)}`;
    const block = await got(`${indexOf(crawl)}/${file}`, send, range);
    for (const line of gunzipSync(await block.arrayBuffer())
      .toString('utf8')
      .split('\n')) {
      if (!hosts.some((host) => line.startsWith(host))) continue;
      // Its key and its time come first, and a key can have a "{" of its own.
      const { url, status } = JSON.parse(line.replace(/^\S+ \S+ /, '')) as Record<string, string>;
      // A page that wasn't there names nobody.
      const employer = /^[23]/.test(status ?? '') ? employerOf(url ?? '') : undefined;
      if (employer === undefined) continue;
      // One of Greenhouse's EU employers has pages on its main site too.
      const key = keyOf(employer);
      if (employer.eu === true || !found.has(key)) found.set(key, employer);
    }
  }
  return [...found.values()];
}
