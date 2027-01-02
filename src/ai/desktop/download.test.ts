import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { helperProgram } from '../../../scripts/build/helper-program';
import { readZipEntry, zipEntries } from '../../resume/zip';
import { downloadAddOn } from './download';

/*
 * The file a person adds to Claude, from the press that downloads it to the program answering: made
 * with the helper's own files, unpacked as Claude's app does, and run with what its manifest says.
 */

const ORIGIN = 'chrome-extension://fillfree';
const ICON = new Uint8Array([137, 80, 78, 71]);

let place: string;
const ends: (() => Promise<unknown>)[] = [];
beforeEach(() => {
  place = mkdtempSync(join(tmpdir(), 'fillfree-add-on-'));
});
afterEach(async () => {
  await Promise.all(ends.splice(0).map((end) => end()));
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

/** What was saved, as the browser is handed it, with the key it has in it. */
async function downloaded(program: Record<string, string>) {
  const data = (type: string, bytes: Uint8Array | string) =>
    `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
  const shipped = {
    '/helper.json': data('application/json', JSON.stringify(program)),
    '/icons/128.png': data('image/png', ICON),
    '/': `${ORIGIN}/`,
  };
  let key = '';
  const saved: { name: string; file: Uint8Array }[] = [];
  await downloadAddOn(
    { getURL: (path) => shipped[path], getManifest: () => ({ version: '1.2.3' }) },
    {
      get: () => Promise.resolve(undefined),
      set: (_, value) => Promise.resolve(void (key = value)),
    },
    (name, file) => saved.push({ name, file: file as Uint8Array }),
  );
  const [{ name, file } = { name: '', file: new Uint8Array() }] = saved;
  return { name, file, key };
}

it('is one file, with the program, fillfree’s mark and this browser’s key', async () => {
  const { name, file, key } = await downloaded({ 'main.mjs': '// Starts.' });
  expect(name).toBe('fillfree.mcpb');
  expect(zipEntries(file).map((each) => each.name)).toEqual([
    'manifest.json',
    'icon.png',
    'pair.json',
    'main.mjs',
  ]);
  const text = async (each: string) => new TextDecoder().decode(await readZipEntry(file, each));
  expect(await readZipEntry(file, 'icon.png')).toEqual(ICON);
  expect(JSON.parse(await text('pair.json'))).toEqual({
    id: key.split('.')[0],
    origin: ORIGIN,
    key,
  });
  expect(JSON.parse(await text('manifest.json'))).toMatchObject({
    name: 'fillfree',
    version: '1.2.3',
    icon: 'icon.png',
    server: { type: 'node', entry_point: 'main.mjs' },
    compatibility: { platforms: ['darwin', 'win32'] },
  });
  expect(await text('main.mjs')).toBe('// Starts.');
});

it('runs, unpacked, as its manifest says, and answers this browser and its key', async () => {
  const port = await freePort();
  const { file, key } = await downloaded({
    ...helperProgram('helper'),
    'ports.mjs': `export const DOOR_VERSION = 1;\nexport const PORTS = [${String(port)}];`,
  });
  const files = new Map<string, Uint8Array>();
  for (const { name } of zipEntries(file)) {
    files.set(name, (await readZipEntry(file, name)) ?? new Uint8Array());
  }
  for (const [name, bytes] of files) writeFileSync(join(place, name), bytes);
  const { server } = JSON.parse(new TextDecoder().decode(files.get('manifest.json'))) as {
    server: { mcp_config: { command: string; args: string[] } };
  };
  expect(server.mcp_config.command).toBe('node');
  // Claude's app puts the folder it unpacked the file to in place of this.
  const args = server.mcp_config.args.map((each) => each.replace('${__dirname}', place));
  const program = spawn(process.execPath, args, {
    env: { ...process.env, HOME: place, USERPROFILE: place },
    stdio: ['pipe', 'ignore', 'inherit'],
  });
  ends.push(
    () =>
      new Promise((done) => {
        program.on('close', done);
        program.stdin.end();
      }),
  );
  const state = (headers: Record<string, string>) =>
    fetch(`http://127.0.0.1:${String(port)}/state`, { method: 'POST', headers }).then(
      ({ status }) => status,
      () => undefined,
    );
  const mine = { origin: ORIGIN, authorization: `Bearer ${key}` };
  await expect.poll(() => state(mine), { timeout: 10_000 }).toBe(200);
  expect(await state({ ...mine, authorization: 'Bearer another' })).toBe(401);
});
