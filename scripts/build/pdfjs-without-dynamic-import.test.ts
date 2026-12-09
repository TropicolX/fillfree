import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  withoutFakeWorker,
  withoutWasmFallback,
  withoutWorkerFallback,
} from './pdfjs-without-dynamic-import';

const BUILD = resolve(import.meta.dirname, '../../node_modules/pdfjs-dist/build');
const MAIN = resolve(BUILD, 'pdf.mjs');
const WORKER = resolve(BUILD, 'pdf.worker.min.mjs');

/** Imports of a script named by a variable: what Firefox's add-on lint flags. */
const importsByName = (code: string) =>
  code.match(/import\(\s*(?:\/\*[^*]*\*\/\s*)*[a-zA-Z`$]/g) ?? [];

describe('pdf.js without imports of a script named by a variable', () => {
  it("takes out the fake worker's import from pdf.js's main build", () => {
    const built = withoutFakeWorker(readFileSync(MAIN, 'utf8'), MAIN);

    expect(built).toContain('fillfree reads PDFs in a worker only.');
    expect(built?.includes('this.workerSrc);')).toBe(false);
  });

  it("takes out the image decoders' script fallback from the worker", () => {
    const built = withoutWasmFallback(readFileSync(WORKER, 'utf8'));

    expect(importsByName(readFileSync(WORKER, 'utf8'))).toHaveLength(1);
    expect(importsByName(built)).toEqual([]);
  });

  it('leaves every other module alone, and fails the build when pdf.js changes', () => {
    expect(withoutFakeWorker('const a = 1;', '/src/resume/pdf.ts')).toBeNull();
    expect(() => withoutFakeWorker('export {}', MAIN)).toThrow(/pdf.js no longer/);
    expect(() => withoutWasmFallback('export {}')).toThrow(/pdf.js no longer/);
  });

  it('finds the worker by what it is, whatever its name, and fails a build that has none', () => {
    const worker = { fileName: 'assets/renamed-123.mjs', source: readFileSync(WORKER, 'utf8') };
    const other = { fileName: 'assets/other.js', source: 'export const a = 1;' };

    withoutWorkerFallback([other, worker], true);

    expect(importsByName(worker.source)).toEqual([]);
    expect(other.source).toBe('export const a = 1;');
    expect(() => {
      withoutWorkerFallback([other], true);
    }).toThrow(/found no pdf.js worker/);
    expect(() => {
      withoutWorkerFallback([other], false);
    }).not.toThrow();
  });
});
