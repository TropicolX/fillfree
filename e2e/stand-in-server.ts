import { readFile } from 'node:fs/promises';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import type { StandIn } from './sites';
import { throwawayTls } from './tls';

/*
 * The stand-ins for job sites, served over HTTPS under their real hostnames, for tabs fillfree
 * opens itself, as its queue does. A test's routes reach those tabs only sometimes, so the
 * browser sends each host here instead
 * (`--host-resolver-rules`), as for OpenRouter's stand-in.
 */

const SITES = resolve(import.meta.dirname, 'sites');

/** The stand-in sites' server: its Chromium flags, and every address it was asked for. */
export interface StandInServer {
  browserArgs: string[];
  asked: string[];
  close: () => Promise<void>;
}

/** Serves each stand-in's page at every address on its host. */
export async function serveStandIns(sites: readonly StandIn[]): Promise<StandInServer> {
  const tls = await throwawayTls('stand-ins');
  const pages = new Map(
    await Promise.all(
      sites.map(
        async (site) =>
          [new URL(site.origin).host, await readFile(resolve(SITES, site.file), 'utf8')] as const,
      ),
    ),
  );
  const asked: string[] = [];
  const https = createServer({ key: tls.key, cert: tls.cert }, (request, response) => {
    const host = request.headers.host ?? '';
    asked.push(`https://${host}${request.url ?? '/'}`);
    const page = pages.get(host);
    if (page === undefined) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  });
  await new Promise<void>((done) => https.listen(0, '127.0.0.1', done));
  const { port } = https.address() as AddressInfo;
  return {
    browserArgs: [
      `--host-resolver-rules=${[...pages.keys()].map((host) => `MAP ${host} 127.0.0.1:${String(port)}`).join(', ')}`,
      '--ignore-certificate-errors',
    ],
    asked,
    close: async () => {
      await new Promise((done) => https.close(done));
      await tls.remove();
    },
  };
}

/**
 * Chromium flags from several stand-ins as one set: Chromium takes only the last
 * `--host-resolver-rules`, so theirs are joined into one.
 */
export function joinedArgs(...sets: readonly (readonly string[])[]): string[] {
  const rules: string[] = [];
  const rest = new Set<string>();
  for (const arg of sets.flat()) {
    const rule = /^--host-resolver-rules=(.*)$/.exec(arg)?.[1];
    if (rule === undefined) rest.add(arg);
    else rules.push(rule);
  }
  return [...(rules.length === 0 ? [] : [`--host-resolver-rules=${rules.join(', ')}`]), ...rest];
}
