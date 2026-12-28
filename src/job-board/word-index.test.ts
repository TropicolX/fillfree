import { describe, expect, it } from 'vitest';
import type { Term } from '../jobs/fit/asks';
import { wordShares } from '../jobs/fit/shares';
import type { BoardJob, EmployerJobs } from './job';
import { openTable, tableOf } from './table';
import { addEarned, packOf, sharesOfOne, wordPacksOf } from './word-index';

const NORTHWIND = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
const PLAIN: BoardJob = {
  ...{ job: '1', title: 'Purser', places: [], countries: [], regions: [], remote: false },
};
const term = (key: string, weight: number, asked = true): Term => ({
  ...{ key, shown: key, weight, asked },
});
const asking = (...terms: Term[]): BoardJob => ({
  ...PLAIN,
  asks: { title: ['purser'], terms, languages: [] },
});
const held = (...jobs: BoardJob[]): EmployerJobs[] => [{ employer: NORTHWIND, jobs }];

/** What each job has earned by some words, from all the packs or from those the words are in. */
function earnedBy(words: readonly string[], packs: readonly Uint8Array[], jobs: number) {
  const earned = new Uint32Array(jobs);
  const isRead = packs.map((pack) => addEarned(pack, new Set(words), earned));
  expect(isRead).toEqual(packs.map(() => true));
  return [...earned];
}

describe('the job board’s index of words', () => {
  it('says what a word earns of each job that asks for it', () => {
    const jobs = [
      asking(term('route planning', 3), term('sonar', 1)),
      PLAIN,
      asking(term('sonar', 2), term('tide', 1, false)),
      asking(term('tide', 1, false)),
    ];
    const packs = wordPacksOf(held(...jobs), 4);
    expect(packs).toHaveLength(4);
    expect(earnedBy(['sonar'], packs, 4)).toEqual([24, 0, 48, 0]);
    expect(earnedBy(['route', 'sonar', 'tide'], packs, 4)).toEqual([60, 0, 48, 24]);
    expect(earnedBy(['harbour'], packs, 4)).toEqual([0, 0, 0, 0]);
    expect(earnedBy([], packs, 4)).toEqual([0, 0, 0, 0]);
  });

  it('counts the jobs as their table does, over every employer', () => {
    const [one, two] = [asking(term('sonar', 1)), asking(term('tide', 1))];
    const both: EmployerJobs[] = [
      { employer: NORTHWIND, jobs: [PLAIN, one] },
      { employer: { ...NORTHWIND, name: 'empty' }, jobs: [] },
      { employer: { ...NORTHWIND, name: 'harbour' }, jobs: [two, one, one] },
    ];
    const table = openTable(tableOf(both));
    const all = earnedBy(['sonar', 'tide'], wordPacksOf(both, 3), table.length);
    expect(all).toEqual([0, 24, 24, 24, 24]);
    expect(all).toEqual(all.map((_, at) => table.asksAt(at)?.total ?? 0));
  });

  it('gives any words what the postings would', () => {
    // Made-up words with accents, marks and letters of their own, and lists of every length.
    const known = ['quay', 'sjöfart', 'c++', 'ci/cd', '航海', 'tide.js', '🚢', 'x'.repeat(200)];
    const words = [...known, ...Array.from({ length: 60 }, (_, at) => `word${String(at)}`)];
    const jobs = Array.from({ length: 700 }, (_, at) => {
      const terms = words
        .filter((_word, place) => (at * 7 + place * 13) % (place + 2) === 0)
        .map((word, place) => term(place % 3 === 0 ? `${word} crew` : word, 1 + (at % 90)));
      return at % 50 === 9 ? PLAIN : asking(...terms);
    });
    const packs = wordPacksOf(held(...jobs), 16);
    for (const some of [words, [...words, 'crew'], ['crew'], ...words.map((word) => [word])]) {
      const wanted = jobs.map(({ asks }) => {
        const shares = wordShares(asks ?? { terms: [] });
        return some.reduce((sum, word) => sum + (shares.get(word) ?? 0), 0);
      });
      const theirs = [...new Set(some.map((word) => packOf(word, 16)))];
      const read = theirs.flatMap((place) => packs[place] ?? []);
      expect(earnedBy(some, read, jobs.length)).toEqual(wanted);
    }
    for (const at of [0, 9, 348, 699]) {
      const shares = [...wordShares(jobs[at]?.asks ?? { terms: [] })];
      const some = new Set(['crew', ...known]);
      const theirs = shares.filter(([word]) => some.has(word));
      expect(sharesOfOne(packs, some, at)).toEqual(new Map(theirs));
      expect(theirs.length > 0).toBe(at !== 9);
    }
  });

  it('puts a word in a pack by its hash', () => {
    // The standard's own examples of FNV-1a in 32 bits: "", "a" and "foobar".
    const all = 2 ** 32;
    expect(['', 'a', 'foobar'].map((word) => packOf(word, all))).toEqual([
      0x811c9dc5, 0xe40c292c, 0xbf9cf968,
    ]);
    expect(packOf('foobar', 1000)).toBe(0xbf9cf968 % 1000);
  });

  it('is the same bytes for the same jobs, whatever order a posting’s terms are in', () => {
    const jobs = (...terms: Term[]) => [
      asking(term('tea', 8), term('ax', 1)),
      ...Array.from({ length: 126 }, () => PLAIN),
      asking(...terms),
      asking(term('ax', 0.5)),
      PLAIN,
    ];
    const pack = [
      ...[2, 2],
      // "ax" in 9 bytes: 12 in one job, 128 on from the first, and 24 in two, 127 apart.
      ...[2, 97, 120, 8, 12, 1, 128, 1, 24, 2, 0, 127],
      // "tea" in 8: 24 in one, and 192 in another.
      ...[3, 116, 101, 97, 7, 24, 1, 127, 192, 1, 1, 0],
    ];
    const [one, two] = [term('tea', 1), term('ax', 1)];
    expect(wordPacksOf(held(...jobs(one, two)), 1)).toEqual([Uint8Array.from(pack)]);
    expect(wordPacksOf(held(...jobs(two, one)), 1)).toEqual([Uint8Array.from(pack)]);
    expect(earnedBy(['ax'], [Uint8Array.from(pack)], 130).slice(126)).toEqual([0, 24, 12, 0]);
  });

  it('adds nothing from a pack that’s cut short, or of another layout', () => {
    const terms = [term('chart', 2), term('sonar', 900), term('tide', 1)];
    const [pack = new Uint8Array()] = wordPacksOf(held(asking(...terms)), 1);
    const read = (bytes: Uint8Array) => {
      const earned = new Uint32Array(1);
      return [addEarned(bytes, new Set(['chart', 'sonar']), earned), ...earned];
    };
    expect(read(pack)).toEqual([true, 21_648]);
    // Between two of its words too, where what's left reads well.
    for (let length = 0; length < pack.length; length += 1) {
      expect(read(pack.subarray(0, length)), String(length)).toEqual([false, 0]);
    }
    // With a word more than it says, or with bytes that aren't one.
    expect(read(Uint8Array.of(...pack, 1, 97, 0))).toEqual([false, 0]);
    expect(read(Uint8Array.of(...pack, 0))).toEqual([false, 0]);
    expect(read(Uint8Array.of(1, ...pack.subarray(1)))).toEqual([false, 0]);
    // Nor is anything said of one job where any of the packs is like that.
    const words = new Set(['chart', 'sonar']);
    expect(sharesOfOne([pack], words, 0)?.size).toBe(2);
    expect(sharesOfOne([pack, pack.subarray(1)], words, 0)).toBeUndefined();
    // A table with no jobs has packs with no words.
    expect(wordPacksOf([], 1)).toEqual([Uint8Array.of(2, 0)]);
    expect(read(Uint8Array.of(2, 0))).toEqual([true, 0]);
  });
});
