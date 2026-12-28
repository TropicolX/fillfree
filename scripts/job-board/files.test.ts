import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Changes, withChanges } from '../../src/job-board/changes';
import { BoardFile, jobsIn } from '../../src/job-board/file';
import type { BoardJob, Region } from '../../src/job-board/job';
import { BoardIndex } from '../../src/job-board/places';
import { ShelfIndex } from '../../src/job-board/shelf-index';
import { writeFiles } from './files';
import { writeEntries } from './kept-files';
import { writeHeld } from './known';

const NOW = Date.parse('2027-03-01T09:00:00Z');
const EMPLOYERS = [
  { board: 'ashby', name: 'northwind', company: 'Northwind Freight' },
  { board: 'lever', name: 'harbour' },
];
const job = (id: string, over: Partial<BoardJob> = {}): BoardJob => ({
  job: id,
  title: 'Software Engineer',
  places: [],
  countries: [],
  regions: [],
  remote: false,
  ...over,
});
const inSweden = (id: string, title = 'Software Engineer') => job(id, { title, countries: ['SE'] });
/** Where a job is that's open to a part of the world. */
const openTo = (region: Region) => ({ countries: [], regions: [region], remote: true });
/** Jobs with names as hard to shrink as real ones, so that one more is a small change to many. */
const many = (count: number) =>
  Array.from({ length: count }, (_, at) =>
    inSweden(createHash('sha256').update(String(at)).digest('hex')),
  );

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
  writeFileSync(join(folder, 'employers.json'), JSON.stringify(EMPLOYERS));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

/** Writes the files of what the two employers' boards hold. */
function filesOf(
  northwind: BoardJob[],
  harbour: BoardJob[] = [],
  now = NOW,
  how?: Parameters<typeof writeFiles>[2],
) {
  const held = [
    ['ashby:northwind', { readAt: NOW, jobs: northwind }],
    ['lever:harbour', { readAt: NOW, jobs: harbour }],
  ] as const;
  writeHeld(folder, new Map(held));
  const [said, onShelves] = writeFiles(folder, now, how).split('\n');
  expect(onShelves).toBeDefined();
  return said;
}
const at = (name = '') => join(folder, 'files', '1', name);
const index = () => BoardIndex.parse(JSON.parse(readFileSync(at('index.json'), 'utf8')));
const open = (name: string): unknown => JSON.parse(gunzipSync(readFileSync(at(name))).toString());
/** A place's jobs, as someone who fetched its files would have them. */
function jobsOf(place: string) {
  const { file = '', changes } = index().places[place] ?? {};
  const whole = BoardFile.parse(open(file));
  const now = changes === undefined ? whole : withChanges(whole, Changes.parse(open(changes)));
  return jobsIn(now).map((one) => [one.employer.company, one.job]);
}

describe('the board’s files', () => {
  it('have each job in the file of every place it’s in, and say how many each has', () => {
    const said = filesOf(
      [job('1', { countries: ['SE', 'GB'], regions: ['EU'] }), job('2')],
      [inSweden('3')],
    );
    expect(said).toBe('3 jobs in 4 places, 5 files written whole');
    expect(index()).toMatchObject({
      at: NOW,
      jobs: 3,
      places: { SE: { jobs: 2 }, GB: { jobs: 1 }, EU: { jobs: 1 }, unsaid: { jobs: 1 } },
    });
    // An employer whose own name isn't known goes by its board's name for it.
    expect(jobsOf('SE')).toEqual([
      ['Northwind Freight', '1'],
      ['harbour', '3'],
    ]);
    expect(jobsOf('GB')).toEqual([['Northwind Freight', '1']]);
    expect(jobsOf('unsaid')).toEqual([['Northwind Freight', '2']]);
  });

  it('have those on Himalayas, but the ones on their employer’s own board too', () => {
    const kept = (company: string, title: string, id: string) => ({
      [`${company.toLowerCase()}/${id}`]: { company, seenAt: NOW, job: inSweden(id, title) },
    });
    const jobs = {
      // The same employer by a longer name, with a job of its own board's and another.
      ...kept('Northwind Freight Ltd', 'Sr. Engineer (Remote)', '7'),
      ...kept('Northwind Freight Ltd', 'Backend Engineer', '8'),
      ...kept('Brightwater', 'Senior Engineer', '9'),
    };
    writeFileSync(join(folder, 'himalayas.json'), JSON.stringify({ readAt: NOW, front: [] }));
    writeEntries(join(folder, 'himalayas-jobs'), Object.entries(jobs));
    filesOf([inSweden('1', 'Senior Engineer')]);
    expect(jobsOf('SE')).toEqual([
      ['Northwind Freight', '1'],
      ['Northwind Freight Ltd', '8'],
      ['Brightwater', '9'],
    ]);
    expect(index().jobs).toBe(3);
  });

  it('have those on careers sites, but not twice what a board or another list has too', () => {
    const page = (id: string, title: string) => ({
      [`jobs/${id}`]: { company: 'Northwind Freight AB', readAt: NOW, job: inSweden(id, title) },
    });
    const site = { readAt: NOW, triedAt: NOW, others: {}, refused: {} };
    const jobs = { ...page('7', 'Senior Engineer'), ...page('8', 'Backend Engineer') };
    writeEntries(join(folder, 'careers'), [['careers.northwind.example', { ...site, jobs }]]);
    const listed = (title: string, id: string) => ({
      company: 'Northwind Freight',
      job: inSweden(id, title),
    });
    writeFileSync(
      join(folder, 'new-grad.json'),
      JSON.stringify({
        readAt: NOW,
        jobs: [listed('Backend Engineer', '9'), listed('Engineer, New Grad', '10')],
      }),
    );
    filesOf([inSweden('1', 'Senior Engineer')]);
    expect(jobsOf('SE')).toEqual([
      ['Northwind Freight', '1'],
      ['Northwind Freight AB', '8'],
      ['Northwind Freight', '10'],
    ]);
  });

  describe('have a list’s job, and its employer’s site’s of the same title,', () => {
    const company = 'Northwind Freight';
    /** Which are there: '7' is the site's and '8' the list's, both in Fjordvik unless it's said. */
    function whose(listed: Partial<BoardJob>, own: Partial<BoardJob> = {}) {
      const of = (id: string, over: Partial<BoardJob>) =>
        job(id, { places: ['Fjordvik, NO'], countries: ['NO'], ...over });
      const jobs = { 'jobs/7': { company, readAt: NOW, job: of('7', own) } };
      const site = { readAt: NOW, triedAt: NOW, others: {}, refused: {}, jobs };
      writeEntries(join(folder, 'careers'), [['careers.northwind.example', site]]);
      const list = { readAt: NOW, jobs: [{ company, job: of('8', listed) }] };
      writeFileSync(join(folder, 'new-grad.json'), JSON.stringify(list));
      filesOf([]);
      return jobsOf('everywhere').map(([, id]) => id);
    }

    it.each<[string, Partial<BoardJob>, Partial<BoardJob>?]>([
      ['in the same town', { places: ['Fjordvik'] }],
      ['in one of the same towns', { places: ['Nordhamn', 'Fjordvik'] }],
      ['in a town of that name, in no country', { places: ['Fjordvik'], countries: [] }],
      ['nowhere', { places: [], countries: [] }],
      ['in a country with no town', { places: [] }],
      ['in one of the site’s towns', {}, { places: ['Nordhamn', 'Fjordvik'] }],
      ['in a town, where the site says nowhere', {}, { places: [], countries: [] }],
      ['remote in the country', { places: ['Norway'], remote: true }],
      ['remote in Europe', { places: ['Europe'], ...openTo('europe') }],
      ['remote anywhere', { places: ['Anywhere'], ...openTo('anywhere') }],
      ['remote in a country of the site’s part of the world', { remote: true }, openTo('europe')],
    ])('as one where it’s %s', (_, listed, own) => {
      expect(whose(listed, own)).toEqual(['7']);
    });

    it.each<[string, Partial<BoardJob>]>([
      ['in another town', { places: ['Nordhamn, NO'] }],
      ['in a town of that name in another country', { places: ['Fjordvik'], countries: ['DK'] }],
      ['somewhere in the country', { places: ['Norway'] }],
      ['remote in another', { places: ['Sweden'], countries: ['SE'], remote: true }],
      ['remote in Africa', { places: ['Africa'], ...openTo('africa') }],
    ])('as two where it’s %s', (_, listed) => {
      expect(whose(listed)).toEqual(['7', '8']);
    });

    it('as two where only their towns say they’re in two countries', () => {
      const towns = '{"readAt":0,"names":{"DE":{"kelpwick":9000},"NO":{"fjordvik":9000}}}';
      const inTown = (town: string, remote = false) => ({ places: [town], countries: [], remote });
      expect(whose(inTown('Fjordvik', true), inTown('Kelpwick'))).toEqual(['7']);
      writeFileSync(join(folder, 'gazetteer.json'), towns);
      expect(whose(inTown('Fjordvik', true), inTown('Kelpwick'))).toEqual(['7', '8']);
    });
  });

  it('have the New Grad list’s jobs but those on their employers’ own boards, with its licence', () => {
    const kept = (company: string, title: string, id: string) => ({
      company,
      job: job(id, { title, countries: ['SE'] }),
    });
    const jobs = [
      kept('Northwind Freight', 'Senior Engineer', '7'),
      kept('Northwind Freight', 'Engineer, New Grad', '8'),
      kept('Brightwater', 'Senior Engineer', '9'),
    ];
    writeFileSync(join(folder, 'new-grad.json'), JSON.stringify({ readAt: NOW, jobs }));
    filesOf([inSweden('1', 'Senior Engineer')]);
    expect(jobsOf('SE')).toEqual([
      ['Northwind Freight', '1'],
      ['Northwind Freight', '8'],
      ['Brightwater', '9'],
    ]);
    expect(readFileSync(join(folder, 'files', 'licences.txt'), 'utf8')).toMatch(
      /MIT License[\s\S]*Copyright \(c\) 2025 Vansh Bataviya/,
    );
  });

  it('have a job whose list names no country in its town’s, where the folder has the towns', () => {
    const jobs = [
      job('1', { places: ['Kelpwick'] }),
      job('2', { places: ['Kelpwick'], countries: ['SE'] }),
      job('3', { places: ['Remote, Kelpwick'], regions: ['EU'] }),
      job('4', { places: ['Head Office'] }),
    ];
    filesOf(jobs);
    expect(jobsOf('unsaid')).toHaveLength(2);

    writeFileSync(join(folder, 'gazetteer.json'), '{"readAt":0,"names":{"DE":{"kelpwick":9000}}}');
    filesOf(jobs);
    expect(jobsOf('DE')).toEqual([['Northwind Freight', '1']]);
    expect(jobsOf('SE')).toEqual([['Northwind Freight', '2']]);
    expect(jobsOf('EU')).toEqual([['Northwind Freight', '3']]);
    expect(jobsOf('unsaid')).toEqual([['Northwind Freight', '4']]);
  });

  it('have every job once in the one for everywhere, whose changes are kept beside it too', () => {
    const was = many(200);
    filesOf([job('1', { countries: ['SE', 'GB'], regions: ['EU'] }), job('2'), ...was]);
    expect(index().places['everywhere']).toMatchObject({ jobs: 202 });
    expect(jobsOf('everywhere')).toEqual(
      ['1', '2', ...was.map((one) => one.job)].map((id) => ['Northwind Freight', id]),
    );

    const { file } = index().places['everywhere'] ?? {};
    filesOf([job('1', { countries: ['SE', 'GB'], regions: ['EU'] }), ...was], [job('3')]);
    expect(index().places['everywhere']).toMatchObject({ jobs: 202, file });
    expect(jobsOf('everywhere')).toHaveLength(202);
    expect(jobsOf('everywhere')).toContainEqual(['harbour', '3']);
  });

  it('are the same ones, by the same names, where nothing has changed', () => {
    filesOf(many(3));
    const { places } = index();
    expect(filesOf(many(3), [], NOW + 1)).toBe('3 jobs in 1 places, 0 files written whole');
    expect(index()).toEqual({ at: NOW + 1, jobs: 3, places });
    // Sweden's, everywhere's and the index.
    expect(readdirSync(at())).toHaveLength(3);
  });

  it('keep a file whose jobs changed a little, with its changes beside it', () => {
    const was = many(200);
    filesOf(was);
    const file = index().places['SE']?.file;
    const now = [...was.slice(1), inSweden('new')];
    expect(filesOf(now)).toBe('200 jobs in 1 places, 0 files written whole');
    expect(index().places['SE']).toMatchObject({ jobs: 200, file });
    expect(jobsOf('SE')).toEqual(now.map((one) => ['Northwind Freight', one.job]));

    // The next changes are since the file, not since the last ones, whose file is let go in time.
    const left = was.slice(2);
    const [first] = readdirSync(at()).filter((name) => name.startsWith('SE-changes'));
    filesOf(left);
    expect(jobsOf('SE')).toHaveLength(198);
    expect(readdirSync(at())).toContain(first);
    filesOf(left);
    expect(readdirSync(at())).not.toContain(first);
  });

  it('are written again where more has changed than is worth keeping apart', () => {
    filesOf(many(20));
    const file = index().places['SE']?.file ?? '';
    expect(filesOf(many(40))).toBe('40 jobs in 1 places, 2 files written whole');
    expect(index().places['SE']).toMatchObject({ jobs: 40 });
    expect(index().places['SE']?.changes).toBeUndefined();
    expect(index().places['SE']?.file).not.toBe(file);
    expect(jobsOf('SE')).toHaveLength(40);
    // The last index's is there for whoever is about to fetch it, and nothing it didn't name.
    expect(readdirSync(at()).filter((name) => name.startsWith('SE'))).toHaveLength(2);
    expect(readdirSync(at())).toContain(file);
  });

  it('can be asked for by any page, and kept for good by the names that change with them', () => {
    filesOf(many(1));
    expect(readFileSync(join(folder, 'files', '_headers'), 'utf8')).toBe(
      [
        '/*',
        '  Access-Control-Allow-Origin: *',
        '/*.gz',
        '  Cache-Control: public, max-age=31536000, immutable',
        '/2/words/*',
        '  Cache-Control: public, max-age=31536000, immutable',
        '',
      ].join('\n'),
    );
  });

  it('have the same jobs on shelves beside them', () => {
    filesOf([job('1', { countries: ['SE', 'GB'] }), inSweden('2')], [inSweden('3')]);
    const from = join(folder, 'files', '2', 'index.json');
    const { at: when, jobs, shelves } = ShelfIndex.parse(JSON.parse(readFileSync(from, 'utf8')));
    expect([when, jobs]).toEqual([NOW, 3]);
    expect([shelves['SE']?.jobs, shelves['several']?.jobs]).toEqual([2, 1]);
  });

  it('are for the extension, and no search engine’s', () => {
    filesOf(many(1));
    const robots = readFileSync(join(folder, 'files', 'robots.txt'), 'utf8');
    expect(robots).toBe('User-agent: *\nDisallow: /\n');
  });

  it('have an employer’s entry on the registers of the countries it has jobs in', () => {
    const names = {
      GB: ['Northwind Freight UK Ltd'],
      NL: ['Northwind Freight B.V.', 'Harbour B.V.'],
    };
    const registers = Object.fromEntries(
      Object.entries(names).map(([country, all]) => [country, { readAt: NOW, names: all }]),
    );
    writeFileSync(join(folder, 'registers.json'), JSON.stringify(registers));
    const inUk = job('1', { countries: ['GB', 'SE'] });
    filesOf([inUk, inSweden('2')], [job('3', { countries: ['NL'] })]);
    const employersIn = (place: string) =>
      BoardFile.parse(open(index().places[place]?.file ?? '')).employers;
    const northwind = { ...EMPLOYERS[0], licensed: { GB: 'Northwind Freight UK Ltd' } };
    const harbour = { ...EMPLOYERS[1], company: 'harbour', licensed: { NL: 'Harbour B.V.' } };
    expect(employersIn('everywhere')).toEqual([northwind, harbour]);
    expect(employersIn('SE')).toEqual([northwind]);

    // One not in either country is no one's to look up, and with no registers no one is.
    filesOf([inSweden('1'), inSweden('2')], [job('3', { countries: ['NL'] })]);
    expect(employersIn('SE')).toEqual([EMPLOYERS[0]]);
    rmSync(join(folder, 'registers.json'));
    filesOf([inUk, inSweden('2')], [job('3', { countries: ['NL'] })]);
    expect(employersIn('GB')).toEqual([EMPLOYERS[0]]);
  });

  it('have no place whose jobs are all gone', () => {
    filesOf([...many(9), job('2', { countries: ['GB'] })]);
    filesOf(many(9));
    expect(Object.keys(index().places)).toEqual(['everywhere', 'SE']);
  });

  it('are left as they are where more than a fifth of the jobs are gone', () => {
    filesOf(many(10));
    const before = index();
    expect(() => filesOf(many(7), [], NOW + 1)).toThrow(
      '7 jobs, where there were 10: the last files are left as they are',
    );
    expect(index()).toEqual(before);
    expect(jobsOf('SE')).toHaveLength(10);
    filesOf(many(8));
    expect(jobsOf('SE')).toHaveLength(8);
  });

  it('are written with far fewer jobs where that’s said to be right, beside the last ones', () => {
    filesOf(many(10));
    const { file = '' } = index().places['SE'] ?? {};
    filesOf(many(3), [], NOW + 1, { fewer: true });
    expect(index().jobs).toBe(3);
    expect(jobsOf('SE')).toHaveLength(3);
    // Whoever has the last index can still fetch what it names.
    expect(readdirSync(at())).toContain(file);
  });

  it.each(['employers.json', 'held'])('are left as they are without %s', (name) => {
    filesOf(many(3));
    const before = readdirSync(at());
    rmSync(join(folder, name), { recursive: true });
    expect(() => writeFiles(folder, NOW + 1)).toThrow('jobs:find and jobs:collect make them');
    expect(readdirSync(at())).toEqual(before);
    expect(index().at).toBe(NOW);
  });

  it('are written whole where the last ones are lost', () => {
    filesOf(many(200));
    rmSync(at(index().places['SE']?.file));
    expect(filesOf([...many(200), inSweden('new')])).toBe(
      '201 jobs in 1 places, 1 files written whole',
    );
    expect(jobsOf('SE')).toHaveLength(201);
  });
});
