import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BoardJob, Region } from '../../src/job-board/job';
import { EVERYWHERE, placesOf } from '../../src/job-board/places';
import { indexIn, jobsOn } from './check';
import { writeFiles } from './files';
import { writeEntries } from './kept-files';
import { writeHeld, writeOnSystems } from './known';
import { readTitles } from './known-titles';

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
  return writeFiles(folder, now, how);
}
const at = (name = '') => join(folder, 'files', name);
/** The jobs in a place, as someone who fetched the files would have them. */
const inPlace = (place: string) =>
  Object.values(indexIn(folder).shelves)
    .flatMap((shelf) => jobsOn(folder, shelf))
    .filter((one) => place === EVERYWHERE || placesOf(one).includes(place));
const jobsOf = (place: string) => inPlace(place).map((one) => [one.employer.company, one.job]);
/** The other boards each of those jobs is on, by its name: each as its board and its name there. */
const alsoOf = (place: string) =>
  Object.fromEntries(
    inPlace(place).map(({ job: name, also = [] }) => [
      name,
      also.map((there) => `${there.board} ${there.name}/${there.job}`),
    ]),
  );

describe('the board’s files', () => {
  it('have every employer’s jobs, and say how many each place has', () => {
    const said = filesOf(
      [job('1', { countries: ['SE', 'GB'], regions: ['EU'] }), job('2')],
      [inSweden('3')],
    );
    expect(said).toBe('3 jobs on 2 shelves, 2 written whole');
    const { at: when, jobs, places } = indexIn(folder);
    expect([when, jobs]).toEqual([NOW, 3]);
    expect(places).toEqual({ SE: 2, GB: 1, EU: 1, unsaid: 1 });
    // An employer whose own name isn't known goes by its board's name for it.
    expect(jobsOf('SE')).toEqual([
      ['harbour', '3'],
      ['Northwind Freight', '1'],
    ]);
    expect(jobsOf('unsaid')).toEqual([['Northwind Freight', '2']]);
  });

  it('have none whose title says there’s no job, and none of an employer with no other', () => {
    filesOf(
      [inSweden('1', 'Night Cook'), inSweden('2', 'General Application')],
      [inSweden('3', 'Talent Pool: Divers')],
    );
    expect(indexIn(folder)).toMatchObject({ jobs: 1, places: { SE: 1 } });
    expect(jobsOf('SE')).toEqual([['Northwind Freight', '1']]);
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
    expect(indexIn(folder).jobs).toBe(3);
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

  it('have those of employers on job systems, and not again what a careers site has of theirs', () => {
    const company = 'Kelpline Ports';
    const kept = (id: string, title: string) => ({ readAt: NOW, job: inSweden(id, title) });
    const site = { company, readAt: NOW, triedAt: NOW };
    const jobs = { 'careers/7': { said: '', ...kept('careers/7', 'Diver') } };
    writeEntries(join(folder, 'systems'), [['kelpline.bamboohr.com', { ...site, jobs }]]);
    const pages = {
      'jobs/8': { company, ...kept('jobs/8', 'Diver') },
      'jobs/9': { company, ...kept('jobs/9', 'Purser') },
    };
    const careers = { ...site, jobs: pages, others: {}, refused: {} };
    writeEntries(join(folder, 'careers'), [['careers.kelpline.example', careers]]);
    filesOf([inSweden('1')]);
    expect(jobsOf('SE')).toEqual([
      ['Northwind Freight', '1'],
      [company, 'careers/7'],
      [company, 'jobs/9'],
    ]);
  });

  it('have those on Work at a Startup once, and take none it hasn’t as a sign there are none', () => {
    const company = 'Northwind Freight';
    const kept = (id: string, title: string) => ({ readAt: NOW, job: inSweden(id, title) });
    const read = { readAt: NOW, triedAt: NOW };
    const of = (...titles: [id: string, title: string][]) =>
      Object.fromEntries(titles.map(([id, title]) => [id, { said: '', ...kept(id, title) }]));
    const on = 'www.workatastartup.com';
    const theirs = {
      ...of(['7', 'Senior Engineer'], ['8', 'Purser'], ['9', 'Diver']),
      // Of a title their own site has, in another country.
      10: { said: '', readAt: NOW, job: job('10', { title: 'Purser', countries: ['NO'] }) },
    };
    writeEntries(join(folder, 'systems'), [
      [`${on}/northwind-freight`, { ...read, company, jobs: theirs }],
      // One with nothing there may have jobs elsewhere.
      [`${on}/kelpline`, { ...read, company: 'Kelpline', jobs: {} }],
      ['tidewater.bamboohr.com', { ...read, company: 'Tidewater', jobs: {} }],
    ]);
    const site = { ...read, others: {}, refused: {} };
    const pages = { 'jobs/2': { company, ...kept('jobs/2', 'Purser') } };
    writeEntries(join(folder, 'careers'), [
      ['careers.northwind.example', { ...site, jobs: pages }],
    ]);
    const listed = (id: string, title: string) => ({ company, job: inSweden(id, title) });
    const jobs = [listed('11', 'Diver'), listed('12', 'Night Cook')];
    writeFileSync(join(folder, 'new-grad.json'), JSON.stringify({ readAt: NOW, jobs }));
    filesOf([inSweden('1', 'Senior Engineer')]);
    expect(jobsOf('SE').map(([, id]) => id)).toEqual(['1', 'jobs/2', '9', '12']);
    expect(jobsOf('NO')).toEqual([[company, '10']]);
    expect(none()).toEqual(['Harbour', 'Tidewater']);
    // The ones left out are named on those they're the same as.
    expect(alsoOf('SE')).toEqual({
      1: ['work-at-a-startup northwind-freight/7'],
      'jobs/2': ['work-at-a-startup northwind-freight/8'],
      9: ['new-grad northwind-freight/11'],
      12: [],
    });
  });

  it('have the lists a job is on too, the one of its title that’s where theirs is', () => {
    const company = 'Northwind Freight';
    const inTown = (id: string, town: string, over: Partial<BoardJob> = {}) =>
      job(id, { places: [town], countries: ['NO'], ...over });
    const listed = (...jobs: BoardJob[]) => {
      const list = { readAt: NOW, jobs: jobs.map((one) => ({ company, job: one })) };
      writeFileSync(join(folder, 'new-grad.json'), JSON.stringify(list));
    };
    const own = [inTown('1', 'Nordhamn'), inTown('2', 'Fjordvik'), inTown('3', 'Fjordvik')];

    // Each is on one row, and the one in a town that's written another way is on the row that's left,
    // wherever it is among them.
    const [office, ...there] = [
      inTown('9', 'FJ HQ'),
      inTown('7', 'Fjordvik'),
      inTown('8', 'Fjordvik'),
    ];
    const on = (id: string) => [`new-grad northwind-freight/${id}`];
    for (const all of [
      [office, ...there],
      [...there, office],
    ]) {
      listed(...all);
      filesOf(own);
      expect(alsoOf('NO')).toEqual({ 1: on('9'), 2: on('7'), 3: on('8') });
    }

    // One that can be done from home as well is still in the town it names, before one that isn't or
    // the row of one that says no town.
    const remote = { remote: true };
    const nowhere = job('4', { countries: ['NO'] });
    listed(
      inTown('6', 'Remote', remote),
      inTown('7', 'Fjordvik', { places: ['Fjordvik', 'Remote (NO)'], ...remote }),
    );
    filesOf([nowhere, ...own.slice(0, 2)], [], NOW, { fewer: true });
    expect(alsoOf('NO')).toEqual({ 4: on('6'), 1: [], 2: on('7') });

    // Being “Remote” too, or from the same country or part of the world, says less than the town.
    const orElse = (id: string, ...places: string[]) => job(id, { places, countries: ['NO'] });
    for (const [from, its, theirs] of [
      ['Remote (NO)', ['Remote'], ['Remote']],
      ['Remote (NO)', ['Remote (NO)'], ['Remote (NO)']],
      ['Remote (NO)', ['Remote (NO)'], ['Remote']],
      ['Remote (NO)', ['Remote (NO)'], []],
      ['Remote (EU)', ['Remote (EU)'], []],
      ['Remote (Nordics)', ['Remote (Nordics)'], []],
    ] as const) {
      listed(orElse('7', 'Fjordvik', from));
      const both = [orElse('1', 'Nordhamn', ...its), orElse('2', 'Fjordvik', ...theirs)];
      filesOf(both, [], NOW, { fewer: true });
      expect(alsoOf('NO')).toEqual({ 1: [], 2: on('7') });
    }
    // So does a town that’s written another way, but not before the one by its name.
    listed(orElse('7', 'Fjordvik, VL', 'Remote (NO)'));
    const [near, far] = [orElse('2', 'Fjordvik Harbour, VL'), orElse('1', 'Nordhamn', 'Norway')];
    filesOf([far, near], [], NOW, { fewer: true });
    expect(alsoOf('NO')).toEqual({ 1: [], 2: on('7') });
    filesOf([near, orElse('3', 'Fjordvik')], [], NOW, { fewer: true });
    expect(alsoOf('NO')).toEqual({ 2: [], 3: on('7') });
    // One that’s from anywhere in a country is the row that says the same, before a town there.
    listed(inTown('7', 'Norway', remote));
    const [town, anywhere] = [inTown('1', 'Nordhamn, Norway'), inTown('2', 'Remote (NO)', remote)];
    filesOf([town, anywhere], [], NOW, { fewer: true });
    expect(alsoOf('NO')).toEqual({ 1: [], 2: on('7') });
    filesOf([town, inTown('3', 'Fjordvik')], [], NOW, { fewer: true });
    expect(alsoOf('NO')).toEqual({ 1: on('7'), 3: [] });

    // With none left, or only ones in another country, it's on no row, and none of its own either.
    listed(...['7', '8', '9', '10'].map((id) => inTown(id, 'Fjordvik')));
    filesOf(own.slice(0, 2), [], NOW, { fewer: true });
    expect(alsoOf('everywhere')).toEqual({ 1: on('8'), 2: on('7') });
    listed(inTown('7', 'Kelpwick', { countries: ['SE'] }));
    filesOf(own);
    expect(alsoOf('everywhere')).toEqual({ 1: [], 2: [], 3: [] });
  });

  it('have a job with each of the lists it’s on, and write it again as that changes', () => {
    const company = 'Northwind Freight';
    const own = [inSweden('1', 'Diver'), ...many(20)];
    filesOf(own);
    expect(alsoOf('SE')).toMatchObject({ 1: [] });

    const kept = { said: '', readAt: NOW, job: inSweden('7', 'Diver') };
    const site = { readAt: NOW, triedAt: NOW, company, jobs: { 7: kept } };
    writeEntries(join(folder, 'systems'), [['www.workatastartup.com/northwind', site]]);
    const list = { readAt: NOW, jobs: [{ company, job: inSweden('8', 'Diver') }] };
    writeFileSync(join(folder, 'new-grad.json'), JSON.stringify(list));
    const both = ['work-at-a-startup northwind/7', 'new-grad northwind-freight/8'];
    expect(filesOf(own)).toContain('21 jobs on 1 shelves, 0 written whole');
    expect(alsoOf('SE')).toMatchObject({ 1: both });

    rmSync(join(folder, 'new-grad.json'));
    filesOf(own);
    expect(alsoOf('SE')).toMatchObject({ 1: both.slice(0, 1) });
  });

  it('say of a job what only a list does, its pay and the visa, where it’s the one the list has', () => {
    const company = 'Northwind Freight';
    const pay = (min: number) => ({ currency: 'SEK', min, per: 'year' as const });
    const [on, his] = ['www.workatastartup.com/northwind', { readAt: NOW, triedAt: NOW, company }];
    const listed = (over: Partial<BoardJob>) => {
      const its = { ...inSweden('7', 'Diver'), places: ['Ystad'], ...over };
      const jobs = { 7: { said: '', readAt: NOW, job: its } };
      writeEntries(join(folder, 'systems'), [[on, { ...his, jobs }]]);
    };
    const said = (over: Partial<BoardJob> = {}) => {
      filesOf([{ ...inSweden('1', 'Diver'), places: ['Ystad'], ...over }]);
      return inPlace('SE').map((one) => [one.pay, one.visa, one.relocation]);
    };
    listed({ pay: pay(50_000), visa: 'yes', relocation: true });
    expect(said()).toEqual([[pay(50_000), 'yes', true]]);
    // What its employer's own board says stands.
    expect(said({ pay: pay(60_000), visa: 'no' })).toEqual([[pay(60_000), 'no', true]]);
    // One with no place of its own can be the list's, and one in another town can't, as its pay can be
    // another.
    expect(said({ places: [] })).toEqual([[pay(50_000), 'yes', true]]);
    expect(said({ places: ['Kelpwick'] })).toEqual([[undefined, undefined, undefined]]);

    // The nearer list's before the other's, which says the rest.
    const list = (over: Partial<BoardJob>) => {
      const second = { ...inSweden('8', 'Diver'), ...over };
      const jobs = [{ company, job: second }];
      writeFileSync(join(folder, 'new-grad.json'), JSON.stringify({ readAt: NOW, jobs }));
    };
    listed({ pay: pay(50_000), visa: 'no', places: [] });
    list({ pay: pay(40_000), relocation: true, places: ['Ystad'] });
    expect(said()).toEqual([[pay(40_000), 'no', true]]);
    list({ pay: pay(40_000), relocation: true, places: ['Kelpwick'] });
    expect(said()).toEqual([[pay(50_000), 'no', undefined]]);
  });

  describe('say what a list does of a job on the one that’s surely it,', () => {
    const list = (...all: Partial<BoardJob>[]) => {
      const its = { ...inSweden('8', 'Diver'), remote: true, visa: 'no' as const };
      const jobs = all.map((over) => ({ company: 'Northwind Freight', job: { ...its, ...over } }));
      writeFileSync(join(folder, 'new-grad.json'), JSON.stringify({ readAt: NOW, jobs }));
    };
    /** What's said of each, by its name there, and which of them the list has. */
    const said = (...own: Partial<BoardJob>[]) => {
      filesOf(own.map((over, at) => ({ ...inSweden(String(at + 1), 'Diver'), ...over })));
      return inPlace('SE').map(({ visa, also }) => [visa, also !== undefined]);
    };
    const BOTH = ['no', true];
    const NEITHER = [undefined, false];
    const THERE = [undefined, true];
    const at = (place: string, remote = false) => ({ places: [place], remote });
    const [office, home] = [at('Ystad'), at('Remote', true)];

    it('which for a remote one with no place is the one that’s remote too', () => {
      list({});
      // One alone is it, though it's under an office.
      expect(said(office)).toEqual([BOTH]);
      expect(said(office, home)).toEqual([NEITHER, BOTH]);
      expect(said(home, office)).toEqual([BOTH, NEITHER]);
      // Of two that are as near it's said on neither, as the pay and the visa can be the other's.
      expect(said(office, at('Kelpwick'))).toEqual([THERE, NEITHER]);
      expect(said(home, home)).toEqual([THERE, NEITHER]);
      // Nor on any where the list has two that are as near, as each can say another.
      list({ job: '8' }, { job: '9' });
      expect(said(office, home)).toEqual([THERE, THERE]);
      // And one that isn't remote is likelier under an office.
      list({ remote: false });
      expect(said(home, office)).toEqual([NEITHER, BOTH]);
    });

    it.each(['Sweden', 'Remote (Sweden)'])('and so it is for one in %s', (place) => {
      list({ places: [place] });
      expect(said(at('Sweden', true), at('Sweden', true))).toEqual([THERE, NEITHER]);
      expect(said(at('Ystad, Sweden'), at('Kelpwick, Sweden'))).toEqual([THERE, NEITHER]);
      expect(said(at('Ystad, Sweden'), home)).toEqual([NEITHER, BOTH]);
      expect(said(at('Sweden'), at('Sweden', true))).toEqual([NEITHER, BOTH]);
      // The country by its name is nearer than a town in it.
      expect(said(at('Ystad, Sweden', true), at('Sweden', true))).toEqual([NEITHER, BOTH]);
    });

    it('and for one in a town the one that’s there', () => {
      list({ places: ['Kelpwick'] });
      expect(said(home, at('Kelpwick, Sweden'))).toEqual([NEITHER, BOTH]);
      expect(said(at('Kelpwick'), at('Kelpwick', true))).toEqual([NEITHER, BOTH]);
      expect(said(at('Kelpwick'), at('Kelpwick'))).toEqual([THERE, NEITHER]);
      // Two of the list's are as unsure of one there, unless only one of them is in that town.
      list({ job: '8', places: ['Kelpwick'] }, { job: '9', places: ['Kelpwick'] });
      expect(said(at('Kelpwick'), office)).toEqual([THERE, THERE]);
      list({ job: '8', places: [] }, { job: '9', places: ['Kelpwick'] });
      expect(said(at('Kelpwick'), office)).toEqual([BOTH, THERE]);
      // Nor is one sure of what's left where the job it's nearer to is another's.
      const inOffices = { job: '8', places: ['Kelpwick'], remote: false };
      list(inOffices, { job: '9', places: [], remote: false });
      expect(said(at('Kelpwick'), at('Ystad', true))).toEqual([BOTH, THERE]);
      list({ places: ['Kelpwick'] });
      // Being "Remote" too isn't a town they share, nor is a country that the town's place ends in.
      list({ places: ['Remote', 'Kelpwick'] });
      expect(said(home, at('Kelpwick', true))).toEqual([NEITHER, BOTH]);
      list({ places: ['Kelpwick, Sweden'] });
      const harbour = at('Kelpwick Harbour, Sweden', true);
      expect(said(at('Sweden', true), harbour)).toEqual([NEITHER, BOTH]);
      // A part of the country has more than one town.
      list({ places: ['Skåne, Sweden'] });
      const [ystad, kelpwick] = [at('Ystad, Skåne, Sweden'), at('Kelpwick, Skåne, Sweden')];
      expect(said(ystad, kelpwick)).toEqual([THERE, NEITHER]);
      expect(said(ystad, at('Nordholm, Sweden'))).toEqual([BOTH, NEITHER]);
    });

    it('where a country is the same by its name and by its code, and “Remote” is none', () => {
      list({ places: ['SE'], remote: false });
      expect(said(at('Kelpwick'), at('Sweden'))).toEqual([NEITHER, BOTH]);
      list({ places: ['Remote', 'SE'] });
      expect(said(home, at('Sweden', true))).toEqual([NEITHER, BOTH]);
    });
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

  it('have what a list says as it’s read, however it’s written', () => {
    writeFileSync(join(folder, 'gazetteer.json'), '{"readAt":0,"names":{"DE":{"fohrhafen":9000}}}');
    const page = {
      company: 'Werken bij Pike &amp; Harrow',
      readAt: NOW,
      job: job('jobs/7', { title: 'Pilot &#8211; Night', places: ['F&ouml;hrhafen'] }),
    };
    const site = { readAt: NOW, triedAt: NOW, others: {}, refused: {} };
    const jobs = { 'jobs/7': page };
    writeEntries(join(folder, 'careers'), [['pike.example', { ...site, jobs }]]);
    filesOf([inSweden('1')]);
    expect(inPlace('DE')).toMatchObject([
      {
        employer: { company: 'Pike & Harrow' },
        ...{ title: 'Pilot – Night', places: ['Föhrhafen'] },
      },
    ]);
  });

  it('leave out a company, a job or a place whose name reads as nothing', () => {
    const page = (id: string, over: Partial<BoardJob>, company = 'Pike & Harrow') => ({
      ...{ company, readAt: NOW },
      job: job(id, { countries: ['DE'], ...over }),
    });
    const site = { readAt: NOW, triedAt: NOW, others: {}, refused: {} };
    writeEntries(join(folder, 'careers'), [
      ['kelpline.example', { ...site, jobs: { 1: page('1', { title: 'Cook' }, '&nbsp;') } }],
      [
        'pike.example',
        {
          ...site,
          jobs: {
            2: page('2', { title: '&nbsp;' }),
            3: page('3', { title: 'Pilot', places: ['<br>', 'Föhrhafen'] }),
          },
        },
      ],
    ]);
    filesOf([inSweden('1')]);
    expect(inPlace('DE')).toMatchObject([
      { employer: { company: 'Pike & Harrow' }, title: 'Pilot', places: ['Föhrhafen'] },
    ]);
  });

  /** The names of the companies with nothing open, as the last files have them. */
  const none = () => {
    const { none: name } = indexIn(folder);
    return name && (JSON.parse(gunzipSync(readFileSync(at(`2/${name}`))).toString()) as unknown);
  };

  describe('name the companies with nothing open,', () => {
    /** Knows of some employers on Lever, by the names their boards have, and what each is called. */
    const know = (companies: Record<string, string | undefined>) => {
      const known = Object.entries(companies).map(([name, company]) => ({
        ...{ board: 'lever', name },
        ...(company !== undefined && { company }),
      }));
      writeFileSync(join(folder, 'employers.json'), JSON.stringify([...EMPLOYERS, ...known]));
    };
    const holds = (held: Record<string, BoardJob[]>, now = NOW) => {
      const its = Object.entries(held).map(([name, jobs]) => {
        return [name === 'northwind' ? 'ashby:northwind' : `lever:${name}`, { readAt: NOW, jobs }];
      });
      writeHeld(folder, new Map(its as [string, { readAt: number; jobs: BoardJob[] }][]));
      return writeFiles(folder, now, { fewer: true });
    };

    it('each once, as it’s written, or by its board’s name for it as words', () => {
      know({
        ...{ 'pilot-soner': undefined, kelpline: ' Kelpline B.V. ', kelp: 'Kelpline', x: '!' },
        // One that's called just what its board is, and one with a board nobody's named too.
        ...{ 'tide.app': ' tide.app ', quayside: 'quaySide', 'quay-side': undefined },
      });
      const all = { harbour: [inSweden('1')], kelpline: [], kelp: [], x: [], northwind: [] };
      const others = { 'pilot-soner': [], 'tide.app': [], quayside: [], 'quay-side': [] };
      const said = holds({ ...all, ...others });
      expect(said).toBe('1 jobs on 1 shelves, 1 written whole, and 5 companies with none');
      const names = ['Kelpline', 'Northwind Freight', 'Pilot Soner', 'quaySide', 'tide.app'];
      expect(none()).toEqual(names);

      know({ kelp: 'Kelp &amp; Line Karriere', pike: 'Pike &amp; Harrow' });
      const pike = { company: 'Pike & Harrow', readAt: NOW, job: inSweden('jobs/7') };
      const site = { readAt: NOW, triedAt: NOW, others: {}, refused: {} };
      writeEntries(join(folder, 'careers'), [
        ['pike.example', { ...site, jobs: { 'jobs/7': pike } }],
      ]);
      holds({ harbour: [inSweden('1')], kelp: [], pike: [] });
      expect(none()).toEqual(['Kelp & Line']);
    });

    it('but for boards that aren’t for everyone, whose jobs are left out too', () => {
      know({ kelp: 'Kelpline Sandbox', tide: 'Tidewater Sandbox', pike: 'Pike' });
      holds({ harbour: [inSweden('1')], kelp: [inSweden('2')], tide: [], pike: [] });
      expect(jobsOf('SE')).toEqual([['harbour', '1']]);
      expect(none()).toEqual(['Pike']);
    });

    it('but for those with another board or site that couldn’t be read, or not all of it', () => {
      const names = [
        ...['kelp', 'tide', 'pike', 'pellworm', 'brightwater', 'inkwell', 'purser'],
        ...['nordhamn', 'fjordvik'],
      ];
      know(Object.fromEntries(names.map((name) => [name, `${name} ltd`])));
      const on = (known: object[]) => {
        const old = JSON.parse(readFileSync(join(folder, 'employers.json'), 'utf8')) as object[];
        writeFileSync(join(folder, 'employers.json'), JSON.stringify([...old, ...known]));
      };
      // One that answered nothing, and one that's gone, which has nothing left to read.
      on([
        { board: 'recruitee', name: 'kelp-as', company: 'Kelp' },
        { board: 'recruitee', name: 'tide-as', company: 'Tide', goneSince: NOW - 1 },
      ]);
      const read = { readAt: NOW, triedAt: NOW };
      const posting = { said: '', readAt: NOW };
      const general = { ...posting, job: inSweden('careers/7', 'General Application') };
      writeEntries(join(folder, 'systems'), [
        // With postings still to be read, one that says nothing, and one that's all read.
        ['pike.bamboohr.com', { ...read, jobs: {}, more: true }],
        ['pellworm.bamboohr.com', { ...read, jobs: { 1: general, 2: posting } }],
        ['brightwater.bamboohr.com', { ...read, jobs: { 1: general } }],
        ['inkwell.bamboohr.com', { ...read, readAt: 0, gone: true, jobs: {} }],
      ]);
      // A careers site there was no time for all of, and one that hasn't been read for days.
      const pool = (company: string) => ({
        jobs: { 'jobs/8': { company, readAt: NOW, job: inSweden('8', 'Talent Pool') } },
      });
      const site = { ...read, others: {}, refused: {} };
      writeEntries(join(folder, 'careers'), [
        ['careers.nordhamn.example', { ...site, ...pool('Nordhamn'), more: true }],
        [
          'careers.fjordvik.example',
          { ...site, ...pool('Fjordvik'), readAt: NOW - 100 * 3_600_000 },
        ],
        ['careers.brightwater.example', { ...site, ...pool('Brightwater') }],
      ]);
      // One that hasn't been read yet.
      writeOnSystems(folder, ['purser.bamboohr.com']);
      const nothing = Object.fromEntries(names.map((name) => [name, []]));
      holds({ harbour: [inSweden('1')], ...nothing });
      expect(none()).toEqual(['brightwater ltd', 'inkwell ltd', 'tide ltd']);
    });

    it('with those whose only postings are for no job, but not where one may have been missed', () => {
      // A careers site is read a page at a time.
      const page = { company: 'Pellworm Tides', readAt: NOW, job: inSweden('8', 'Talent Pool') };
      const site = { readAt: NOW, triedAt: NOW, others: {}, refused: {} };
      const jobs = { 'jobs/8': page };
      writeEntries(join(folder, 'careers'), [['careers.pellworm.example', { ...site, jobs }]]);
      holds({ harbour: [inSweden('1')], northwind: [inSweden('2', 'General Application')] });
      expect(none()).toEqual(['Northwind Freight']);
    });

    it('and none that has a job on another board, or on a list', () => {
      know({ brightwater: 'Brightwater', harbourside: 'Harbourside' });
      const listed = { company: 'Bright Water Ltd', job: inSweden('9') };
      writeFileSync(join(folder, 'new-grad.json'), JSON.stringify({ readAt: NOW, jobs: [listed] }));
      writeEntries(join(folder, 'systems'), [
        ['kelpline.bamboohr.com', { ...{ readAt: NOW, triedAt: NOW, jobs: {} } }],
        [
          'harbourside.bamboohr.com',
          {
            ...{ company: 'Harbourside AB', readAt: NOW, triedAt: NOW },
            jobs: { 'careers/7': { said: '', readAt: NOW, job: inSweden('careers/7') } },
          },
        ],
        ['fjordvik.bamboohr.com', { readAt: NOW, triedAt: NOW, jobs: {} }],
      ]);
      holds({ harbour: [inSweden('1')], brightwater: [], harbourside: [] });
      expect(none()).toEqual(['Fjordvik', 'Kelpline']);
    });

    it('in a file of its own, which stays for whoever has the index before', () => {
      holds({ harbour: [inSweden('1')], northwind: [] });
      const first = indexIn(folder).none ?? '';
      expect(first).toMatch(/^none-[\da-f]{12}\.json\.gz$/);
      // The same as long as they're the same, and none where every one has jobs.
      holds({ harbour: [inSweden('1')], northwind: [] }, NOW + 1);
      expect(indexIn(folder).none).toBe(first);
      holds({ harbour: [inSweden('1')], northwind: [inSweden('2')] });
      expect(indexIn(folder)).not.toHaveProperty('none');
      expect(readdirSync(at('2'))).toContain(first);
      holds({ harbour: [inSweden('1')], northwind: [inSweden('2')] });
      expect(readdirSync(at('2'))).not.toContain(first);
    });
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
        '  Content-Type: text/plain',
        '',
      ].join('\n'),
    );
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
    const employersIn = (place: string) => [
      ...new Map(inPlace(place).map(({ employer }) => [employer.name, employer])).values(),
    ];
    const northwind = { ...EMPLOYERS[0], licensed: { GB: 'Northwind Freight UK Ltd' } };
    const harbour = { ...EMPLOYERS[1], company: 'harbour', licensed: { NL: 'Harbour B.V.' } };
    expect(employersIn('everywhere')).toEqual([harbour, northwind]);
    expect(employersIn('SE')).toEqual([northwind]);

    // One not in either country is no one's to look up, and with no registers no one is.
    filesOf([inSweden('1'), inSweden('2')], [job('3', { countries: ['NL'] })]);
    expect(employersIn('SE')).toEqual([EMPLOYERS[0]]);
    rmSync(join(folder, 'registers.json'));
    filesOf([inUk, inSweden('2')], [job('3', { countries: ['NL'] })]);
    expect(employersIn('GB')).toEqual([EMPLOYERS[0]]);
  });

  it('are left as they are where more than a fifth of the jobs are gone', () => {
    filesOf(many(10));
    const [before, files] = [indexIn(folder), readdirSync(at('2'))];
    expect(() => filesOf(many(7), [], NOW + 1)).toThrow(
      '7 jobs, where there were 10: the last files are left as they are',
    );
    expect(indexIn(folder)).toEqual(before);
    expect(readdirSync(at('2'))).toEqual(files);
    filesOf(many(8));
    expect(jobsOf('SE')).toHaveLength(8);
  });

  it('are written with far fewer jobs where that’s said to be right', () => {
    filesOf(many(10));
    filesOf(many(3), [], NOW + 1, { fewer: true });
    expect(indexIn(folder).jobs).toBe(3);
    expect(jobsOf('SE')).toHaveLength(3);
  });

  it.each(['employers.json', 'held'])('are left as they are without %s', (name) => {
    filesOf(many(3));
    const before = readdirSync(at('2'));
    rmSync(join(folder, name), { recursive: true });
    expect(() => writeFiles(folder, NOW + 1)).toThrow('jobs:find and jobs:collect make them');
    expect(readdirSync(at('2'))).toEqual(before);
    expect(indexIn(folder).at).toBe(NOW);
  });

  it('have beside them what the titles of the jobs in them are like', () => {
    const titled = (...titles: string[]) => titles.map((title, id) => inSweden(String(id), title));
    const both = ['Night Pilot (Ystad)', 'General Application', 'Talent Pool: Divers'];
    filesOf(titled(...both, 'Cargo Lead'), titled(...both));
    expect([...(readTitles(folder)?.titles ?? [])]).toEqual(['night pilot']);
    expect(readdirSync(at())).not.toContain('titles.json');
  });

  it('don’t learn that from a job that was found by its title being like one', () => {
    const company = 'Kelpline Ports';
    const site = { readAt: NOW, triedAt: NOW, jobs: {}, others: {}, refused: {} };
    const learnt = (inWords: object) => {
      const job = { company, readAt: NOW, job: inSweden('jobs/7', 'Night Pilot'), ...inWords };
      const linked = { company, on: {}, others: {}, jobs: { 'jobs/7': job } };
      writeEntries(join(folder, 'careers'), [['kelpline.example', { ...site, linked }]]);
      filesOf([inSweden('1', 'Night Pilot')]);
      expect(jobsOf('SE')).toHaveLength(2);
      return [...(readTitles(folder)?.titles ?? [])];
    };
    expect(learnt({})).toEqual(['night pilot']);
    expect(learnt({ inWords: true })).toEqual([]);
  });

  it('take away what’s left of the layout before the shelves', () => {
    mkdirSync(at('1'), { recursive: true });
    writeFileSync(at('1/index.json'), '{}');
    filesOf(many(1));
    expect(readdirSync(at()).sort()).toEqual(['2', '_headers', 'licences.txt', 'robots.txt']);
  });
});
