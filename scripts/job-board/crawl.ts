import { gunzipSync } from 'node:zlib';
import { postingAt } from '../../src/boards/posting';
import { Employer } from '../../src/feed/employer-board';
import { BOARDS_OWN } from '../../src/permissions/hosts';
import { keyOf, type OnBoard } from './collect';
import { bare } from './hosts';
import { listsAll, sharedAt, SYSTEMS } from './systems';

/*
 * The employers with a board, found in Common Crawl's index of the public web: no board lists its
 * employers, but each has pages of its own, named in their addresses. A crawl's index is some 300
 * files of addresses in order, in compressed blocks of 3,000, with a list of where each block
 * starts. So a board's addresses are a few dozen blocks out of a million, each asked for alone.
 * A new crawl comes out about once a month.
 */

const CRAWLS = 'https://index.commoncrawl.org/collinfo.json';
/** Where the crawls' own files are. */
export const ARCHIVE = 'https://data.commoncrawl.org';
const indexOf = (crawl: string) => `${ARCHIVE}/cc-index/collections/${crawl}/indexes`;

/**
 * The boards' hosts, as the index has them: from the end, and in order. On Personio, Recruitee and
 * Teamtailor each employer has a host of its own, so their lines are how all of theirs start.
 */
const BOARDS_AT: readonly string[] = [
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
/** The systems whose employers are found so (`systems.ts`): one that lists or names them needn't be. */
const FOUND_ON = SYSTEMS.filter((system) => !listsAll(system) && system.names?.from === undefined);
/** Where theirs are: on a host of each one's own there, or all on one, without its "www.". */
const SYSTEMS_AT = FOUND_ON.map(
  ({ domain, isOneHost }) =>
    bare(domain).split('.').reverse().join(',') + (isOneHost === true ? ')/' : ','),
);
/** All of them, in the index's order. */
export const HOSTS: readonly string[] = [...BOARDS_AT, ...SYSTEMS_AT].sort();
/** After every address of a host. */
const END = '\x7f';

/** A block of the index: the file it's in, and where. */
interface Block {
  file: string;
  from: number;
  length: number;
}

/** What a request gave, or an error: a crawl read in part would look like one with fewer employers. */
export async function got(address: string, send: typeof fetch, range?: string): Promise<Response> {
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
export async function* linesOf(body: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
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

/** Where the systems keep what employers' own pages show, and no employer is. */
const SHOWN_ON_PAGES = new Set(['cdn', 'embed', 'feed', 'img', 'static', 'tracking']);

/** The site an employer has on a system (`systems.ts`), where an address is on one. */
function siteOf(address: string): string | undefined {
  // An address in the index can be any words, and one mustn't stop the rest from being read.
  if (!URL.canParse(address)) return undefined;
  const { hostname, pathname } = new URL(address);
  const shared = sharedAt(hostname, pathname.slice(1));
  if (shared !== undefined) {
    const { system, name = '' } = shared;
    const isName = /^[\w-]+$/.test(name) && system.nobodys?.test(name) !== true;
    return isName && FOUND_ON.includes(system) ? `${system.domain}/${name}` : undefined;
  }
  const [name = '', ...rest] = hostname.split('.');
  const isTheirs = FOUND_ON.some(({ domain }) => domain === rest.join('.'));
  return isTheirs && !BOARDS_OWN.has(name) && !SHOWN_ON_PAGES.has(name) ? hostname : undefined;
}

/** The employers a crawl saw pages of: those on a board, and the sites of those on a system. */
export interface Seen {
  employers: OnBoard[];
  sites: string[];
}

/**
 * Who the addresses added to it are of, each once, with those `before` them. Adding one says whether
 * it's somebody's.
 */
export function whoseAre(...before: readonly Seen[]): {
  add: (address: string) => boolean;
  seen: () => Seen;
} {
  const found = new Map<string, OnBoard>();
  const sites = new Set(before.flatMap((seen) => seen.sites));
  const put = (employer: OnBoard) => {
    // One of Greenhouse's EU employers has pages on its main site too.
    const key = keyOf(employer);
    if (employer.eu === true || !found.has(key)) found.set(key, employer);
  };
  before.flatMap((seen) => seen.employers).forEach(put);
  return {
    add: (address) => {
      const site = siteOf(address);
      if (site !== undefined) sites.add(site);
      const employer = employerOf(address);
      if (employer === undefined) return site !== undefined;
      put(employer);
      return true;
    },
    seen: () => ({ employers: [...found.values()], sites: [...sites] }),
  };
}

/** The employers a crawl saw pages of on some of the boards' and the systems' hosts, each once. */
export async function employersIn(
  crawl: string,
  send: typeof fetch = fetch,
  hosts: readonly string[] = HOSTS,
): Promise<Seen> {
  const { add, seen } = whoseAre();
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
      if (url !== undefined && /^[23]/.test(status ?? '')) add(url);
    }
  }
  return seen();
}
