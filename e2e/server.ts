import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';

/** Every fixture page and fake API in the end-to-end tests is served from this one origin. */
export const FIXTURE_PORT = 4100;
export const FIXTURE_ORIGIN = `http://127.0.0.1:${FIXTURE_PORT}`;

const SITES_DIR = resolve(import.meta.dirname, 'sites');

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
};

/**
 * A scripted endpoint (a fake job board API, a mock AI provider, an ATS submit handler).
 * Returns true when it handled the request.
 */
export type Route = (req: IncomingMessage, res: ServerResponse) => boolean | Promise<boolean>;

async function serveStatic(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { pathname } = new URL(req.url ?? '/', FIXTURE_ORIGIN);
  const relative = decodeURIComponent(pathname).replace(/\/$/, '/index.html');
  const file = resolve(SITES_DIR, `.${relative}`);
  // Never serve anything outside the fixture folder, whatever the URL says.
  if (file !== SITES_DIR && !file.startsWith(SITES_DIR + sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
  }
}

export interface FixtureServerOptions {
  port?: number;
  routes?: readonly Route[];
}

export async function startFixtureServer({
  port = FIXTURE_PORT,
  routes = [],
}: FixtureServerOptions = {}): Promise<Server> {
  const server = createServer((req, res) => {
    void (async () => {
      for (const route of routes) {
        if (await route(req, res)) return;
      }
      await serveStatic(req, res);
    })().catch((error: unknown) => {
      // A route that fails after starting its response can't send a 500 any more: cut the connection
      // so the client sees a failed request, and keep the server up for the next one.
      if (res.headersSent) {
        res.destroy(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end(String(error));
    });
  });
  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', done);
  });
  return server;
}
