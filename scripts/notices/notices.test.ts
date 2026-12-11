import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { canShip, readPackage, renderNotices } from './notices';

let root: string;
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** A package folder under a throwaway root, with the given files. */
function pkg(name: string, files: Record<string, string>) {
  root = mkdtempSync(join(tmpdir(), 'notices-'));
  const dir = join('node_modules', name);
  mkdirSync(join(root, dir), { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(join(root, dir, file), text);
  return { name, dir };
}

describe('readPackage', () => {
  it('keeps the licence file and then the notice file, as Apache-2.0 asks', () => {
    const notice = readPackage(
      pkg('dexie-like', {
        'package.json': JSON.stringify({
          version: '4.0.0',
          license: 'Apache-2.0',
          repository: { url: 'git+https://github.com/example/dexie-like.git' },
        }),
        LICENSE: 'Apache License\r\nVersion 2.0   \r\n',
        NOTICE: 'Dexie-like\nCopyright Example\n',
      }),
      root,
    );

    expect(notice).toEqual({
      name: 'dexie-like',
      version: '4.0.0',
      licence: 'Apache-2.0',
      source: 'https://github.com/example/dexie-like',
      text: 'Apache License\nVersion 2.0\n\nDexie-like\nCopyright Example',
    });
  });

  it('says so when a package ships no licence file, and gives the MIT terms its package.json names', () => {
    const notice = readPackage(
      pkg('quiet', {
        'package.json': JSON.stringify({
          version: '1.0.0',
          license: 'MIT',
          author: { name: 'Sam Example', email: 'sam@example.com' },
        }),
      }),
      root,
    );

    expect(notice.text).toMatch(
      /^quiet ships no licence file\. .* MIT, by Sam Example\.\n\nPermission is hereby granted/,
    );
    expect(notice.text).not.toContain('sam@example.com');
  });
});

describe('renderNotices', () => {
  it('lists every package, and prints a licence text shared by several packages once', () => {
    const shared = { licence: 'MIT', source: undefined, text: 'MIT License\nCopyright Example' };
    const markdown = renderNotices([
      { name: 'a', version: '1.0.0', ...shared },
      { name: 'b', version: '2.0.0', ...shared },
    ]);

    expect(markdown).toContain('| `a` | 1.0.0 | MIT | not given |');
    expect(markdown).toContain('| `b` | 2.0.0 | MIT | not given |');
    expect(markdown).toContain('### `a`, `b`');
    expect(markdown.split('MIT License').length - 1).toBe(1);
  });
});

describe('canShip', () => {
  it('ships a permissive licence, and an SPDX expression of them, and nothing else', () => {
    expect(
      ['MIT', '(MIT AND Zlib)', 'MIT AND Zlib', '(MIT OR GPL-3.0-only)', 'OFL-1.1'].map(canShip),
    ).toEqual([true, true, true, true, true]);
    expect(
      [
        'GPL-3.0-only',
        '(MIT AND GPL-3.0-only)',
        'Apache-2.0 WITH LLVM-exception',
        '((MIT OR Zlib) AND ISC)',
        'UNKNOWN',
        '',
      ].map(canShip),
    ).toEqual([false, false, false, false, false, false]);
  });
});
