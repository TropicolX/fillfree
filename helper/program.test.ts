import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import {
  createServer as createWebServer,
  type IncomingHttpHeaders,
  type ServerResponse,
} from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { helperProgram } from '../scripts/build/helper-program';
import type { Pair } from './door';

/*
 * The program as Claude's app runs it: its own files, types taken out, in a Node of its own, spoken to
 * over its input and output and at its door. Its home is a folder of the test's.
 */

const CHROME: Pair = { id: 'chrome', origin: 'chrome-extension://fillfree', key: 'chrome-key' };
const FIREFOX: Pair = { id: 'firefox', origin: 'moz-extension://fillfree', key: 'firefox-key' };

let place: string;
let ports: number[];
let running: ChildProcess[];
beforeEach(async () => {
  place = mkdtempSync(join(tmpdir(), 'fillfree-helper-'));
  ports = [await freePort(), await freePort()];
  running = [];
});
afterEach(async () => {
  await Promise.all(running.map(end));
  rmSync(place, { recursive: true, force: true });
});

const freePort = () =>
  new Promise<number>((done) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        done(typeof address === 'object' && address !== null ? address.port : 0);
      });
    });
  });

/** A program installed with a browser's own file, and run. */
function run(pair: Pair): ChildProcess {
  const folder = mkdtempSync(join(place, 'installed-'));
  const files = {
    ...helperProgram('helper'),
    'pair.json': JSON.stringify(pair),
    'ports.mjs': `export const DOOR_VERSION = 1;\nexport const PORTS = ${JSON.stringify(ports)};`,
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  const program = spawn(process.execPath, [join(folder, 'main.mjs')], {
    env: { ...process.env, HOME: place, USERPROFILE: place },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  running.push(program);
  return program;
}

/** As the app ends it: its input closed. */
const end = (program: ChildProcess) =>
  new Promise<number | null>((done) => {
    if (program.exitCode !== null) {
      done(program.exitCode);
      return;
    }
    program.on('close', done);
    program.stdin?.end();
  });

/** What the door says to one, or its status where it says no, or nothing where there's no door. */
async function at(port: number | undefined, { origin, key }: Pair, path = '/state') {
  try {
    const response = await fetch(`http://127.0.0.1:${String(port)}${path}`, {
      method: 'POST',
      headers: { origin, authorization: `Bearer ${key}` },
    });
    return response.ok ? ((await response.json()) as object) : response.status;
  } catch {
    return undefined;
  }
}
const A_LOOK = 1500;
const aWhile = (time = A_LOOK) => new Promise((done) => setTimeout(done, time));
/** Claude's wait for the next question, with the key in the folder it's opened in. */
function waitAt(port: number | undefined, signal: AbortSignal | null = null): Promise<Response> {
  const { fillfree } = (
    JSON.parse(read('.mcp.json')) as {
      mcpServers: { fillfree: { headers: { authorization: string } } };
    }
  ).mcpServers;
  return fetch(`http://127.0.0.1:${String(port)}/session`, {
    method: 'POST',
    signal,
    headers: fillfree.headers,
    body: JSON.stringify({ id: 1, method: 'tools/call', params: { name: 'next_request' } }),
  });
}
/** What Claude Code runs a hook's command in, where Windows has no Git Bash. */
const SHELL = process.platform === 'win32' ? 'powershell.exe' : true;
const OPEN = { timeout: 10_000 };
const folder = () => join(place, '.fillfree', 'fillfree');
const read = (name: string) => readFileSync(join(folder(), name), 'utf8');

it('tells the app it has no tools, so an ordinary chat is given nothing of it', async () => {
  const program = run(CHROME);
  const lines = createInterface({ input: program.stdout as NodeJS.ReadableStream });
  const answers: object[] = [];
  lines.on('line', (line) => answers.push(JSON.parse(line) as object));
  for (const message of [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
    { id: 3, method: 'prompts/list' },
  ]) {
    program.stdin?.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }
  await expect.poll(() => answers.length, OPEN).toBe(3);
  expect(answers).toMatchObject([
    { id: 1, result: { protocolVersion: '2025-11-25', serverInfo: { name: 'fillfree' } } },
    { id: 2, result: { tools: [] } },
    { id: 3, error: { code: -32601 } },
  ]);
});

it('opens its door and lays a folder in which Claude can use fillfree’s two tools and no other', async () => {
  run(CHROME);
  await expect.poll(() => at(ports[0], CHROME), OPEN).toMatchObject({ folder: folder() });
  const { mcpServers } = JSON.parse(read('.mcp.json')) as {
    mcpServers: Record<string, { url: string; headers: { authorization: string } }>;
  };
  expect(Object.keys(mcpServers)).toEqual(['fillfree']);
  expect(mcpServers['fillfree']?.url).toBe(`http://127.0.0.1:${String(ports[0])}/session`);

  const settings = JSON.parse(read('.claude/settings.json')) as {
    permissions: { allow: string[] };
    hooks: { PreToolUse: { matcher: string; hooks: { command: string; onFailure: string }[] }[] };
  };
  const [lock] = settings.hooks.PreToolUse;
  const stops = (tool: string) => new RegExp(lock?.matcher ?? '').test(tool);
  for (const tool of ['mcp__fillfree__next_request', 'mcp__fillfree__save_answer', 'Agent']) {
    expect([tool, stops(tool)]).toEqual([tool, false]);
  }
  for (const tool of [
    ...['Bash', 'Read', 'Write', 'WebFetch', 'Monitor', 'SomethingNew', 'AgentOfAnotherKind'],
    ...['mcp__mail__send', 'mcp__fillfree__next_request_2', 'x_mcp__fillfree__save_answer'],
  ]) {
    expect([tool, stops(tool)]).toEqual([tool, true]);
  }
  expect(lock?.hooks[0]?.onFailure).toBe('block');
  const stopped = await new Promise((done) => {
    spawn(lock?.hooks[0]?.command ?? '', { shell: SHELL }).on('close', done);
  });
  expect(stopped).toBe(2);
  expect(read('.claude/agents/writer.md')).toContain(
    'tools: mcp__fillfree__next_request, mcp__fillfree__save_answer\n',
  );
});

it('keeps who may ask, and nothing that’s asked or answered', async () => {
  const program = run(CHROME);
  await expect.poll(() => at(ports[0], CHROME), OPEN).toBeTypeOf('object');
  const asked = new AbortController();
  void fetch(`http://127.0.0.1:${String(ports[0])}/ask`, {
    method: 'POST',
    signal: asked.signal,
    headers: { origin: CHROME.origin, authorization: `Bearer ${CHROME.key}` },
    body: JSON.stringify({ id: 'a', text: 'Why the lighthouse?' }),
  }).catch(() => undefined);
  const next = await waitAt(ports[0]);
  expect(await next.text()).toContain('Why the lighthouse?');
  asked.abort();
  await end(program);
  const files = readdirSync(join(place, '.fillfree'), { recursive: true, withFileTypes: true });
  for (const file of files.filter((each) => each.isFile())) {
    expect(readFileSync(join(file.parentPath, file.name), 'utf8')).not.toContain('lighthouse');
  }
});

it('leaves one copy with the door, and the next takes it as that one goes', async () => {
  const first = run(CHROME);
  await expect.poll(() => at(ports[0], CHROME), OPEN).toBeTypeOf('object');
  const keys = read('.mcp.json');
  run(CHROME);
  await aWhile();
  expect(await at(ports[1], CHROME)).toBeUndefined();
  expect(await end(first)).toBe(0);
  await expect.poll(() => at(ports[0], CHROME), OPEN).toBeTypeOf('object');
  // A session that's open goes on with the key it has.
  expect(read('.mcp.json')).toBe(keys);
});

it('takes the next place where another program has the first', async () => {
  const other = createServer().listen(ports[0], '127.0.0.1');
  run(CHROME);
  await expect.poll(() => at(ports[1], CHROME), OPEN).toBeTypeOf('object');
  expect(read('.mcp.json')).toContain(`:${String(ports[1])}/session`);
  other.close();
});

const SWITCHES = 'HTTP/1.1 101 Switching Protocols\r\nconnection: upgrade\r\nupgrade: x\r\n\r\n';
it.each<[string, (response: ServerResponse) => unknown]>([
  ['the same to everything', (response) => response.end('{"proof":"00"}')],
  ['and never stops', (response) => setInterval(() => response.write('well, '), 50).unref()],
  ['that it talks another way now', ({ socket }) => socket?.write(SWITCHES)],
])('isn’t taken in by another program that answers %s, and tells it no key', async (_says, say) => {
  const told: IncomingHttpHeaders[] = [];
  const other = createWebServer((request, response) => {
    told.push(request.headers);
    say(response);
  }).listen(ports[0], '127.0.0.1');
  run(CHROME);
  await expect.poll(() => at(ports[1], CHROME), OPEN).toBeTypeOf('object');
  expect(told.length).toBeGreaterThan(0);
  expect(told.filter(({ authorization }) => authorization !== undefined)).toEqual([]);
  other.closeAllConnections();
  other.close();
});

it('leaves the one door where it is as an earlier place comes free', async () => {
  const other = createServer((socket) => socket.destroy()).listen(ports[0], '127.0.0.1');
  run(CHROME);
  await expect.poll(() => at(ports[1], CHROME), OPEN).toBeTypeOf('object');
  run(CHROME);
  await aWhile(500);
  other.close();
  await aWhile();
  expect(await at(ports[0], CHROME)).toBeUndefined();
  expect(read('.mcp.json')).toContain(`:${String(ports[1])}/session`);
});

it('has one door while browsers come and go, and none once the last is off, however many copies', async () => {
  run(CHROME);
  await expect.poll(() => at(ports[0], CHROME), OPEN).toBeTypeOf('object');
  run(FIREFOX);
  await expect.poll(() => at(ports[0], FIREFOX), OPEN).toBeTypeOf('object');

  // The one each copy came to know first is the one that goes.
  await at(ports[0], CHROME, '/off');
  await aWhile();
  expect(await at(ports[0], FIREFOX)).toBeTypeOf('object');
  expect(await at(ports[1], FIREFOX)).toBeUndefined();

  await at(ports[0], FIREFOX, '/off');
  await expect.poll(() => existsSync(folder()), OPEN).toBe(false);
  await aWhile();
  expect(await at(ports[0], FIREFOX)).toBeUndefined();
  expect(existsSync(folder())).toBe(false);
});

it('tells a session that’s waiting to end as the last browser turns it off', async () => {
  run(CHROME);
  await expect.poll(() => at(ports[0], CHROME), OPEN).toBeTypeOf('object');
  const waiting = await waitAt(ports[0]);
  await at(ports[0], CHROME, '/off');
  expect(await waiting.text()).toContain('fillfree was turned off. End now');
});

it('takes a browser’s newest file in place of its last', async () => {
  await end(run(CHROME));
  const NEWER = { ...CHROME, id: 'chrome-again', key: 'newer-key' };
  run(NEWER);
  await expect.poll(() => at(ports[0], NEWER), OPEN).toBeTypeOf('object');
  expect(await at(ports[0], CHROME)).toBe(401);
});

it('answers every browser it was connected in, until each turns it off, and then leaves nothing', async () => {
  const first = run(CHROME);
  await expect.poll(() => at(ports[0], CHROME), OPEN).toBeTypeOf('object');
  // Another browser's file, installed over the first's.
  await end(first);
  const second = run(FIREFOX);
  await expect.poll(() => at(ports[0], FIREFOX), OPEN).toBeTypeOf('object');
  expect(await at(ports[0], CHROME)).toBeTypeOf('object');

  await at(ports[0], FIREFOX, '/off');
  expect(await at(ports[0], FIREFOX)).toBe(403);
  expect(await at(ports[0], CHROME)).toBeTypeOf('object');
  await at(ports[0], CHROME, '/off');
  await expect.poll(() => at(ports[0], CHROME), OPEN).toBeUndefined();
  await expect.poll(() => existsSync(folder()), OPEN).toBe(false);

  // Claude's app runs it again with the same file: it stays off.
  await end(second);
  const again = run(FIREFOX);
  await aWhile();
  expect(again.exitCode).toBeNull();
  expect(await at(ports[0], FIREFOX)).toBeUndefined();
  expect(existsSync(folder())).toBe(false);
});
