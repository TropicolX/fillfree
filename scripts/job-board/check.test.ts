import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BoardJob } from '../../src/job-board/job';
import { packFile, type ShelfIndex, tableFile } from '../../src/job-board/shelf-index';
import { checkShelves, indexIn, MOST_BYTES, MOST_FILES } from './check';
import { writeFiles } from './files';
import { writeHeld } from './known';

const NOW = Date.parse('2027-03-01T09:00:00Z');
/** Jobs in Sweden, their names as hard to shrink as real ones, so one more is a small change. */
const many = (count: number, from = 0): BoardJob[] =>
  Array.from({ length: count }, (_, at) => ({
    job: String(Math.sin(at + from + 1)).slice(2),
    title: 'Software Engineer',
    places: ['Ystad'],
    countries: ['SE'],
    regions: [],
    remote: false,
  }));

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
  writeFileSync(
    join(folder, 'employers.json'),
    JSON.stringify([{ board: 'lever', name: 'harbour', company: 'Harbour Ferries' }]),
  );
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

function filesOf(jobs: BoardJob[]) {
  writeHeld(folder, new Map([['lever:harbour', { readAt: NOW, jobs }]]));
  writeFiles(folder, NOW);
}
const at = (name: string) => join(folder, 'files', '2', name);
/** Has the index say something else. */
const say = (change: (index: ShelfIndex) => void) => {
  const now = indexIn(folder);
  change(now);
  writeFileSync(at('index.json'), JSON.stringify(now));
};

describe('checking the board’s files before they’re put up', () => {
  it('reads each shelf’s tables, without the jobs gone since, and its packs of words', () => {
    filesOf(many(5_000));
    const said = '5000 jobs on 1 shelves, and 64 packs of words, each read, in 69 files';
    expect(checkShelves(folder)).toBe(said);
    filesOf(many(5_000, 2));
    expect(indexIn(folder).shelves['SE']?.parts).toHaveLength(2);
    expect(indexIn(folder).shelves['SE']?.gone).toBeDefined();
    const now = '5000 jobs on 1 shelves, and 65 packs of words, each read, in 72 files';
    expect(checkShelves(folder)).toBe(now);
  });

  it('refuses more files than can be put up, with the last run’s among them', () => {
    filesOf(many(300));
    expect(() => checkShelves(folder, 5)).toThrow('There are 6 files, of at most 5');
    expect(checkShelves(folder, 6)).toContain('6 files');
    // Written whole again, with the pack and the table of before still there.
    filesOf(many(300, 200));
    expect(indexIn(folder).shelves['SE']?.parts).toHaveLength(1);
    expect(() => checkShelves(folder, 7)).toThrow('There are 8 files, of at most 7');
    expect(MOST_FILES).toBe(20_000);
  });

  it('refuses a file that’s too big to be put up, wherever it is', () => {
    filesOf(many(3));
    for (const name of ['big.json.gz', 'words/big.bin']) {
      writeFileSync(at(name), Buffer.alloc(MOST_BYTES));
      expect(checkShelves(folder), name).toContain('3 jobs');
      writeFileSync(at(name), Buffer.alloc(MOST_BYTES + 1));
      const [file = ''] = name.split('/').slice(-1);
      const why = `${file} is 26214401 bytes, of at most 26214400`;
      expect(() => checkShelves(folder), name).toThrow(why);
      rmSync(at(name));
    }
  });

  it('refuses a table, a list of the jobs gone or a pack that isn’t there or can’t be read', () => {
    filesOf(many(5_000));
    filesOf(many(5_000, 2));
    const { parts = [], gone = '' } = indexIn(folder).shelves['SE'] ?? {};
    const [big = '', small = ''] = parts.map(({ name }) => name);
    for (const name of [tableFile(big), tableFile(small), gone, packFile(big, 1)]) {
      const whole = readFileSync(at(name));
      writeFileSync(at(name), whole.subarray(0, whole.length / 2));
      expect(() => checkShelves(folder), name).toThrow();
      rmSync(at(name));
      expect(() => checkShelves(folder)).toThrow(name);
      writeFileSync(at(name), whole);
    }
    expect(checkShelves(folder)).toContain('5000 jobs');
  });

  it('refuses a shelf, or all of them, with another number of jobs than the index says', () => {
    filesOf(many(3));
    say(({ shelves: { SE } }) => {
      if (SE) SE.jobs = 4;
    });
    expect(() => checkShelves(folder)).toThrow('SE has 3 jobs, where the index says 4');

    filesOf(many(3));
    say((now) => {
      now.jobs = 4;
    });
    expect(() => checkShelves(folder)).toThrow('The shelves don’t have all 4 jobs');
  });

  it('refuses a place with another number of jobs than the index says, or that it doesn’t say', () => {
    filesOf(many(3));
    say(({ places }) => {
      places['NO'] = 1;
    });
    expect(() => checkShelves(folder)).toThrow('0 jobs are in NO, where the index says 1');

    filesOf(many(3));
    say((now) => {
      now.places = {};
    });
    expect(() => checkShelves(folder)).toThrow('3 jobs are in SE, where the index says 0');
  });

  it('reads the companies with nothing open, and refuses one that has a job', () => {
    const known = [
      { board: 'lever', name: 'harbour', company: 'Harbour Ferries' },
      { board: 'lever', name: 'kelpline', company: 'Kelpline' },
    ];
    writeFileSync(join(folder, 'employers.json'), JSON.stringify(known));
    const held = { harbour: many(3), kelpline: [] };
    writeHeld(
      folder,
      new Map(Object.entries(held).map(([name, jobs]) => [`lever:${name}`, { readAt: NOW, jobs }])),
    );
    writeFiles(folder, NOW);
    expect(checkShelves(folder)).toBe(
      '3 jobs on 1 shelves, and 1 packs of words, each read, in 7 files, and 1 companies with none',
    );
    const none = at(indexIn(folder).none ?? '');
    writeFileSync(none, gzipSync('["HARBOUR ferries, Ltd"]'));
    expect(() => checkShelves(folder)).toThrow(
      'Harbour Ferries has jobs, and is said to have none',
    );
    writeFileSync(none, gzipSync('{}'));
    expect(() => checkShelves(folder)).toThrow();
    rmSync(none);
    expect(() => checkShelves(folder)).toThrow('none-');
  });
});
