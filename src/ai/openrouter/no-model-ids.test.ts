import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * SPEC 2.3: "Free models come and go, so none is hard-coded … no free model's ID is written in
 * the code." What ships is `src`; its tests and fixtures may name made-up ones.
 */

const SRC = resolve(import.meta.dirname, '../..');

function shipped(path: string): string[] {
  if (!statSync(path).isDirectory()) return /\.tsx?$/.test(path) ? [path] : [];
  return readdirSync(path).flatMap((name) => shipped(join(path, name)));
}

/** An OpenRouter model's ID with its free variant: `maker/model:free`. */
const FREE_MODEL_ID = /[a-z0-9][\w.-]*\/[\w.-]+:free\b/i;

describe('the free models fillfree uses', () => {
  it('are the account’s, as OpenRouter lists them: no free model’s ID is in the code', () => {
    const files = shipped(SRC).filter(
      (file) => !/\.(browser\.)?test\.tsx?$|\.fixture\.ts$/.test(file),
    );
    const naming = files.filter((file) => FREE_MODEL_ID.test(readFileSync(file, 'utf8')));

    expect(files.length).toBeGreaterThan(100);
    expect(naming).toEqual([]);
  });
});
