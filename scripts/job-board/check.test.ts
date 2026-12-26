import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BoardJob } from '../../src/job-board/job';
import { BoardIndex } from '../../src/job-board/places';
import { checkFiles } from './check';
import { writeFiles } from './files';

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
  const held = { 'lever:harbour': { readAt: NOW, jobs } };
  writeFileSync(join(folder, 'held.json'), JSON.stringify(held));
  writeFiles(folder, NOW);
}
const at = (name: string) => join(folder, 'files', '1', name);
const index = () => BoardIndex.parse(JSON.parse(readFileSync(at('index.json'), 'utf8')));
const reindex = (change: (index: BoardIndex) => void) => {
  const now = index();
  change(now);
  writeFileSync(at('index.json'), JSON.stringify(now));
};

describe('checking the board’s files before they’re put up', () => {
  it('reads each place’s file, and its changes where it has some', () => {
    filesOf(many(300));
    expect(checkFiles(folder)).toBe('300 jobs in 1 places, each read as the extension will');
    filesOf(many(300, 1));
    expect(index().places['SE']?.changes).toBeDefined();
    expect(checkFiles(folder)).toBe('300 jobs in 1 places, each read as the extension will');
  });

  it('refuses a file that isn’t there or can’t be read, and changes that can’t be', () => {
    filesOf(many(300));
    filesOf(many(300, 1));
    const { file = '', changes = '' } = index().places['SE'] ?? {};
    for (const name of [file, changes]) {
      const whole = readFileSync(at(name));
      writeFileSync(at(name), whole.subarray(0, whole.length / 2));
      expect(() => checkFiles(folder)).toThrow();
      writeFileSync(at(name), gzipSync('{"jobs":[]}'));
      expect(() => checkFiles(folder)).toThrow();
      rmSync(at(name));
      expect(() => checkFiles(folder)).toThrow(name);
      writeFileSync(at(name), whole);
    }
    expect(checkFiles(folder)).toContain('300 jobs');
  });

  it('refuses a place, or everywhere, with another number of jobs than the index says', () => {
    filesOf(many(3));
    reindex(({ places }) => {
      if (places['SE']) places['SE'].jobs = 4;
    });
    expect(() => checkFiles(folder)).toThrow('SE has 3 jobs, where the index says 4');

    filesOf(many(3));
    reindex((now) => {
      now.jobs = 4;
    });
    expect(() => checkFiles(folder)).toThrow('Everywhere doesn’t have all 4 jobs');
  });
});
