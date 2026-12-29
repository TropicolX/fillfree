import { describe, expect, it } from 'vitest';
import { ALL_COUNTRIES, countriesNamed, isSomewhere, placesAsked } from './place-asked';

/* What's typed in "Where" on the Jobs page, read as the places it names: their countries, and the
   words left. */

/** Each place's countries, by their codes, and its words, and "remote" where it's to be that. */
const readAll = (where: string) =>
  placesAsked(where).map(({ countries, words, remote }) => [
    countries.map(({ code }) => code),
    words,
    ...(remote ? ['remote'] : []),
  ]);
/** The only place it names. */
const read = (where: string) => {
  const [place, ...others] = readAll(where);
  expect(others).toEqual([]);
  return place;
};

describe('what “Where” asks for', () => {
  it('reads a country by any name it goes by, in any case, and the words round it', () => {
    expect(read('Germany')).toEqual([['DE'], []]);
    expect(read('the netherlands')).toEqual([['NL'], []]);
    expect(read('leeds, UK')).toEqual([['GB'], ['leeds']]);
    expect(read('Remote (USA)')).toEqual([['US'], [], 'remote']);
    expect(read('remote us')).toEqual([['US'], [], 'remote']);
    expect(read('Côte d’Ivoire')).toEqual([['CI'], []]);
    expect(read('Malmö')).toEqual([[], ['malmo']]);
    expect(readAll('  ')).toEqual([]);
  });

  it('takes the longer name over one inside it, and none after “new” that isn’t its own', () => {
    expect(read('South Sudan')).toEqual([['SS'], []]);
    expect(read('New Zealand')).toEqual([['NZ'], []]);
    expect(read('New Mexico')).toEqual([[], ['new', 'mexico']]);
    expect(read('New South Wales')).toEqual([[], ['new', 'south', 'wales']]);
    expect(read('United States of America')).toEqual([['US'], []]);
    expect(read('Trinidad & Tobago')).toEqual([['TT'], []]);
  });

  it('reads several countries, any of which will do', () => {
    expect(read('Sweden, Norway/Denmark')).toEqual([['SE', 'NO', 'DK'], []]);
    expect(readAll('Sweden or Germany and Norway')).toEqual([
      [['SE'], []],
      [['DE'], []],
      [['NO'], []],
    ]);
    const named = (where: string) => countriesNamed(placesAsked(where)).join(' ');
    expect(named('Oslo or Germany, Benelux')).toBe('DE BE NL LU');
    expect(named('Germany or Asia')).toMatch(/^DE .*\bJP\b/);
  });

  it('reads the places either side of an “or” or an “and” each by its own words', () => {
    expect(readAll('Fjordvik or Kelpwick')).toEqual([
      [[], ['fjordvik']],
      [[], ['kelpwick']],
    ]);
    expect(readAll('Leeds, UK, or Fjordvik & Norway')).toEqual([
      [['GB'], ['leeds']],
      [[], ['fjordvik']],
      [['NO'], []],
    ]);
    // Not the one in a country's name.
    const both = [
      [['BA'], []],
      [[], ['kiel']],
    ];
    expect(readAll('Bosnia & Herzegovina & Kiel')).toEqual(both);
    expect(readAll('Bosnia and Herzegovina and Kiel')).toEqual(both);
    expect(readAll('BOSNIA AND HERZEGOVINA and Kiel')).toEqual(both);
    // Nor the end of a word.
    expect(read('Harboursand, Norway')).toEqual([['NO'], ['harboursand']]);
    expect(read('Pellmor, Norway')).toEqual([['NO'], ['pellmor']]);
    // One with no place before it joins nothing.
    expect(read('or Norway')).toEqual([['NO'], []]);
    expect(read('Norway or –')).toEqual([['NO'], []]);
    expect(readAll('Kiel and/or Norway')).toEqual([
      [[], ['kiel']],
      [['NO'], []],
    ]);
  });

  it('reads a state in capitals as one, and “in” before a place as no word of it', () => {
    const word = (each: string) => [[], [each]];
    expect(readAll('OR or WA')).toEqual([word('or'), word('wa')]);
    expect(readAll('WA or OR')).toEqual([word('wa'), word('or')]);
    expect(readAll('WA or OR or CA')).toEqual([word('wa'), word('or'), word('ca')]);
    expect(readAll('WA & OR and CA')).toEqual([word('wa'), word('or'), word('ca')]);
    expect(readAll('WA and OR & CA')).toEqual([word('wa'), word('or'), word('ca')]);
    expect(readAll('OR & WA')).toEqual([word('or'), word('wa')]);
    expect(readAll('KIEL AND/OR BEND')).toEqual([word('kiel'), word('bend')]);
    expect(readAll('IN or OH')).toEqual([word('in'), word('oh')]);
    expect(readAll('OH or IN')).toEqual([word('oh'), word('in')]);
    expect(readAll('Gary, IN or Bend')).toEqual([[[], ['gary', 'in']], word('bend')]);
    expect(readAll('gary in or bend')).toEqual([[[], ['gary', 'in']], word('bend')]);
    expect(read('Gary, IN 46402')).toEqual([[], ['gary', 'in', '46402']]);
    expect(read('Gary IN 46402')).toEqual([[], ['gary', 'in', '46402']]);
    expect(read('Gary, IN USA')).toEqual([['US'], ['gary', 'in']]);
    expect(read('Bend, OR USA')).toEqual([['US'], ['bend', 'or']]);
    expect(read('Bend OR 97701')).toEqual([[], ['bend', 'or', '97701']]);
    expect(readAll('Bend OR or Gary IN')).toEqual([
      [[], ['bend', 'or']],
      [[], ['gary', 'in']],
    ]);
    expect(read('Bend (OR), USA')).toEqual([['US'], ['bend', 'or']]);
    expect(read('Bend OR; USA')).toEqual([['US'], ['bend', 'or']]);
    expect(read('Gary (IN), USA')).toEqual([['US'], ['gary', 'in']]);
    expect(read('Gary IN/USA')).toEqual([['US'], ['gary', 'in']]);
    expect(readAll('Bend (OR) or Kiel')).toEqual([[[], ['bend', 'or']], word('kiel')]);
    expect(readAll('(KIEL) OR (BEND)')).toEqual([word('kiel'), word('bend')]);
    // Not a number that's no ZIP code, nor capitals that are only that.
    expect(readAll('KIEL OR 2 BEND')).toEqual([word('kiel'), [[], ['2', 'bend']]]);
    expect(read('REMOTE IN KIEL')).toEqual([[], ['kiel'], 'remote']);
    expect(readAll('Kiel or in Norway')).toEqual([word('kiel'), [['NO'], []]]);
    expect(readAll('In Kiel or remote in Bend')).toEqual([
      [[], ['kiel'], 'remote'],
      [[], ['bend'], 'remote'],
    ]);
  });

  it('reads an “or” with nothing after it, or Oregon’s, as a word of the place', () => {
    expect(read('Germany or')).toEqual([['DE'], ['or']]);
    expect(read('or')).toEqual([[], ['or']]);
    expect(read('Bend, OR')).toEqual([[], ['bend', 'or']]);
    expect(read('Bend, OR 97701')).toEqual([[], ['bend', 'or', '97701']]);
    expect(read('Bend OR, USA')).toEqual([['US'], ['bend', 'or']]);
    expect(readAll('Bend, OR or Kiel')).toEqual([
      [[], ['bend', 'or']],
      [[], ['kiel']],
    ]);
    expect(readAll('Bend, OR or Salem, OR 97301')).toEqual([
      [[], ['bend', 'or']],
      [[], ['salem', 'or', '97301']],
    ]);
    expect(read('ECUADOR, NORWAY')).toEqual([['EC', 'NO'], []]);
    expect(readAll('ECUADOR or NORWAY')).toEqual([
      [['EC'], []],
      [['NO'], []],
    ]);
    expect(readAll('KIEL OR BEND')).toEqual([
      [[], ['kiel']],
      [[], ['bend']],
    ]);
    // The start of a word isn't one, nor is one inside another.
    expect(read('Bend, ORE')).toEqual([[], ['bend', 'ore']]);
  });

  it('takes “remote” as being of every place, unless an “or” sets it apart', () => {
    const both = [
      [[], ['kiel'], 'remote'],
      [['NO'], [], 'remote'],
    ];
    expect(readAll('remote, Kiel or Norway')).toEqual(both);
    expect(readAll('Kiel or Norway, remote')).toEqual(both);
    expect(readAll('remote and Norway')).toEqual([[['NO'], [], 'remote']]);
    expect(readAll('Asia and Remote')).toEqual([[[], [], 'remote']]);
    expect(placesAsked('Asia and Remote')[0]?.parts).toHaveLength(1);
    const either = [
      [[], [], 'remote'],
      [['NO'], []],
    ];
    expect(readAll('remote or Norway')).toEqual(either);
    expect(readAll('(Remote) OR Norway')).toEqual(either);
    expect(readAll('remote and/or Norway')).toEqual(either);
    expect(readAll('Norway or remote')).toEqual([...either].reverse());
    expect(readAll('Norway and/or remote')).toEqual([...either].reverse());
    // Only the "or" beside it does.
    expect(readAll('remote and Kiel or Norway')).toEqual(both);
    expect(readAll('Kiel, or remote, or Norway')).toEqual([
      [[], ['kiel']],
      [[], [], 'remote'],
      [['NO'], []],
    ]);
    expect(readAll('Remote')).toEqual([[[], [], 'remote']]);
    expect(readAll('remote, ')).toEqual([[[], [], 'remote']]);
    expect(readAll('(remote)')).toEqual([[[], [], 'remote']]);
  });

  it('reads a part of a country as that, and names no other country in it', () => {
    const countries = (where: string) => placesAsked(where).flatMap((place) => place.countries);
    expect(placesAsked('leeds, England')).toEqual([
      {
        countries: [{ code: 'GB', words: ['england'], part: true }],
        parts: [],
        words: ['leeds'],
        remote: false,
      },
    ]);
    expect(countries('Northern Ireland')).toEqual([
      { code: 'GB', words: ['northern', 'ireland'], part: true },
    ]);
    expect(countries('Britain')).toEqual([{ code: 'GB', words: ['britain'], part: false }]);
  });

  it('reads a part of the world as its countries, “in” and “the” before it as no place’s', () => {
    const part = (where: string) =>
      placesAsked(where).flatMap(({ countries, parts, words }) => {
        expect([countries, words]).toEqual([[], []]);
        return parts.map((each) => [...each.countries].join(' '));
      });
    expect(part('Asia')).toEqual([
      'BD BN BT CN HK ID IN JP KH KR LA LK MM MN MO MV MY NP PH PK SG TH TL TW VN',
    ]);
    expect(part('the european union')).toEqual(part('EU'));
    expect(part('Asia Pacific')).toEqual(part('apac'));
    expect(part('middle east or asia')).toEqual([...part('Middle East'), ...part('Asia')]);
    expect(part('anywhere')).toEqual(['']);
    expect(part('worldwide')).toEqual(['']);

    expect(read('the Nordics')).toEqual([['SE', 'NO', 'DK', 'FI'], []]);
    expect(read('Benelux, Germany')).toEqual([['BE', 'NL', 'LU', 'DE'], []]);
    expect(read('remote in Germany')).toEqual([['DE'], [], 'remote']);
    expect(read('remote in Kiel')).toEqual([[], ['kiel'], 'remote']);
    expect(read('South Africa')).toEqual([['ZA'], []]);
    // One whose name only has it isn't it.
    expect(placesAsked('European')[0]?.parts).toHaveLength(1);
    expect(placesAsked('Europea')[0]).toMatchObject({ parts: [], words: ['europea'] });
    expect(placesAsked('New Europe')[0]?.parts).toEqual([]);
  });

  it('reads every country as all there is, however it’s said, remote or not', () => {
    const every = { countries: [], parts: [], words: [], remote: false, every: true };
    for (const where of [ALL_COUNTRIES, 'any country', 'EVERY COUNTRY', 'everywhere']) {
      expect(placesAsked(where), where).toEqual([every]);
    }
    for (const where of ['Remote, all countries', 'all countries and remote']) {
      expect(placesAsked(where), where).toEqual([{ ...every, remote: true }]);
    }
    const kiel = { countries: [], parts: [], words: ['kiel'], remote: false };
    expect(placesAsked('Kiel or everywhere')).toStrictEqual([kiel, every]);
    expect(placesAsked('everywhere or Kiel')).toStrictEqual([every, kiel]);
    // Still being typed, or not said of a country, they're words of a place.
    expect(read('all')).toEqual([[], ['all']]);
    expect(read('all count')).toEqual([[], ['all', 'count']]);
    expect(placesAsked('Kiel')).toEqual([expect.not.objectContaining({ every: true })]);
  });

  /** Each place's towns, by the first of their names, and the words left. */
  const townsIn = (where: string) =>
    placesAsked(where).map(({ countries, towns = [], words, remote }) => [
      ...towns.map(([first = []]) => first.join(' ')),
      ...countries.map(({ code }) => code),
      ...words.map((word) => `“${word}”`),
      ...(remote ? ['remote'] : []),
    ]);

  it('reads a town with other names as all of them, and the words beside it as its own', () => {
    const cologne = [['cologne'], ['koln'], ['koeln']];
    expect(placesAsked('Köln')).toStrictEqual([
      { countries: [], parts: [], towns: [cologne], words: [], remote: false },
    ]);
    expect(townsIn('Cologne, Germany')).toEqual([['cologne', 'DE']]);
    expect(townsIn('Naples, FL')).toEqual([['naples', '“fl”']]);
    expect(townsIn('Washington, D.C., USA')).toEqual([['washington dc', 'US']]);
    expect(townsIn('Frankfurt am Main')).toEqual([['frankfurt']]);
    expect(townsIn('Frankfurt-am-Main')).toEqual([['frankfurt']]);
    expect(townsIn('Remote or NYC')).toEqual([['remote'], ['new york']]);
    expect(townsIn('Remote NYC or Kiel')).toEqual([
      ['new york', 'remote'],
      ['“kiel”', 'remote'],
    ]);
    expect(townsIn('remote, Milano and Torino')).toEqual([
      ['milan', 'remote'],
      ['turin', 'remote'],
    ]);
    // One that has no other name is its words.
    expect(townsIn('Kelpwick')).toEqual([['“kelpwick”']]);
  });

  it('takes a town’s name over a country’s inside it, and none after a “new” not its own', () => {
    expect(townsIn('Mexico City')).toEqual([['mexico city']]);
    expect(townsIn('Mexico City, Mexico')).toEqual([['mexico city', 'MX']]);
    expect(townsIn('Panama City, FL')).toEqual([['panama city', '“fl”']]);
    expect(townsIn('Panama')).toEqual([['PA']]);
    expect(townsIn('Ho Chi Minh City, Vietnam')).toEqual([['ho chi minh', 'VN']]);
    expect(townsIn('N.Y.C.')).toEqual([['new york']]);
    expect(townsIn('New Delhi')).toEqual([['delhi']]);
    expect(townsIn('New Bern')).toEqual([['“new”', '“bern”']]);
  });

  it('takes a short name as a town only where no other place is said', () => {
    expect(townsIn('LA')).toEqual([['los angeles']]);
    expect(townsIn('L.A. or D.C.')).toEqual([['los angeles'], ['dc']]);
    expect(townsIn('LA, USA')).toEqual([['los angeles', 'US']]);
    expect(townsIn('remote LA')).toEqual([['los angeles', 'remote']]);
    expect(townsIn('KL or DC')).toEqual([['kuala lumpur'], ['dc']]);
    expect(townsIn('Kelpwick, LA')).toEqual([['“kelpwick”', '“la”']]);
    expect(townsIn('Naples, LA')).toEqual([['naples', '“la”']]);
    expect(placesAsked('Southern England, LA')[0]?.words).toContain('la');
  });

  it('is somewhere for any place named, and not for “remote” alone', () => {
    const named = [
      ...['Kiel', 'Cologne', 'Germany', 'Asia', 'worldwide'],
      ...[ALL_COUNTRIES, 'remote or Norway'],
    ];
    expect(named.filter((where) => !isSomewhere(placesAsked(where)))).toEqual([]);
    const none = ['', ' , ', 'Remote', '(remote)'];
    expect(none.filter((where) => isSomewhere(placesAsked(where)))).toEqual([]);
  });

  it('reads the state a place ends in, before its country, “remote” or a ZIP code', () => {
    const inState = (where: string) =>
      placesAsked(where).map((place) => {
        const { states = [], towns = [], words = [] } = place.inState ?? {};
        return [
          states.map(({ country, code }) => `${country}-${code}`).join(' '),
          [...towns.map((names) => names[0]?.join(' ')), ...words].join(' '),
        ];
      });
    const reno = [['US-NV', 'reno']];
    for (const where of [
      'Reno, NV',
      'reno nv',
      'Reno, Nv',
      'Reno, nV',
      'RENO, NEVADA',
      'Reno, NV 89501',
      'Reno, Nevada, United States',
      'Reno, NV, USA, remote',
      'remote in Reno, NV',
    ]) {
      expect(inState(where), where).toEqual(reno);
    }
    for (const where of ['in Texas', 'in TX', 'In Texas, USA', 'Remote in Texas']) {
      expect(inState(where), where).toEqual([['US-TX', '']]);
    }
    expect(inState('Ogden in Utah')).toEqual([['US-UT', 'ogden']]);
    expect(inState('Dustin, OK')).toEqual([['US-OK', 'dustin']]);
    expect(inState('Prince Edward Island')).toEqual([['CA-PE', '']]);
    expect(inState('Newfoundland and Labrador')[0]).toEqual(['CA-NL', '']);
    expect(inState('Gander, Newfoundland and Labrador')[0]).toEqual(['CA-NL', 'gander']);
    expect(inState('Gander, Newfoundland & Labrador')[0]).toEqual(['CA-NL', 'gander']);
    expect(inState('Québec')).toEqual([['CA-QC', '']]);
    expect(inState('Laval, QUÉBEC')).toEqual([['CA-QC', 'laval']]);
    expect(inState('Peru, IN')).toEqual([['US-IN', 'peru']]);
    expect(inState('USA, Texas')).toEqual([['US-TX', '']]);
    expect(inState('NYC, NY')).toEqual([['US-NY', 'new york']]);
    expect(inState('England, AR')).toEqual([['US-AR', 'england']]);
    expect(inState('Europe, GA')).toEqual([['US-GA', 'europe']]);
    expect(inState('bend, or')).toEqual([['US-OR', 'bend']]);
    expect(inState('Perth, WA')).toEqual([['US-WA AU-WA', 'perth']]);
    expect(inState('Perth, WA, Australia')).toEqual([['AU-WA', 'perth']]);
    expect(inState('Reno, NV or Ogden, UT')).toEqual([...reno, ['US-UT', 'ogden']]);
    // A town, a country that has no such state, a word being typed, and a capital by its district.
    for (const where of [
      'Reno',
      'New York',
      'LA',
      'nv',
      'Reno, NV, France',
      'Reno, NV, remote, France',
      'Reno, Nev',
      'Washington, DC',
      'Germany',
      'remote',
      '',
    ]) {
      expect(inState(where).flat().join(''), where).toBe('');
    }
  });

  it('leaves a name still being typed as its words', () => {
    expect(read('united k')).toEqual([[], ['united', 'k']]);
    expect(read('in')).toEqual([[], ['in']]);
    expect(read('united kingdom')).toEqual([['GB'], []]);
  });
});
