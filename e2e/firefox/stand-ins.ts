import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { connect, type AddressInfo, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StandIn } from '../sites';
import { serveStandIns } from '../stand-in-server';

/*
 * The stand-in job sites for stock Firefox, under their real hostnames. Firefox has nothing like
 * Chromium's `--host-resolver-rules`, so a proxy auto-config file sends every request but those to
 * this machine to a small proxy here. It tunnels HTTPS to the stand-ins' server, where a stand-in's
 * host gets its page and any other gets a 404, and answers plain HTTP with a 404, so nothing leaves
 * the machine. The server's certificate is a throwaway, which the session accepts
 * (`acceptInsecureCerts`).
 */

/** The stand-ins' server behind its proxy: the preferences that send Firefox there, and the rest. */
export interface FirefoxStandIns {
  prefs: Readonly<Record<string, string | number>>;
  /** Every address the stand-ins' server was asked for. */
  asked: readonly string[];
  close: () => Promise<void>;
}

export async function standInsForFirefox(sites: readonly StandIn[]): Promise<FirefoxStandIns> {
  const server = await serveStandIns(sites);
  const port = Number(/127\.0\.0\.1:(\d+)/.exec(server.browserArgs[0] ?? '')?.[1]);
  const proxy = createServer();
  // Firefox keeps its connections open, so they're ended here for the proxy to close.
  const open = new Set<Socket>();
  proxy.on('request', (_request, response) => {
    response.writeHead(404).end();
  });
  proxy.on('connect', (_request, socket: Socket, head) => {
    const tunnel = connect(port, '127.0.0.1', () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      tunnel.write(head);
      tunnel.pipe(socket);
      socket.pipe(tunnel);
    });
    for (const each of [socket, tunnel]) {
      open.add(each);
      each.on('close', () => open.delete(each));
    }
    tunnel.on('error', () => socket.destroy());
    socket.on('error', () => tunnel.destroy());
  });
  await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done));
  const { port: proxyPort } = proxy.address() as AddressInfo;
  const folder = await mkdtemp(join(tmpdir(), 'fillfree-pac-'));
  const pac = join(folder, 'stand-ins.pac');
  await writeFile(
    pac,
    `function FindProxyForURL(url, host) {
  if (host === '127.0.0.1' || host === 'localhost') return 'DIRECT';
  return 'PROXY 127.0.0.1:${String(proxyPort)}';
}\n`,
  );
  return {
    prefs: { 'network.proxy.type': 2, 'network.proxy.autoconfig_url': `file://${pac}` },
    asked: server.asked,
    close: async () => {
      for (const each of open) each.destroy();
      await new Promise((done) => proxy.close(done));
      await server.close();
      await rm(folder, { recursive: true, force: true });
    },
  };
}
