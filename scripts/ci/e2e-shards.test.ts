import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chromiumSpecs, filesOfShard, parseShard, recordedDurations, shardsOf } from './e2e-shards';

describe('the Chromium spec files', () => {
  it('are the test files Playwright finds, without Firefox’s and the release check’s', () => {
    const root = mkdtempSync(join(tmpdir(), 'fillfree-shards-'));
    const e2e = join(root, 'e2e');
    for (const file of [
      'queue.spec.ts',
      'detection.firefox.spec.ts',
      'release/release.spec.ts',
      'more/nested.spec.ts',
      'fixtures.ts',
      'unit.test.ts',
    ]) {
      mkdirSync(dirname(join(e2e, file)), { recursive: true });
      writeFileSync(join(e2e, file), '');
    }
    try {
      expect(chromiumSpecs(e2e)).toEqual(['more/nested.spec.ts', 'queue.spec.ts', 'unit.test.ts']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.each([1, 2, 6, 8, 10])('each land in exactly one of %i shards', (total) => {
    const shards = shardsOf(chromiumSpecs(), recordedDurations(), total);
    expect(shards).toHaveLength(total);
    expect(shards.flat().sort()).toEqual(chromiumSpecs());
  });

  it('have times that name only files still there', () => {
    const specs = new Set(chromiumSpecs());
    expect(Object.keys(recordedDurations()).filter((file) => !specs.has(file))).toEqual([]);
  });
});

describe('the split', () => {
  it('goes by time, not by count: a long file has a shard to itself', () => {
    const short = Array.from({ length: 10 }, (_, i) => `short-${String(i)}.spec.ts`);
    const durations = {
      'long.spec.ts': 100,
      ...Object.fromEntries(short.map((file) => [file, 1] as const)),
    };
    expect(shardsOf(['long.spec.ts', ...short], durations, 2)).toEqual([
      ['long.spec.ts'],
      [...short].sort(),
    ]);
  });

  it('counts a file with no time as the median file', () => {
    const durations = { 'a.spec.ts': 10, 'b.spec.ts': 20, 'c.spec.ts': 30 };
    // At 20 seconds, the new file joins b's shard; at nothing, it would join c's.
    expect(shardsOf(['a.spec.ts', 'b.spec.ts', 'c.spec.ts', 'new.spec.ts'], durations, 2)).toEqual([
      ['a.spec.ts', 'c.spec.ts'],
      ['b.spec.ts', 'new.spec.ts'],
    ]);
  });

  it('takes the median from files that ran tests', () => {
    const live = { 'live-a.spec.ts': 0, 'live-b.spec.ts': 0 };
    const durations = { 'a.spec.ts': 10, 'b.spec.ts': 20, 'c.spec.ts': 30, ...live };
    const files = [...Object.keys(durations), 'new.spec.ts'];
    // At the median of 10, 20 and 30, the new file joins b's shard; at 10, with the live checks'
    // nothing, it would join c's.
    expect(shardsOf(files, durations, 2)).toEqual([
      ['a.spec.ts', 'c.spec.ts', 'live-a.spec.ts', 'live-b.spec.ts'],
      ['b.spec.ts', 'new.spec.ts'],
    ]);
  });

  it('is the same whatever order the files come in', () => {
    const files = chromiumSpecs();
    expect(shardsOf([...files].reverse(), recordedDurations(), 8)).toEqual(
      shardsOf(files, recordedDurations(), 8),
    );
  });
});

describe('a shard', () => {
  it('is named as one part of a whole', () => {
    expect(parseShard('3/8')).toEqual({ current: 3, total: 8 });
  });

  it.each(['0/8', '9/8', '3', '3/', 'a/b', ''])('is not "%s"', (value) => {
    expect(() => parseShard(value)).toThrow('names one part of a whole');
  });

  it('of one is every file, from the repository’s root', () => {
    expect(filesOfShard('1/1')).toEqual(chromiumSpecs().map((file) => `e2e/${file}`));
  });
});
