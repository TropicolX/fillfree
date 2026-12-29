import { gzipSync } from 'node:zlib';

/** A web graph with these hosts, file by file, each in the order the graph has them. */
export const webGraph = (graph: string, ...files: string[][]) => linkedGraph(graph, files, []);

/** The same, with which host links to which, file by file too. */
export function linkedGraph(
  graph: string,
  files: string[][],
  links: (readonly [from: string, to: string])[][],
) {
  const at = `projects/hyperlinkgraph/${graph}/host`;
  const nameIn = (kind: string) => (n: number) =>
    `${at}/${kind}/part-${String(n).padStart(5, '0')}.txt.gz`;
  const [name, linksName] = [nameIn('vertices'), nameIn('edges')];
  const numbers = new Map(files.flat().map((host, number) => [host, String(number)]));
  const numbered = (host: string) => numbers.get(host) ?? '';
  const zip = (lines: string[]) => gzipSync(lines.map((line) => `${line}\n`).join(''));
  const zipped = files.map((hosts) =>
    zip(hosts.map((host) => `${numbered(host)}\t${host.split('.').reverse().join('.')}`)),
  );
  const others = new Map([
    [`${at}/${graph}-host-edges.paths.gz`, zip(links.map((_, n) => linksName(n)))],
    ...links.map(
      (some, n) => [linksName(n), zip(some.map((ends) => ends.map(numbered).join('\t')))] as const,
    ),
  ]);
  const asked: string[] = [];
  const send: typeof fetch = (input, init) => {
    const { url, headers } = new Request(input, init);
    if (url === 'https://index.commoncrawl.org/graphinfo.json') {
      return Promise.resolve(Response.json([{ id: graph }]));
    }
    const path = url.replace('https://data.commoncrawl.org/', '');
    if (path === `${at}/${graph}-host-vertices.paths.gz`) {
      const paths = files.map((_, n) => `${name(n)}\n`).join('');
      return Promise.resolve(new Response(new Uint8Array(gzipSync(paths))));
    }
    const other = others.get(path);
    if (other !== undefined) return Promise.resolve(new Response(new Uint8Array(other)));
    const n = files.findIndex((_, one) => name(one) === path);
    const file = zipped[n];
    if (file === undefined) return Promise.resolve(new Response('', { status: 404 }));
    const [, end] = /^bytes=0-(\d+)$/.exec(headers.get('range') ?? '') ?? [];
    asked.push(`${end === undefined ? 'all' : 'the start'} of ${String(n)}`);
    const part = end === undefined ? file : file.subarray(0, Number(end) + 1);
    return Promise.resolve(new Response(new Uint8Array(part)));
  };
  return { send, asked };
}
