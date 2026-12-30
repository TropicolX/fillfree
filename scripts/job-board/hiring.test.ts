import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BoardJob } from '../../src/job-board/job';
import { indexIn } from './check';
import { writeFiles } from './files';
import { hiringIn, hiringKey } from './hiring';
import { writeEntries } from './kept-files';
import { writeHeld } from './known';

const NOW = Date.parse('2027-03-01T09:00:00Z');
/** This many jobs in a country, their names as hard to shrink as real ones. */
const jobs = (country: string, count: number, from = 0): BoardJob[] =>
  Array.from({ length: count }, (_, at) => ({
    job: `${country}${String(Math.sin(at + from + 1)).slice(2)}`,
    title: 'Software Engineer',
    places: [],
    countries: [country],
    regions: [],
    remote: false,
  }));

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
  const employers = [
    { board: 'lever', name: 'harbour', company: 'Harbour Ferries' },
    { board: 'lever', name: 'harbour', eu: true, company: 'Harbour Ferries' },
    { board: 'ashby', name: 'northwind', company: 'Northwind Freight' },
    { board: 'ashby', name: 'quiet', company: 'Quiet Harbour' },
  ];
  writeFileSync(join(folder, 'employers.json'), JSON.stringify(employers));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

/** Writes the files of what each employer's board holds, by its key. */
function filesOf(held: Readonly<Record<string, BoardJob[]>>) {
  const boards = Object.entries(held).map(([key, its]) => [key, { readAt: NOW, jobs: its }]);
  writeHeld(folder, new Map(boards as [string, { readAt: number; jobs: BoardJob[] }][]));
  writeFiles(folder, NOW);
}
const said = () => hiringIn(folder).map(({ employer, jobs: its }) => [employer.company, its]);

describe('who has jobs in a folder’s files', () => {
  it('is each employer on any shelf, those with the most first', () => {
    filesOf({
      'lever:harbour': [...jobs('SE', 2), ...jobs('NO', 1)],
      'lever.eu:harbour': jobs('SE', 1, 500),
      'ashby:northwind': [...jobs('US', 3), ...jobs('SE', 1)],
    });
    expect(said()).toEqual([
      ['Northwind Freight', 4],
      ['Harbour Ferries', 3],
      ['Harbour Ferries', 1],
    ]);
    expect(hiringIn(folder)[2]?.employer).toEqual({
      board: 'lever',
      name: 'harbour',
      eu: true,
      company: 'Harbour Ferries',
    });
  });

  it('has one of each one’s jobs, by its name on the board', () => {
    const [first, second] = [jobs('SE', 2), jobs('SE', 3, 500)];
    filesOf({ 'lever:harbour': first, 'ashby:northwind': second });
    const [northwind, harbour] = hiringIn(folder).map(({ job }) => job);
    expect(first.map(({ job }) => job)).toContain(harbour);
    expect(second.map(({ job }) => job)).toContain(northwind);
  });

  it('is told by its own site where a job system has one host for all', () => {
    const site = (name: string, company: string) => {
      const job = { ...jobs('SE', 1)[0], job: `${name}/7`, title: `Diver at ${name}` };
      const its = { [job.job]: { said: '', readAt: NOW, job } };
      return [`jobs.gem.com/${name}`, { readAt: NOW, triedAt: NOW, company, jobs: its }] as const;
    };
    writeEntries(join(folder, 'systems'), [
      site('kelp-line', 'Kelpline'),
      site('tidewater', 'Tidewater'),
      site('kelpline-ports', 'Kelpline'),
    ]);
    filesOf({ 'lever.eu:harbour': jobs('SE', 3) });
    const all = hiringIn(folder);
    expect(all.map(({ employer, goesBy }) => [employer.name, goesBy])).toEqual([
      ['harbour', 'harbour'],
      ['jobs.gem.com', 'jobs.gem.com/kelp-line'],
      ['jobs.gem.com', 'jobs.gem.com/tidewater'],
      ['jobs.gem.com', 'jobs.gem.com/kelpline-ports'],
    ]);
    expect(all.map(hiringKey)).toEqual([
      'lever.eu:harbour',
      'careers:jobs.gem.com/kelp-line',
      'careers:jobs.gem.com/tidewater',
      'careers:jobs.gem.com/kelpline-ports',
    ]);
  });

  it('is told by its list where that’s last in its jobs’ addresses', () => {
    const ids = ['1f0e8a52-0c1d-4b7e-9a36-1d2c3b4a5e6f', '2f0e8a52-0c1d-4b7e-9a36-1d2c3b4a5e6f'];
    const site = (id: string, at: number) => {
      const page = `recruiting/jobs/Details/${String(at)}/${id}`;
      const job = { ...jobs('SE', 1)[0], job: page, title: `Diver ${String(at)}` };
      const its = { readAt: NOW, triedAt: NOW, company: 'Kelpline' };
      return [
        `recruiting.paylocity.com/${id}`,
        { ...its, jobs: { [page]: { said: '', readAt: NOW, job } } },
      ] as const;
    };
    writeEntries(join(folder, 'systems'), ids.map(site));
    filesOf({ 'lever:harbour': jobs('SE', 3) });
    expect(hiringIn(folder).map(({ goesBy }) => goesBy)).toEqual([
      'harbour',
      ...ids.map((id) => `recruiting.paylocity.com/${id}`),
    ]);
  });

  it('is each company on a careers site by itself', () => {
    const page = (id: string, company: string) =>
      [id, { company, readAt: NOW, job: { ...jobs('SE', 1)[0], job: id } }] as const;
    const pages = [page('1', 'Tidewater'), page('2', 'Kelpline'), page('3', 'Kelpline')];
    const read = { readAt: NOW, triedAt: NOW, others: {}, refused: {} };
    writeEntries(join(folder, 'careers'), [
      ['jobs.harbours.example', { ...read, jobs: Object.fromEntries(pages) }],
    ]);
    filesOf({ 'ashby:northwind': jobs('SE', 3) });
    expect(said()).toEqual([
      ['Northwind Freight', 3],
      ['Kelpline', 2],
      ['Tidewater', 1],
    ]);
  });

  it('counts the jobs of a shelf’s small tables too, and none that’s gone', () => {
    filesOf({ 'lever:harbour': jobs('SE', 300) });
    filesOf({ 'lever:harbour': jobs('SE', 300, 2), 'ashby:northwind': jobs('SE', 1, 900) });
    expect(indexIn(folder).shelves['SE']?.parts).toHaveLength(2);
    expect(indexIn(folder).shelves['SE']?.gone).toBeDefined();
    expect(said()).toEqual([
      ['Harbour Ferries', 300],
      ['Northwind Freight', 1],
    ]);
  });
});
