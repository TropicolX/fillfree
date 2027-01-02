import type { Server } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDoor } from '../../../helper/door';
import { Hub } from '../../../helper/hub';
import { Door } from './door';

/* fillfree's side of the door, at the helper's own: what one says, the other understands. */

const MINE = { id: 'mine', origin: 'chrome-extension://fillfree', key: 'mine.key' };

let hub: Hub;
let places: number[];
const servers: { close: () => void }[] = [];
beforeEach(async () => {
  hub = new Hub();
  places = [await freePort(), await freePort()];
});
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

const freePort = () =>
  new Promise<number>((done) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => {
        done(port);
      });
    });
  });

/** The helper's own door, at a place. */
async function helperAt(place: number | undefined): Promise<Server> {
  const server = openDoor({
    hub,
    pairs: () => [MINE],
    sessionKey: () => 'session',
    folder: '/home/ada/.fillfree/fillfree',
    onOff: () => undefined,
  });
  await new Promise<void>((done) => server.listen(place, '127.0.0.1', done));
  servers.push({
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  });
  return server;
}

/** As the browser sends it, with the extension's own address on it. */
const fromHere: typeof fetch = (input, init) =>
  fetch(input, {
    ...init,
    headers: { ...(init?.headers as Record<string, string>), origin: MINE.origin },
  });
const door = (key = MINE.key) => new Door(key, fromHere, places);
const going = () => new AbortController().signal;

describe('the door', () => {
  it('is found wherever it is, past another program that has an earlier place', async () => {
    const other = createServer((socket) => socket.end('HTTP/1.1 404 Not Found\r\n\r\n'));
    await new Promise<void>((done) => other.listen(places[0], '127.0.0.1', done));
    servers.push({ close: () => other.close() });
    await helperAt(places[1]);
    expect(await door().state()).toEqual({
      is: 'there',
      standing: 'away',
      folder: '/home/ada/.fillfree/fillfree',
    });
  });

  it('is closed where nobody’s there, and where what’s there isn’t the helper', async () => {
    expect(await door().state()).toEqual({ is: 'closed' });
    expect(await door().ask({ id: 'a', text: 'Why?' }, 10)).toEqual({ is: 'closed' });
  });

  it('refuses a key it wasn’t given, and that’s told from being closed', async () => {
    await helperAt(places[0]);
    expect(await door('another').state()).toEqual({ is: 'refused' });
    expect(await door('another').ask({ id: 'a', text: 'Why?' }, 10)).toEqual({ is: 'refused' });
  });

  it('is an older one where it says another version', async () => {
    const older: typeof fetch = () =>
      Promise.resolve(Response.json({ version: 0, standing: 'waiting', folder: '/home' }));
    expect(await new Door(MINE.key, older, places).state()).toEqual({ is: 'older' });
  });
});

describe('a question at the door', () => {
  it('comes back with how Claude stands, then with its answer', async () => {
    await helperAt(places[0]);
    const mine = door();
    const ask = { id: 'a', text: 'Why the lighthouse?' };
    expect(await mine.ask(ask, 10)).toEqual({ is: 'open', standing: 'away' });
    expect(await hub.next('one', going())).toContain('Why the lighthouse?');
    expect(await mine.ask(ask, 10)).toEqual({ is: 'open', standing: 'writing' });
    hub.save('one', 'a', { text: 'For the view.' });
    expect(await mine.ask(ask, 1000)).toEqual({ is: 'answered', text: 'For the view.' });
  });

  it('is over for Claude once it’s stopped', async () => {
    await helperAt(places[0]);
    const mine = door();
    await mine.ask({ id: 'a', text: 'Why?' }, 10);
    await hub.next('one', going());
    await mine.cancel('a');
    expect(hub.save('one', 'a', { text: 'Yes.' }).words).toContain('That request is over');
  });

  it('too long for Claude to be handed is said to be', async () => {
    await helperAt(places[0]);
    await expect(door().ask({ id: 'a', text: 'a'.repeat(400_001) }, 10)).rejects.toMatchObject({
      kind: 'too-large',
    });
  });

  it('is asked at the helper’s next place, where it moved', async () => {
    const first = await helperAt(places[0]);
    const mine = door();
    const ask = { id: 'a', text: 'Why?' };
    expect(await mine.ask(ask, 10)).toMatchObject({ is: 'open' });
    first.closeAllConnections();
    first.close();
    await helperAt(places[1]);
    expect(await mine.ask(ask, 10)).toEqual({ is: 'closed' });
    expect(await mine.ask(ask, 10)).toMatchObject({ is: 'open' });
  });
});
