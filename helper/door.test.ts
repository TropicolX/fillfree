import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDoor, type Pair } from './door';
import { Hub } from './hub';
import { proofOf } from './proof';

const MINE: Pair = { id: 'chrome', origin: 'chrome-extension://fillfree', key: 'mine' };
const OTHER: Pair = { id: 'firefox', origin: 'moz-extension://fillfree', key: 'other' };

let door: Server;
let port: number;
let pairs: Pair[];
let off: Pair[];
beforeEach(async () => {
  pairs = [MINE, OTHER];
  off = [];
  door = openDoor({
    hub: new Hub(),
    pairs: () => pairs,
    sessionKey: () => 'session',
    folder: '/home/ada/.fillfree/fillfree',
    onOff: (pair) => off.push(pair),
  });
  await new Promise<void>((done) => door.listen(0, '127.0.0.1', done));
  ({ port } = door.address() as AddressInfo);
});
afterEach(() => {
  door.closeAllConnections();
  door.close();
});

const send = (path: string, headers: Record<string, string>, body?: unknown, method = 'POST') =>
  fetch(`http://127.0.0.1:${String(port)}${path}`, {
    method,
    headers,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const from = ({ origin, key }: Pair) => ({ origin, authorization: `Bearer ${key}` });
const state = async (): Promise<unknown> => (await send('/state', from(MINE))).json();
const SESSION = { authorization: 'Bearer session', 'mcp-session-id': 'one' };
const rpc = (method: string, params?: object, id = 1) =>
  send('/session', SESSION, { jsonrpc: '2.0', id, method, ...(params && { params }) });
const call = (name: string, given: object = {}) =>
  rpc('tools/call', { name, arguments: given, _meta: { progressToken: 7 } });
/** What a tool said, from a plain answer or from the last message of a stream. */
async function said(response: Response): Promise<string> {
  const body = await response.text();
  const data = body.startsWith('event:')
    ? body.trim().split('\n\n').at(-1)?.split('data: ')[1]
    : body;
  const { result } = JSON.parse(data ?? '') as { result: { content: { text: string }[] } };
  return result.content[0]?.text ?? '';
}

describe('who’s let in', () => {
  it.each([
    ['fillfree, from its own browser', from(MINE), 200],
    ['fillfree, in another browser', from(OTHER), 200],
    ['a web page that has the key', { ...from(MINE), origin: 'https://jobs.example' }, 403],
    ['another extension that has the key', { ...from(MINE), origin: 'chrome-extension://x' }, 403],
    ['anything that says no origin', { authorization: 'Bearer mine' }, 403],
    ['fillfree with no key', { origin: MINE.origin }, 401],
    ['fillfree with another’s key', { ...from(MINE), authorization: 'Bearer other' }, 401],
    ['fillfree with Claude’s key', { ...from(MINE), authorization: 'Bearer session' }, 401],
  ])('%s', async (_who, headers, status) => {
    // What's let in has its answer at once here; what isn't is turned away everywhere.
    for (const path of status === 200 ? ['/state'] : ['/state', '/ask', '/cancel', '/off']) {
      const { status: got } = await send(path, headers, { id: 'a', text: 'Why?' });
      expect([path, got]).toEqual([path, status]);
    }
    expect(off).toEqual([]);
  });

  it('a name pointed at this computer isn’t this computer', async () => {
    // A browser says the name in the address as the host; Node lets a test say another.
    const { request } = await import('node:http');
    const status = await new Promise((done) => {
      request(
        {
          ...{ host: '127.0.0.1', port, path: '/state', method: 'POST' },
          headers: { ...from(MINE), host: `jobs.example:${String(port)}` },
        },
        (response) => {
          done(response.statusCode);
        },
      ).end();
    });
    expect(status).toBe(403);
  });

  it('Claude’s sessions, with a key of their own and from no page', async () => {
    expect((await rpc('ping')).status).toBe(200);
    const refused = async (headers: Record<string, string>) =>
      (await send('/session', headers, { id: 1, method: 'tools/list' })).status;
    expect(await refused({ ...SESSION, origin: 'https://jobs.example' })).toBe(403);
    expect(await refused({ ...SESSION, origin: MINE.origin })).toBe(403);
    expect(await refused({ authorization: 'Bearer mine' })).toBe(401);
    expect(await refused({})).toBe(401);
  });

  it('shows who it is before it’s told a key, and says nothing of one', async () => {
    const question = 'a-question-of-theirs';
    const shown = async (headers: Record<string, string>, asked: unknown = { question }) => {
      const response = await send('/who', headers, asked);
      return response.ok ? ((await response.json()) as object) : response.status;
    };
    // To fillfree, that its own key is known here; to another copy of the program, the sessions'.
    expect(await shown({ origin: MINE.origin })).toEqual({
      proof: await proofOf('mine', port, question),
    });
    expect(await shown({})).toEqual({ proof: await proofOf('session', port, question) });
    expect(await shown({ origin: 'https://jobs.example' })).toBe(403);
    expect(await shown({}, { question: 'short' })).toBe(400);
    expect(await shown({}, {})).toBe(400);
  });

  it('tells a page nothing it could read, asked first or not', async () => {
    const asked = await send(
      '/ask',
      { origin: 'https://jobs.example', 'access-control-request-method': 'POST' },
      undefined,
      'OPTIONS',
    );
    expect(asked.ok).toBe(false);
    for (const response of [asked, await send('/state', from(MINE))]) {
      expect(response.headers.get('access-control-allow-origin')).toBeNull();
    }
  });

  it('nobody, once it’s turned off', async () => {
    await send('/off', from(MINE));
    expect(off).toEqual([MINE]);
    pairs = [OTHER];
    expect((await send('/state', from(MINE))).status).toBe(403);
  });
});

describe('from fillfree to Claude and back', () => {
  it('a question waits at the door, goes to Claude, and its answer comes back', async () => {
    const next = call('next_request');
    const asked = send('/ask', from(MINE), { id: 'a', text: 'Why this job?' });
    expect(await said(await next)).toContain('Why this job?');
    const saved = await call('save_answer', { id: 'a', text: 'Because of the boats.' });
    expect(await said(saved)).toBe('Saved. Call next_request now.');
    expect(await (await asked).json()).toEqual({ is: 'answered', text: 'Because of the boats.' });
  });

  it('a question waits no longer than it’s told to, and says how Claude stands', async () => {
    const asked = await send('/ask', from(MINE), { id: 'a', text: 'Why?', within: 50 });
    expect(await asked.json()).toEqual({ is: 'open', standing: 'away' });
  });

  it('says how Claude stands, and the folder to open it in', async () => {
    expect(await state()).toEqual({
      version: 1,
      standing: 'away',
      folder: '/home/ada/.fillfree/fillfree',
    });
    const wait = new AbortController();
    const next = fetch(`http://127.0.0.1:${String(port)}/session`, {
      method: 'POST',
      headers: SESSION,
      signal: wait.signal,
      body: JSON.stringify({ id: 1, method: 'tools/call', params: { name: 'next_request' } }),
    });
    await expect.poll(state).toMatchObject({ standing: 'waiting' });
    // Stopped in Claude: the call goes, and so does the wait.
    expect((await next).status).toBe(200);
    wait.abort();
    await expect.poll(state).toMatchObject({ standing: 'away' });
  });

  it('a question stopped in fillfree is over for Claude too', async () => {
    const next = call('next_request');
    const gone = new AbortController();
    const asked = fetch(`http://127.0.0.1:${String(port)}/ask`, {
      method: 'POST',
      headers: from(MINE),
      signal: gone.signal,
      body: JSON.stringify({ id: 'a', text: 'Why?' }),
    });
    await next;
    gone.abort();
    await expect(asked).rejects.toThrow();
    await send('/cancel', from(MINE), { id: 'a' });
    expect(await said(await call('save_answer', { id: 'a', text: 'Yes.' }))).toContain('over');
  });

  it('a question too long for Claude’s session to read is turned away, its shape counted', async () => {
    const long = 'a'.repeat(300_000);
    const ask = (body: object) => send('/ask', from(MINE), { id: 'a', ...body });
    expect((await ask({ text: long + long })).status).toBe(413);
    expect((await ask({ text: long, schema: { description: long } })).status).toBe(413);
    expect(await state()).toMatchObject({ standing: 'away' });
    const next = call('next_request');
    void ask({ text: long }).catch(() => undefined);
    expect(await said(await next)).toContain(long);
  });

  it('a session that ends leaves its question for the next', async () => {
    send('/ask', from(MINE), { id: 'a', text: 'Why?' }).catch(() => undefined);
    await said(await call('next_request'));
    await send('/session', SESSION, undefined, 'DELETE');
    const two = await send(
      '/session',
      { ...SESSION, 'mcp-session-id': 'two' },
      { id: 1, method: 'tools/call', params: { name: 'next_request' } },
    );
    expect(await said(two)).toContain('Why?');
  });
});

describe('what Claude’s session is told', () => {
  it('there are two tools, and no more', async () => {
    const started = await rpc('initialize', { protocolVersion: '2025-11-25' });
    expect(started.headers.get('mcp-session-id')).toMatch(/^[\w-]{36}$/);
    expect(await started.json()).toMatchObject({ result: { protocolVersion: '2025-11-25' } });
    const { result } = (await (await rpc('tools/list')).json()) as {
      result: { tools: { name: string; _meta: object }[] };
    };
    expect(result.tools.map(({ name }) => name)).toEqual(['next_request', 'save_answer']);
    // Each may give back a whole question: past its limit, Claude Code puts it in a file.
    for (const { _meta } of result.tools) {
      expect(_meta).toHaveProperty(['anthropic/maxResultSizeChars'], 500_000);
    }
    expect(await (await call('read_file')).json()).toMatchObject({ error: { code: -32602 } });
    expect(await (await rpc('resources/list')).json()).toMatchObject({ error: { code: -32601 } });
    const told = await send('/session', SESSION, { method: 'notifications/initialized' });
    expect(told.status).toBe(202);
  });

  it('a second start is refused while one waits, a scheduled one too, and other words aren’t', async () => {
    const start = async (prompt: string) =>
      (await send('/start', SESSION, { prompt })).json() as Promise<{ decision?: string }>;
    expect(await start('/start')).toEqual({});
    call('next_request').catch(() => undefined);
    await expect.poll(state).toMatchObject({ standing: 'waiting' });
    expect((await start('/start')).decision).toBe('block');
    expect((await start('<scheduled-task>\n/start\n</scheduled-task>')).decision).toBe('block');
    expect(await start('Please stop after /start')).toEqual({});
  });
});

it.each([
  ['/ask', '{"id": "a"', 400],
  ['/ask', '{"id": "a"}', 400],
  ['/ask', '{"id": "../a", "text": "Why?"}', 400],
  ['/ask', JSON.stringify({ id: 'a', text: 'x'.repeat(2_000_001) }), 413],
  ['/elsewhere', '{}', 404],
])('turns away what it can’t take at %s', async (path, body, status) => {
  const response = await fetch(`http://127.0.0.1:${String(port)}${path}`, {
    method: 'POST',
    headers: from(MINE),
    body,
  });
  expect(response.status).toBe(status);
});
