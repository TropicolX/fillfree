import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { zipOf } from '../../src/documents/zip-writer';
import { namesIn, readTowns, refreshTowns, regionsIn, townsIn } from './gazetteer';

const NOW = Date.parse('2027-03-01T09:00:00Z');
const A_DAY = 24 * 60 * 60 * 1000;

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

/** A town as GeoNames has it, with only the columns that are read. */
function town(
  name: string,
  country: string,
  people: number,
  { others = '', ascii = name, region = '' } = {},
): string {
  const columns = Array.from({ length: 19 }, () => '');
  [columns[1], columns[2], columns[3], columns[8], columns[10], columns[14]] = [
    name,
    ascii,
    others,
    country,
    region,
    String(people),
  ];
  return columns.join('\t');
}
const namesOf = (towns: readonly string[], regions: readonly string[] = []) =>
  namesIn(townsIn(towns.join('\n')), regionsIn(regions.join('\n')));
const named =
  (towns: readonly string[], regions: readonly string[] = []) =>
  (name: string) =>
    Object.entries(namesOf(towns, regions).names).find(([, names]) => name in names)?.[0];
const countryIn = (...towns: string[]) => named(towns);

describe('the names of the world’s towns', () => {
  it('are each in the letters a town is looked up by, and in ASCII', () => {
    const countryOf = countryIn(
      town('Föhrhafen', 'DE', 9000, { ascii: 'Foehrhafen' }),
      town('Ås', 'NO', 9000),
      '',
    );
    expect(['fohrhafen', 'foehrhafen'].map(countryOf)).toEqual(['DE', 'DE']);
    expect(countryOf('as')).toBeUndefined();
  });

  it('mean the country whose towns of it are far bigger than the others’, or none', () => {
    const towns = [
      town('Kelpwick', 'DE', 60_000),
      town('Kelpwick', 'DE', 20_000),
      town('Kelpwick', 'US', 5000),
      town('Kelpwick', 'CA', 3000),
      town('Saltmarsh', 'GB', 60_000),
      town('Saltmarsh', 'US', 5000),
      town('Saltmarsh', 'CA', 3000),
      // No one has counted who lives there: it's a small one, and not no one.
      town('Pellworth', 'GB', 0),
      town('Pellworth', 'US', 0),
      // Kosovo's code isn't one the board has.
      town('Nordholm', 'XX', 60_000),
    ];
    const countryOf = named(towns);
    expect(countryOf('kelpwick')).toBe('DE');
    expect(countryOf('saltmarsh')).toBeUndefined();
    expect(countryOf('pellworth')).toBeUndefined();
    expect(countryOf('nordholm')).toBeUndefined();
    expect(namesOf(towns).shared).toEqual(['saltmarsh', 'pellworth']);
  });

  it('are a bigger town’s other names too, for less than another town’s own', () => {
    const others = 'KWIK,Kelpwick,Kelpwick Lake,Кельпвик,kelpwick harbour';
    const countryOf = countryIn(
      town('Kelpwick am See', 'DE', 80_000, { others }),
      town('Little Nordholm', 'SE', 14_000, { others: 'Nordholm' }),
      town('Tidewater', 'SE', 60_000),
      town('Tidvann', 'NO', 90_000, { others: 'Tidewater,Tidvatten' }),
      town('Brightwater', 'GB', 60_000, { others: 'Lichtwasser' }),
      town('Lichtwasser', 'AT', 900),
    );
    expect(countryOf('kelpwick am see')).toBe('DE');
    expect(['kelpwick', 'kelpwick lake'].map(countryOf)).toEqual(['DE', 'DE']);
    expect(['kwik', 'кельпвик', 'kelpwick harbour'].map(countryOf)).toEqual(
      Array(3).fill(undefined),
    );
    expect(countryOf('nordholm')).toBeUndefined();
    expect(countryOf('tidewater')).toBe('SE');
    expect(countryOf('tidvatten')).toBe('NO');
    // Too close to say.
    expect(countryOf('lichtwasser')).toBeUndefined();
  });

  it('leave out the ones that say something else of a place', () => {
    const others = ['None', 'Federal', 'Level', 'Home', 'Middle East', 'Normandie'];
    const parts = ['West', 'Eastern Region', 'Nord'];
    const countryOf = countryIn(
      ...[...others, ...parts].map((name) => town(name, 'US', 7000)),
      town('West Kelpwick', 'US', 7000),
    );
    const names = [...others, ...parts].map((name) => name.toLowerCase());
    expect(names.map(countryOf)).toEqual(names.map(() => undefined));
    expect(countryOf('west kelpwick')).toBe('US');
  });

  it('are a region’s too, as if it were a town as big as all of its own', () => {
    const countryOf = named(
      [
        town('Kelpwick', 'BR', 300_000, { region: '18' }),
        town('Saltmarsh', 'BR', 200_000, { region: '18' }),
        town('Pellworth', 'BR', 90_000, { region: '26' }),
        town('Fjärdland', 'AR', 45_000, { region: '08' }),
        town('Tidewater', 'AR', 45_000, { region: '18' }),
      ],
      // The state is over ten times the town of its name, and the other isn't.
      ['BR.18\tFjärdland\tFjardland\t1', 'BR.26\tTidewater\tTidewater\t2', 'BR.31\tVig\tVig\t3'],
    );
    expect(countryOf('fjardland')).toBe('BR');
    expect(countryOf('tidewater')).toBeUndefined();
    // None of its towns are in the file.
    expect(countryOf('vig')).toBeUndefined();
  });

  it('are a country’s in other languages too, as if it were a town as big as all of its own', () => {
    const countryOf = countryIn(
      town('Kelpwick', 'PL', 900_000),
      town('Saltmarsh', 'PL', 300_000),
      town('Polen', 'ID', 0),
      town('Polonia', 'US', 6000),
      // A sixth of the country by its name there, which is too close to say.
      town('Pologne', 'CA', 10_000),
      town('Pellworth', 'SV', 900_000),
      town('Salvador', 'BR', 2_000_000),
    );
    expect(['polen', 'polonia'].map(countryOf)).toEqual(['PL', 'PL']);
    expect(countryOf('pologne')).toBeUndefined();
    expect(countryOf('salvador')).toBe('BR');
    // None of its towns are in the file.
    expect(countryOf('norwegen')).toBeUndefined();
  });
});

describe('a folder’s towns', () => {
  const ystad = town('Ystad', 'SE', 19_000, { region: '27' });
  const packed = (...towns: string[]) =>
    zipOf([{ name: 'cities500.txt', bytes: new TextEncoder().encode(towns.join('\n')) }]);

  /** GeoNames with these towns, or down, and what it was asked for. */
  function geoNames(zip?: Uint8Array) {
    const asked: string[] = [];
    const send: typeof fetch = (input) => {
      const { url } = new Request(input);
      asked.push(url);
      if (zip === undefined) return Promise.resolve(new Response('', { status: 503 }));
      return Promise.resolve(
        new Response(url.endsWith('.zip') ? new Uint8Array(zip) : 'SE.27\tFjordland\tFjordland\t1'),
      );
    };
    return { send, asked };
  }
  async function refresh(send: typeof fetch, now = NOW) {
    const said: string[] = [];
    await refreshTowns(folder, (line) => said.push(line), { send, now, fewest: 2 });
    return said;
  }

  it('are read once a week at most, and give a town’s country however it’s written', async () => {
    const { send, asked } = geoNames(await packed(ystad, town('Föhrhafen', 'DE', 9000)));
    expect(await refresh(send)).toEqual(['2 towns']);
    expect(asked).toEqual([
      'https://download.geonames.org/export/dump/cities500.zip',
      'https://download.geonames.org/export/dump/admin1CodesASCII.txt',
    ]);
    expect(
      ['FÖHRHAFEN', 'Fohrhafen', 'Ystad', 'Fjordland', 'Hafen'].map(readTowns(folder).named),
    ).toEqual([
      { country: 'DE', size: 9000 },
      { country: 'DE', size: 9000 },
      { country: 'SE', size: 19_000 },
      { country: 'SE', size: 19_000 },
      undefined,
    ]);

    expect(await refresh(send, NOW + 6 * A_DAY)).toEqual([]);
    expect(asked).toHaveLength(2);
    expect(await refresh(send, NOW + 7 * A_DAY)).toHaveLength(1);
    expect(await refresh(send, NOW + 8 * A_DAY)).toEqual([]);
  });

  it('are read anew where they were kept without the names that several countries have', async () => {
    const { send } = geoNames(
      await packed(ystad, town('Kelpwick', 'DE', 9000), town('Kelpwick', 'US', 9000)),
    );
    const at = join(folder, 'gazetteer.json');
    writeFileSync(at, JSON.stringify({ readAt: NOW, names: { SE: { ystad: 19_000 } } }));
    const before = readTowns(folder);
    expect(['Ystad', 'Kelpwick'].map(before.isTown)).toEqual([true, false]);

    expect(await refresh(send)).toEqual(['3 towns']);
    const { named, isTown } = readTowns(folder);
    expect(['YSTAD', 'Kelpwick', 'kelpwick', 'Hafen'].map(isTown)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(named('Kelpwick')).toBeUndefined();
    expect(await refresh(send)).toEqual([]);
  });

  it('are kept as they were where they can’t be read, or there are almost none', async () => {
    await refresh(geoNames(await packed(ystad, town('Vig', 'DK', 900))).send);
    const later = NOW + 8 * A_DAY;
    expect(await refresh(geoNames().send, later)).toEqual(['The towns weren’t read: HTTP 503']);
    const few = geoNames(await packed(town('Föhrhafen', 'DE', 9000))).send;
    expect(await refresh(few, later)).toEqual(['The towns weren’t read: only 1 in it']);
    const { named: of } = readTowns(folder);
    expect([of('Ystad')?.country, of('Föhrhafen')]).toEqual(['SE', undefined]);
  });

  it('are none in a folder that has none, and an error where they can’t be read back', () => {
    const { named, isTown } = readTowns(folder);
    expect([named('Oslo'), isTown('Oslo')]).toEqual([undefined, false]);
    writeFileSync(join(folder, 'gazetteer.json'), '{"names":[]}');
    expect(() => readTowns(folder)).toThrow();
  });
});
