import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { expect, it } from 'vitest';
// jsdom sends every `fetch` of the program that loads it through the copy of undici it came with.
import 'jsdom';

/** As much of a page as is held unread before the site is asked to wait. */
const HELD = 64 * 1024;

it('goes on where a site hangs up on a page that isn’t read yet', async () => {
  const server = createServer((socket) => {
    socket.once('data', () => {
      const head = `HTTP/1.1 200 OK\r\nContent-Length: ${String(HELD)}\r\nConnection: close\r\n\r\n`;
      socket.write(head);
      socket.end(Buffer.alloc(HELD, 'a'));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as { port: number };

  const answer = await fetch(`http://127.0.0.1:${String(port)}/`);
  await wait(300);
  expect(await answer.text()).toHaveLength(HELD);
  server.close();
});
