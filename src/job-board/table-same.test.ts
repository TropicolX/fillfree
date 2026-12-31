import { describe, expect, it } from 'vitest';
import { sameTitle } from '../jobs/same-title';
import { oneJobIn, oneJobWith, titleNumbers } from './table-same';

const COMPANIES = ['kelpline', 'northwind freight', '', 'kelpline'];
type Row = readonly [employer: number, title: string];

/** Which of some jobs are one, by the places of each one's first. */
const firsts = (of: ArrayLike<number>) => {
  const all = Array.from(of);
  return all.map((one) => all.indexOf(one));
};
const tableOf = (rows: readonly Row[], companies: readonly string[] = COMPANIES) => ({
  employer: rows.map(([employer]) => employer),
  companies,
  titles: titleNumbers(rows.map(([, title]) => title)),
});

const ROWS: Row[] = [
  [0, 'Night Cook'],
  [1, 'Night Cook'],
  [3, 'NIGHT COOK '],
  [0, 'Head Cook'],
  [2, 'Night Cook'],
  [2, 'Night Cook'],
  [0, 'night cook'],
];

describe('the numbers of titles', () => {
  it('are the same for two that are but for their capitals, and no others', () => {
    const [cook, loud, ...others] = titleNumbers([
      ...['Night Cook', ' NIGHT COOK ', 'Night Cooks', 'Night  Cook', 'Cook, Night', '', 'Løper'],
    ]);
    expect(loud).toBe(cook);
    expect(new Set([cook, ...others]).size).toBe(others.length + 1);
  });

  it('are of as much of a title as a search keeps', () => {
    const long = 'Night Cook '.repeat(30);
    const [one, other] = titleNumbers([long, `${long} at Sea`]);
    expect(one).toBe(other);
  });
});

describe('the jobs of a table that are one', () => {
  it('are a company’s with the same title, whichever of its boards they’re on', () => {
    const { of, count } = oneJobIn(tableOf(ROWS));
    // Two with no company’s name are two.
    expect(firsts(of)).toEqual([0, 1, 0, 3, 4, 5, 0]);
    expect([count, Math.max(...of)]).toEqual([5, 4]);
    expect(oneJobIn(tableOf([]))).toEqual({ of: new Uint32Array(), count: 0 });
  });

  it('are told apart however many there are', () => {
    const rows = Array.from({ length: 20_000 }, (_, at): Row => [
      at % 503,
      `Pilot ${String((at * 31) % 17)}`,
    ]);
    const companies = ['', ...Array.from({ length: 502 }, (_, at) => `kelpline ${String(at)}`)];
    const { of, count } = oneJobIn(tableOf(rows, companies));
    const wanted = new Map<string, number>();
    const its = rows.map(([employer, title], at) => {
      const key = employer === 0 ? String(at) : `${String(employer)} ${sameTitle(title)}`;
      if (!wanted.has(key)) wanted.set(key, wanted.size);
      return wanted.get(key);
    });
    expect([...of]).toEqual(its);
    expect(count).toBe(wanted.size);
  });
});

describe('the jobs of a list that are one', () => {
  const table = tableOf(ROWS);
  const theirs = oneJobIn(table);
  const list = (...kept: [company: string, title: string][]) => {
    const mine = kept.map(([company, title]) => ({ company, title }));
    return oneJobWith(mine, { ...table, theirs });
  };

  it('are the table’s own where none is kept', () => {
    expect(list()).toEqual(theirs);
  });

  it('can be kept ones and the table’s, or kept ones alone', () => {
    const { of, count } = list(
      ['Kelpline AB', 'Night cook'],
      ['Northwind Freight', 'Diver'],
      ['', 'Night Cook'],
      ['northwind freight', 'DIVER'],
      ['Tidewater', 'Night Cook'],
      ['', 'Night Cook'],
      ['Tidewater', 'Night Cook'],
    );
    const [cook, diver, nobody, , tidewater, nobodys] = [0, 1, 2, 3, 4, 5];
    const its = [cook, diver, nobody, diver, tidewater, nobodys, tidewater];
    expect(firsts(of)).toEqual([...its, cook, 8, cook, 10, 11, 12, cook]);
    expect(count).toBe(theirs.count + 4);
    expect(new Set(of).size).toBe(count);
  });
});
