import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readEntries, writeEntries } from './kept-files';

let folder = '';
let kept = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
  kept = join(folder, 'held');
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

const some = (count: number, says = 'open') =>
  Array.from({ length: count }, (_, at) => [`ashby:harbour-${String(at)}`, { at, says }] as const);
const filesHolding = (says: string) =>
  readdirSync(kept).filter((name) => readFileSync(join(kept, name), 'utf8').includes(says));

describe('a folder of entries', () => {
  it('holds nothing before it’s first written', () => {
    expect(readEntries(kept)).toEqual(new Map());
  });

  it('holds what was last written, over many files', () => {
    writeEntries(kept, some(500));
    expect(readEntries(kept)).toEqual(new Map(some(500)));
    expect(filesHolding('open')).toHaveLength(64);
    writeEntries(kept, some(1, 'closed'));
    expect(readEntries(kept)).toEqual(new Map(some(1, 'closed')));
    expect(filesHolding('open')).toEqual([]);
  });

  it('has a name in one file, whatever else there is', () => {
    writeEntries(kept, some(9));
    const [was] = filesHolding('"ashby:harbour-3"');
    writeEntries(kept, some(500).toReversed());
    expect(filesHolding('"ashby:harbour-3"')).toEqual([was]);
  });

  it('is an error to read where a file of it is cut short', () => {
    writeEntries(kept, some(500));
    const file = join(kept, '7.json');
    writeFileSync(file, readFileSync(file, 'utf8').slice(0, -9));
    expect(() => readEntries(kept)).toThrow(SyntaxError);
    // One being written as its run was stopped is passed over.
    writeEntries(kept, some(500));
    writeFileSync(`${file}.new`, '{');
    expect(readEntries(kept).size).toBe(500);
  });

  it('is read from the one file an earlier version wrote, until it’s written again', () => {
    writeEntries(kept, some(2));
    writeFileSync(`${kept}.json`, JSON.stringify(Object.fromEntries(some(5, 'before'))));
    expect(readEntries(kept)).toEqual(new Map(some(5, 'before')));
    writeEntries(kept, some(3));
    expect(readEntries(kept)).toEqual(new Map(some(3)));
    expect(readdirSync(folder)).toEqual(['held']);
  });
});
