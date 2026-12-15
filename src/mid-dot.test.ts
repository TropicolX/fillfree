import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..');
/** Where a resume's own lines are read: a dot there is the person's, between two of their cells. */
const READING = new Set(['src/resume/blocks.ts', 'src/resume/dates.ts']);

function files(path: string): string[] {
  const full = resolve(ROOT, path);
  if (!statSync(full).isDirectory()) return [full];
  return readdirSync(full).flatMap((name) => files(join(path, name)));
}

describe('a dot between two things said in a row', () => {
  it('is said with `DOT`, so a line never starts with it, everywhere fillfree draws one', () => {
    const wrong = files('src')
      .map((file) => relative(ROOT, file))
      .filter((file) => /\.tsx?$/u.test(file) && !/\.test\.tsx?$/u.test(file) && !READING.has(file))
      .flatMap((file) =>
        readFileSync(resolve(ROOT, file), 'utf8')
          .split('\n')
          .map((line, at) => ({ line, at }))
          // A plain space before it, outside a comment.
          .filter(({ line }) => line.includes(' ·') && !/^\s*(\/\/|\/\*|\*)/u.test(line))
          .map(({ at }) => `${file}:${String(at + 1)}`),
      );
    expect(wrong).toEqual([]);
  });
});
