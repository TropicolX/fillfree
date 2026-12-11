import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isolatedTests } from './isolated';

describe('which Node test files run isolated', () => {
  let root: string;
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'isolated-'));
    for (const dir of ['src', 'lint', 'scripts']) mkdirSync(join(root, dir));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('isolates a test file that touches state its worker keeps, or mocks a module', () => {
    write('src/a/indexed.test.ts', "import 'fake-indexeddb/auto';");
    write('src/b/fake.test.tsx', "import { fakeBrowser } from 'wxt/testing/fake-browser';");
    write('lint/sink.test.ts', 'const restore = setLogSink(() => {});');
    write('scripts/api.test.ts', 'await browser.storage.local.get();');
    write('src/mocks.test.ts', "vi.mock('./lines', () => ({ linesOf: () => [] }));");
    write('src/pure.test.ts', 'expect(add(1, 2)).toBe(3); // the browser. Not an API');
    expect(isolatedTests(root)).toEqual([
      'lint/sink.test.ts',
      'scripts/api.test.ts',
      'src/a/indexed.test.ts',
      'src/b/fake.test.tsx',
      'src/mocks.test.ts',
    ]);
  });

  it('leaves out browser tests and files that aren’t tests', () => {
    write('src/page.browser.test.ts', "import 'fake-indexeddb/auto';");
    write('src/helper.ts', "import { fakeBrowser } from 'wxt/testing/fake-browser';");
    expect(isolatedTests(root)).toEqual([]);
  });
});
