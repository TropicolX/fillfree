import { expect, test } from '@playwright/test';
import { startFixtureServer } from './server';

const PORT = 4199;

test('a route that fails mid-response drops that request and the server keeps serving', async ({
  request,
}) => {
  const server = await startFixtureServer({
    port: PORT,
    routes: [
      async (req, res) => {
        if (req.url !== '/fails-mid-response') return false;
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.write('partial');
        await Promise.resolve();
        throw new Error('the route failed after its headers went out');
      },
    ],
  });
  try {
    await expect(request.get(`http://127.0.0.1:${PORT}/fails-mid-response`)).rejects.toThrow();
    const next = await request.get(`http://127.0.0.1:${PORT}/`);
    expect(next.status()).toBe(200);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done) => {
      server.close(() => {
        done();
      });
    });
  }
});
