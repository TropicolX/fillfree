import { describe, expect, it } from 'vitest';
import { placesIn } from '../jobs/asked/places';
import { townsOf, townsOfEach } from '../jobs/asked/towns';
import type { BoardJob, EmployerJobs } from './job';
import { listedFrom } from './listed';
import { openTable, tableOf } from './table';
import { townsInTable } from './table-towns';
import { sayingIn, wordsIn } from './table-words';

/* The towns of a table's jobs, which are those of the same jobs one by one. */

const at = (title: string, places: string[], countries: string[] = []): Omit<BoardJob, 'job'> => ({
  ...{ title, places, countries, regions: [], remote: false },
});
const by = (company: string, ...jobs: Omit<BoardJob, 'job'>[]): EmployerJobs => ({
  employer: { board: 'ashby', name: company, company },
  jobs: jobs.map((job, which) => ({ ...job, job: String(which) })),
});
const HELD = [
  by(
    'Northwind Freight',
    at('Purser', ['Kiel, Germany'], ['DE']),
    at('Purser', ['Kiel'], ['DE']),
    at('Night Purser', ['Kiel']),
    at('Night Purser', ['Kiel'], ['DK']),
    // In two countries, so which of them has its towns isn't said.
    at('Diver', ['Kiel', 'Ystad'], ['DE', 'SE']),
    at('Diver', ['Fjordvik, WA'], ['US']),
    at('Harbour Pilot', []),
  ),
  by(
    'Harbour Ferries',
    at('Harbour Pilot to Kiel', ['Harbour']),
    at('Bathroom Fitter', ['Bath'], ['GB']),
    at('Purser', ['Harbour'], ['CA']),
  ),
];

const table = openTable(tableOf(HELD));
const saying = sayingIn(table, wordsIn(table));
const NAMES = [
  ...['Kiel', 'Germany', 'Ystad', 'Fjordvik', 'WA', 'Harbour', 'Bath', 'Purser', 'Bergen'],
  ...['Kiel Germany', ''],
];

describe('the towns of a table’s jobs', () => {
  it('are those of the same jobs one by one', () => {
    const its = townsOf([townsInTable(table, saying)]);
    const listed = Array.from({ length: table.length }, (_, at) => table.jobAt(at))
      .filter((job) => job !== undefined)
      .map(listedFrom);
    const each = townsOf([townsOfEach(listed)]);
    for (const name of NAMES) {
      for (const trust of [0.5, 1, 1.4, 3, 9]) {
        expect(its.isTown(name, trust), `${name} ${String(trust)}`).toBe(each.isTown(name, trust));
      }
      expect(its.countriesOf(name), name).toEqual(each.countriesOf(name));
      expect(its.isInState(name, 'WA'), name).toBe(each.isInState(name, 'WA'));
    }
  });

  it('have every country said of a place’s jobs, but not of a job in several', () => {
    const { countriesOf } = townsOf([townsInTable(table, saying)]);
    expect([...countriesOf('Kiel')]).toEqual(['DE', 'DK']);
    expect([...countriesOf('Ystad')]).toEqual([]);
    expect([...countriesOf('Harbour')]).toEqual(['CA']);
  });

  it('are told from titles and companies that have the word whole, each job once', () => {
    const { isTown } = townsOf([townsInTable(table, saying)]);
    // Two jobs there, and four with it in their title or their company, of which one has both.
    expect(isTown('Harbour', 2)).toBe(false);
    expect(isTown('Harbour', 2.1)).toBe(true);
    // No title has “bath” but as the start of another word.
    expect(isTown('Bath')).toBe(true);
  });

  /** The towns, and the words each look at the table's jobs was for. */
  const looks = () => {
    const asked: string[] = [];
    const towns = townsInTable(table, (words, isWhole) => {
      asked.push(words.join(' '));
      return saying(words, isWhole);
    });
    return { towns, asked };
  };

  it('take one look for each name asked about, however often it’s asked', () => {
    const { towns, asked } = looks();
    for (const word of ['Harbour', 'Kiel', 'Harbour', 'Purser']) {
      townsOf([towns]).isTown(word);
      townsOf([towns]).isTown(word, 9);
      townsOf([towns]).isTownBegun(`${word} b`);
    }
    expect(asked).toEqual(['harbour', 'kiel']);
  });

  it('take one look for all of a sentence’s words, of those that name a town', () => {
    const { towns, asked } = looks();
    const { isTown, readAhead } = townsOf([towns]);
    readAhead(['night', 'harbour', 'kiel', 'or', 'bath', 'kiel']);
    expect(asked).toEqual(['harbour kiel bath']);
    // As many as each has by itself: a job with two of them counts for both.
    for (const name of ['Kiel', 'Bath', 'Harbour']) {
      for (const trust of [0.5, 1, 2, 2.1]) {
        const alone = townsOf([townsInTable(table, saying)]).isTown(name, trust);
        expect(isTown(name, trust), `${name} ${String(trust)}`).toBe(alone);
      }
    }
    readAhead(['harbour', 'bergen']);
    readAhead(['ystad', 'harbour']);
    expect(asked).toEqual(['harbour kiel bath', 'ystad']);
  });

  it('take one look for the places in a sentence', () => {
    const { towns, asked } = looks();
    const { where, words } = placesIn('night harbour pilot in Kiel or Bath', townsOf([towns]));
    expect([where, ...words]).toEqual(['Kiel or Bath', 'night', 'harbour', 'pilot']);
    expect(asked).toEqual(['harbour kiel bath']);
  });

  it('look for no more words at once than there are bits for', () => {
    const names = Array.from(
      { length: 20 },
      (_, which) => `tide${String.fromCharCode(97 + which)}`,
    );
    const many = openTable(
      tableOf([by('Northwind Freight', ...names.map((name) => at(`${name} harbourside`, [name])))]),
    );
    const { isTown, readAhead } = townsOf([townsInTable(many, sayingIn(many, wordsIn(many)))]);
    readAhead(names);
    expect(names.map((name) => [isTown(name), isTown(name, 1.1)])).toEqual(
      names.map(() => [false, true]),
    );
  });
});
