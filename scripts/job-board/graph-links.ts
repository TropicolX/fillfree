// Finds the sites that link to a board where every employer is on the same host, such as Lever, in
// Common Crawl's web graph.
//
// Run: pnpm jobs:graph-links <folder> <graph>
// A graph has which host links to which, by their numbers there, and not the page or the address: so it
// tells which sites lead to an employer on the board, and not to whom. It's 11 GB, and none of the sites
// is asked for anything here. They're written to the folder's `linking.json`.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isLeftOut } from './careers';
import { domainOf } from './careers-shares';
import { HOSTS } from './crawl';
import { writeWhole } from './kept-files';
import { eachOf, pathsIn, readBy } from './whole-files';

/** A board's host or its domain, as a graph has it: from the end, "co.lever.jobs". */
const named = (host: string) => host.replace(/\)\/$|,$/, '').replaceAll(',', '.');
/** Those boards' hosts. */
const BOARDS = HOSTS.filter((host) => host.endsWith(')/')).map(named);
/** What finds the lines of those hosts, with "www." and without, each with its number before it. */
const IS_BOARDS = ['grep', '-aE', `\t(${BOARDS.join('|').replaceAll('.', '\\.')})(\\.www)?$`];

/** A host as it's written, by its name in a graph. */
const written = (name: string) => name.split('.').reverse().join('.');
/** Every board's own domain: its pages link to its employers' themselves, and theirs to each other's. */
const BOARDS_DOMAINS = new Set(HOSTS.map((host) => domainOf(written(named(host)))));

/** The sites that link to one of those boards in a graph, each once, by its host. */
export async function sitesLinking(graph: string, send: typeof fetch = fetch): Promise<string[]> {
  const listOf = (what: string) =>
    pathsIn(`projects/hyperlinkgraph/${graph}/host/${graph}-host-${what}.paths.gz`, send);
  const hosts = await listOf('vertices');
  const links = await listOf('edges');

  const folder = mkdtempSync(join(tmpdir(), 'graph-'));
  const numbersAt = join(folder, 'numbers.txt');
  /** What a column has in the lines of some files that a tool lets by. */
  const columnOf = async (files: readonly string[], column: 0 | 1, tool: readonly string[]) => {
    const all = new Set<string>();
    const read = async (lines: AsyncIterable<string>) => {
      for await (const line of lines) all.add(line.split('\t')[column] ?? '');
    };
    await eachOf(files, (file) => readBy(tool, file, read, send));
    return all;
  };
  /** What finds the lines with one of some numbers in a column. */
  const having = (numbers: ReadonlySet<string>, column: '$1' | '$2') => {
    writeFileSync(numbersAt, [...numbers].map((number) => `${number}\n`).join(''));
    return ['awk', `NR == FNR { is[$1]; next } ${column} in is`, numbersAt, '-'];
  };
  try {
    const boards = await columnOf(hosts, 0, IS_BOARDS);
    const linking = await columnOf(links, 0, having(boards, '$2'));
    const names = await columnOf(hosts, 1, having(linking, '$1'));
    const sites = new Set([...names].map(written));
    return [...sites]
      .filter((host) => !isLeftOut(host) && !BOARDS_DOMAINS.has(domainOf(host)))
      .filter((host) => !host.startsWith('www.') || !sites.has(host.slice('www.'.length)))
      .toSorted();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, graph] = process.argv.slice(2);
  if (folder === undefined || graph === undefined) {
    console.error('Which folder, and which graph? "linking cc-main-2027-jan-feb-mar"');
    process.exit(2);
  }
  const sites = await sitesLinking(graph);
  mkdirSync(folder, { recursive: true });
  writeWhole(join(folder, 'linking.json'), sites);
  console.log(`${graph}: ${String(sites.length)} sites link to a board`);
}
