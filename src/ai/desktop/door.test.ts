import { createServer as createWebServer, type Server } from 'node:http';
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

  it('refuses a browser that was turned off, by its address alone', async () => {
    await helperAt(places[0]);
    const other: typeof fetch = (input, init) =>
      fetch(input, { ...init, headers: { origin: 'moz-extension://off' } });
    expect(await new Door(MINE.key, other, places).state()).toEqual({ is: 'refused' });
  });

  it('is told no key and no question where another program has its place and says it’s the helper', async () => {
    const first = await helperAt(places[0]);
    const mine = door();
    expect(await mine.state()).toMatchObject({ is: 'there' });
    first.closeAllConnections();
    first.close();

    const told: string[] = [];
    const other = createWebServer((request, response) => {
      const parts: Buffer[] = [];
      request.on('data', (part: Buffer) => parts.push(part));
      request.on('end', () => {
        told.push(`${request.headers.authorization ?? ''} ${Buffer.concat(parts).toString()}`);
        const says = { proof: 'a'.repeat(64), version: 1, standing: 'waiting', folder: '/home' };
        response.end(JSON.stringify(says));
      });
    });
    await new Promise<void>((done) => other.listen(places[0], '127.0.0.1', done));
    servers.push({ close: () => other.close() });
    await mine.cancel('a');
    expect(await mine.ask({ id: 'a', text: 'Why the lighthouse?' }, 10)).toEqual({ is: 'refused' });
    await helperAt(places[1]);
    expect(await mine.ask({ id: 'a', text: 'Why the lighthouse?' }, 10)).toMatchObject({
      is: 'open',
    });
    expect(told.length).toBeGreaterThan(1);
    expect(told.join('\n')).not.toMatch(/lighthouse|mine\.key/);
  });

  it('shows it again for every question, as another program can have had its place since', async () => {
    const asked: string[] = [];
    await helperAt(places[0]);
    const mine = new Door(
      MINE.key,
      (input, init) => {
        asked.push((input as string).replace(/^.*\//, '/'));
        return fromHere(input, init);
      },
      places,
    );
    await mine.ask({ id: 'a', text: 'Why?' }, 10);
    await mine.ask({ id: 'a', text: 'Why?' }, 10);
    expect(asked).toEqual(['/who', '/state', '/ask', '/who', '/state', '/ask']);
  });

  it('is an older one where it says another version', async () => {
    await helperAt(places[0]);
    const older: typeof fetch = async (input, init) =>
      (input as string).endsWith('/state')
        ? Response.json({ version: 0, standing: 'waiting', folder: '/home' })
        : fromHere(input, init);
    expect(await new Door(MINE.key, older, places).state()).toEqual({ is: 'older' });
  });

  it('is closed where it goes just after showing who it is', async () => {
    await helperAt(places[0]);
    const going: typeof fetch = (input, init) =>
      (input as string).endsWith('/state')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : fromHere(input, init);
    expect(await new Door(MINE.key, going, places).state()).toEqual({ is: 'closed' });
  });

  it('that says nothing is left, in time or as the person stops', async () => {
    const silent = createServer();
    await new Promise<void>((done) => silent.listen(places[0], '127.0.0.1', done));
    servers.push({ close: () => silent.close() });
    await helperAt(places[1]);
    expect(await door().state()).toMatchObject({ is: 'there' });

    const stop = new AbortController();
    const since = Date.now();
    setTimeout(() => {
      stop.abort();
    }, 50);
    await new Door(MINE.key, fromHere, places.slice(0, 1)).state(stop.signal);
    expect(Date.now() - since).toBeLessThan(1000);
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
    expect(await mine.ask(ask, 10)).toMatchObject({ is: 'open' });
  });
});
