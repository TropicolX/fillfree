import { describe, expect, it } from 'vitest';
import { plainWords } from '../engine/fit';
import { titleWords } from '../jobs/fit/asks';
import type { ManyWords } from '../jobs/many-words';
import type { BoardJob, EmployerJobs } from './job';
import { FORM, keptAgain, KeptTable, keptTable, readKept } from './kept-table';
import { readTable, tableOf } from './table';
import { withTitles } from './table-fit';
import { joined } from './table-join';
import { saidByTitles } from './table-levels';
import { titleNumbers } from './table-same';

const NORTHWIND = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
const jobOf = (title: string, over: Partial<BoardJob> = {}): BoardJob => ({
  ...{ job: `the ${title}`, title, places: [], countries: ['SE'], regions: [], remote: false },
  ...over,
});
const heldOf = (...jobs: BoardJob[]): EmployerJobs[] => [{ employer: NORTHWIND, jobs }];
/** Two jobs that say most of what one can. */
const HELD = heldOf(
  jobOf('Senior Harbour Pilot (Föhrhafen)', {
    places: ['Ystad, Sweden', 'Kelpwick'],
    postedAt: Date.parse('2027-03-01T09:00:00Z'),
    foundAt: Date.parse('2027-03-01T10:23:07.123Z'),
    pay: { currency: 'SEK', min: 45_000, max: 60_000.5, per: 'month' },
    asks: {
      ...{ title: ['harbour', 'pilot'], years: 5, degree: 'master', languages: ['Danish'] },
      terms: [{ key: 'tide', shown: 'tide', weight: 2, asked: true }],
    },
    also: [{ board: 'work-at-a-startup', name: 'northwind', job: '4021' }],
  }),
  jobOf('Night Cook'),
  jobOf('Senior'),
);
const listed = (its: ManyWords) => ({
  ...{ ...its, counts: Array.from(its.counts), places: Array.from(its.places) },
});
/** A table with its columns of numbers in plain lists, to compare. */
const plainOf = ({ table, titles, words, levels, titleNumbers }: ReturnType<typeof readKept>) => ({
  ...{ ...table, version: undefined },
  jobs: Object.fromEntries(
    Object.entries(table.jobs).map(([name, its]) => [name, Array.from<unknown>(its)]),
  ),
  titles: listed(titles),
  words: { titles: listed(words().titles), companies: listed(words().companies) },
  ...{ levels: Array.from(levels()), titleNumbers: Array.from(titleNumbers()) },
});

describe('a table as it’s kept in the browser', () => {
  it('is read back as it was, with its titles’ main words and the ones it’s searched by', () => {
    const table = tableOf(HELD);
    const kept = keptTable(table);
    expect(plainOf(readKept(kept))).toEqual(plainOf(withTitles(table)));
    expect(readKept(kept).titles.words).toEqual(['harbour', 'pilot', 'night', 'cook']);
    expect(KeptTable.parse(kept)).toEqual(kept);
    const spoilt = keptTable({ ...table, jobs: { ...table.jobs, title: ['Diver', 'Cook', ''] } });
    const { titles: main, words, levels, titleNumbers: told } = spoilt;
    expect(keptAgain({ ...kept, titles: main, words, levels, titleNumbers: told })).toEqual(kept);
    const { titles, companies } = readKept(kept).words();
    expect(titles.words).toEqual([...['senior', 'harbour', 'pilot', 'fohrhafen', 'night', 'cook']]);
    expect(companies.words).toEqual(['northwind', 'freight']);
  });

  it('is read in the forms before this one, and kept again in this', () => {
    const kept = keptTable(tableOf(HELD));
    const { titleNumbers: _, ...fourth } = kept;
    const { levels: __, ...third } = fourth;
    const { words: ___, ...first } = third;
    for (const older of [fourth, third, first]) {
      expect(KeptTable.parse(older)).toEqual(older);
      expect(plainOf(readKept(older))).toEqual(plainOf(readKept(kept)));
      expect(keptAgain(older)).toEqual(kept);
    }
  });

  it('keeps what its titles say of levels, and doesn’t read that from them again', () => {
    const kept = keptTable(tableOf(HELD));
    expect(kept.levels).toEqual(
      saidByTitles(HELD.flatMap(({ jobs }) => jobs).map((one) => one.title)),
    );
    expect([...readKept({ ...kept, levels: Uint8Array.of(1, 2, 3) }).levels()]).toEqual([1, 2, 3]);
  });

  it('keeps its titles’ numbers, and doesn’t read those from them again', () => {
    const kept = keptTable(tableOf(HELD));
    expect(kept.titleNumbers).toEqual(
      titleNumbers(HELD.flatMap(({ jobs }) => jobs).map((one) => one.title)),
    );
    const told = Uint32Array.of(1, 2, 3);
    expect(readKept({ ...kept, titleNumbers: told }).titleNumbers()).toEqual(told);
  });

  it('has each column in the fewest bytes that its highest number takes', () => {
    for (const [most, bytes] of [
      ...[[0, 1] as const, [2 ** 8 - 1, 1] as const, [2 ** 8, 2] as const],
      ...[[2 ** 16 - 1, 2] as const, [2 ** 16, 4] as const, [2 ** 32 - 1, 4] as const],
    ]) {
      const table = tableOf(HELD);
      table.jobs.posted = [1, most, 0];
      const { posted } = keptTable(table).numbers;
      expect([posted.BYTES_PER_ELEMENT, ...posted]).toEqual([bytes, 1, most, 0]);
    }
  });

  it('keeps texts apart, whatever is in them', () => {
    const table = tableOf(heldOf(jobOf('Night\u0000 Purser'), jobOf(''), jobOf('Løper 🚢')));
    expect(readKept(keptTable(table)).table.jobs.title).toEqual(['Night Purser', '', 'Løper 🚢']);
  });

  it('has nothing for an employer on a board this copy doesn’t know, and keeps it for one that does', () => {
    const newer = { ...NORTHWIND, board: 'newest', deck: 4 };
    const kept = keptTable({ ...tableOf(HELD), employers: [newer] });
    for (const one of [kept, keptAgain(kept)]) {
      const { table } = readKept(one);
      expect(table.employers).toStrictEqual([undefined]);
      expect(readTable(joined([{ table, gone: [] }]).table).jobAt(0)).toBeUndefined();
      expect(JSON.parse(new TextDecoder().decode(one.lists))).toMatchObject({ employers: [newer] });
      expect(readKept(one).words().companies.words).toEqual(['northwind', 'freight']);
    }
    // One on such a board needn't say its company as the others do.
    const { company: _, ...nameless } = newer;
    const without = keptTable({ ...tableOf(HELD), employers: [nameless] });
    expect(listed(readKept(without).words().companies)).toMatchObject({ words: [], counts: [0] });
  });

  it('is only made of a table’s file', () => {
    expect(() => keptTable({ ...tableOf(HELD), version: 1 })).toThrow();
    expect(() => keptTable(undefined)).toThrow();
  });

  it('can have no jobs', () => {
    const { table, titles } = readKept(keptTable(tableOf([])));
    expect(table.jobs.job).toEqual([]);
    expect(titles.words).toEqual([]);
    expect(titles.counts).toHaveLength(0);
  });

  it('isn’t read where it isn’t whole', () => {
    const kept = keptTable(tableOf(HELD));
    const [one, short] = [keptTable(tableOf(heldOf(jobOf('Diver')))), 'is short'];
    expect(() => readKept({ ...kept, title: one.title })).toThrow(short);
    expect(() => readKept({ ...kept, job: one.job })).toThrow(short);
    expect(() => keptAgain({ ...kept, job: one.job })).toThrow(short);
    expect(() => readKept({ ...kept, numbers: { ...kept.numbers, pay: one.numbers.pay } })).toThrow(
      short,
    );
    const titles = { ...kept.titles, counts: one.titles.counts };
    expect(() => readKept({ ...kept, titles })).toThrow(short);
    expect(() => readKept({ ...kept, levels: new Uint8Array(2) })).toThrow(short);
    expect(() => readKept({ ...kept, titleNumbers: new Uint32Array(2) })).toThrow(short);
    for (const words of [
      { ...kept.words, titles: one.words?.titles },
      { ...kept.words, companies: { ...one.words?.companies, counts: new Uint8Array(2) } },
    ]) {
      expect(() => readKept({ ...kept, words: words as KeptTable['words'] })).toThrow(short);
    }
  });

  it('gets the next number when the words found in a title change, its number or what it says of a level', () => {
    const everyWord = {
      'Senior Harbour Pilots': ['senior', 'harbour', 'pilots'],
      'Löper II (C++), Føroyar': ['loper', 'ii', 'c', 'foroyar'],
    };
    const found = {
      'Senior Harbour Pilots': ['harbour', 'pilot'],
      'Head of Tides and Moorings': ['tide', 'mooring', 'head'],
      'Head Cook': ['cook'],
      'Chief Executive': ['executive', 'chief'],
      'PA to the Rope Director': ['rope', 'assistant'],
      'Executive PA': ['executive', 'assistant'],
      'EA/PA to the CEO': ['ceo', 'assistant'],
      'PA, Ystad': ['assistant'],
      'IT Manager': ['it', 'manager'],
      'Manager, Rope Engineering': ['manager', 'rope', 'engineering'],
      'Purser II (Night)': ['purser'],
      'Cooks / Bakers, Ystad': ['cook', 'baker'],
      'Jr. Fleet-Planning Manager - Nordhamn': ['fleet', 'planning', 'manager'],
      'Engineering Intern, Tidal Charts': ['engineer', 'tidal', 'chart'],
      'Full-stack Developer 2 (Night)': ['fullstack', 'developer'],
      'C++ Diver': ['c++', 'diver'],
    };
    const now = Object.fromEntries(Object.keys(found).map((title) => [title, titleWords(title)]));
    // They're kept as they were found, so where `found` has to change `FORM` does too.
    expect({ FORM, found: now }).toEqual({ FORM: 6, found });
    expect([...titleNumbers(['Night Cook', 'Løper 🚢'])]).toEqual([3_608_643_383, 3_476_327_063]);
    // The numbers that what they say of a level is kept as.
    const levels = {
      ...{ 'Night Cook': 0, 'Purser Intern': 1, 'New Grad Pilot': 2, 'Junior Cook': 3 },
      ...{ 'Sr. Pilot': 4, 'Lead Diver': 5, 'Head of Tides': 6, 'Tide Engineer II': 7 },
      ...{ 'Fresher Tide Modeller': 2, 'Rigging Apprenticeship': 3 },
    };
    expect([...saidByTitles(Object.keys(levels))]).toEqual(Object.values(levels));
    for (const [title, words] of Object.entries(everyWord)) {
      expect(plainWords(title)).toEqual(words);
    }
  });
});
