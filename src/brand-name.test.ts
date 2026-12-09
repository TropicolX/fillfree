import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..');
/** Everything that ships or tests what ships. */
const SCAN = ['src', 'e2e', 'scripts', 'wxt.config.ts', 'package.json'];
const SKIP = new Set(['node_modules', '.output', '.wxt']);
const THIS_FILE = resolve(import.meta.filename);

function files(path: string): string[] {
  const full = resolve(ROOT, path);
  if (!statSync(full).isDirectory()) return [full];
  return readdirSync(full)
    .filter((name) => !SKIP.has(name))
    .flatMap((name) => files(join(path, name)));
}

describe('the product name', () => {
  const sources = SCAN.flatMap(files).filter((file) => file !== THIS_FILE);

  it('is always "fillfree": lowercase and one word', () => {
    const wrong = sources.filter((file) =>
      /FillFree|Fillfree|FILLFREE|Fill Free|fill-free/.test(readFileSync(file, 'utf8')),
    );
    expect(wrong).toEqual([]);
  });

  it('takes "a", not "an", in the docs too', () => {
    const docs = readdirSync(ROOT)
      .filter((name) => name.endsWith('.md'))
      .map((name) => resolve(ROOT, name));
    const wrong = [...sources, ...docs].filter((file) =>
      /\ban\s+fillfree/i.test(readFileSync(file, 'utf8')),
    );
    expect(wrong).toEqual([]);
  });
});
