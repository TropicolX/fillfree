import { gzipSync } from 'node:zlib';

/** A web graph with these hosts, file by file, each in the order the graph has them. */
export function webGraph(graph: string, ...files: string[][]) {
  const at = `projects/hyperlinkgraph/${graph}/host`;
  const name = (n: number) => `${at}/vertices/part-${String(n).padStart(5, '0')}.txt.gz`;
  let number = 0;
  const zipped = files.map((hosts) =>
    gzipSync(
      hosts.map((host) => `${String(number++)}\t${host.split('.').reverse().join('.')}\n`).join(''),
    ),
  );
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
