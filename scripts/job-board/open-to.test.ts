import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES } from '../../src/bank/standing';
import { partNamed } from '../../src/job-board/places';
import { countriesIn, countryNamed, openTo } from './open-to';

const NAMES = new Intl.DisplayNames('en', { type: 'region' });

describe('where a job can be done from', () => {
  const from = (names: readonly string[]) => openTo(countriesIn(names));
  const all = (part: string, ...but: string[]) =>
    [...(partNamed(part) ?? [])]
      .filter((code) => !but.includes(code))
      .map((code) => NAMES.of(code) ?? code);

  it.each<[string, string[], ReturnType<typeof openTo>]>([
    [
      'its countries, as the list names them',
      ['Sweden', 'Virgin Islands, U.S.'],
      { countries: ['SE', 'VI'], regions: [], places: ['Sweden', 'Virgin Islands, U.S.'] },
    ],
    [
      'the countries it knows',
      ['Sweden', 'Antarctica'],
      { countries: ['SE'], regions: [], places: ['Sweden'] },
    ],
    [
      'Europe, less those its list leaves out',
      all('europe', 'RU', 'TR'),
      { countries: [], regions: ['europe'], places: ['Europe'] },
    ],
    [
      'Latin America, less one that its list leaves out',
      all('latam', 'GF'),
      { countries: [], regions: ['latam'], places: ['Latin America'] },
    ],
    [
      'the EU and one more',
      [...all('eu', 'IS', 'LI', 'NO'), 'Kenya'],
      { countries: ['KE'], regions: ['EU'], places: ['EU', 'Kenya'] },
    ],
    [
      'Europe, the Middle East and Africa as one, and one more',
      [...all('emea', 'SJ', 'XK'), 'Georgia'],
      { countries: ['GE'], regions: ['emea'], places: ['EMEA', 'Georgia'] },
    ],
  ])('is %s', (_, names, expected) => {
    expect(from(names)).toEqual(expected);
  });

  it('isn’t a part of the world where its list leaves out more', () => {
    const but = from(all('eu', 'FR'));
    expect(but.regions).toEqual([]);
    expect(but.countries).toHaveLength(29);
    expect(but.places).toEqual(['29 countries']);
  });

  it('says how many more there are past six places', () => {
    const six = ['Kenya', 'Ghana', 'Japan', 'India', 'Chile'];
    expect(from([...all('eu'), ...six]).places).toEqual(['EU', ...six]);
    expect(from([...all('eu'), ...six, 'Peru']).places).toEqual(['EU', '6 more countries']);
  });

  it('is anywhere only with every country, but for a few that most lists don’t have', () => {
    const world = COUNTRY_CODES.map((code) => NAMES.of(code) ?? code);
    const but = (...left: string[]) => from(world.filter((name) => !left.includes(name)));
    expect(but()).toEqual({ countries: [], regions: ['anywhere'], places: ['Anywhere'] });
    const seldom = ['BV', 'CQ', 'GS', 'HM', 'IO', 'TF', 'XK'].map((code) => NAMES.of(code) ?? '');
    expect(but(...seldom).regions).toEqual(['anywhere']);
    expect(but('Norway').regions).toEqual(['emea', 'latam', 'apac']);
    expect(but('United States').regions).toEqual(['emea', 'latam', 'apac']);
    expect(but('United States').countries).toContain('CA');
    expect(but('Iran', 'Syria').regions).toEqual(['europe', 'africa', 'latam', 'apac']);
    expect(but('Iran', 'Syria').countries).toContain('IL');
    expect(but('Kazakhstan').regions).toEqual(['emea', 'latam', 'apac']);
  });
});

describe('a country’s name in such a list', () => {
  it.each([
    ['Viet Nam', 'VN'],
    ['Bolivia, Plurinational State of', 'BO'],
    ['Bolivia (Plurinational State of)', 'BO'],
    ['Congo', 'CG'],
    ['Congo, The Democratic Republic of the', 'CD'],
    ['Congo (Democratic Republic of the)', 'CD'],
    ['Korea, Republic of', 'KR'],
    ['Korea (Republic of)', 'KR'],
    ['Korea (Democratic People’s Republic of)', 'KP'],
    ['Holy See (Vatican City State)', 'VA'],
    ['Virgin Islands, U.S.', 'VI'],
    ['Virgin Islands (British)', 'VG'],
    ['Saint Kitts And Nevis', 'KN'],
    ['Saint Vincent and the Grenadines', 'VC'],
    ['Saint Helena', 'SH'],
    ['Saint Helena, Ascension and Tristan da Cunha', 'SH'],
    ['Cocos (Keeling) Islands', 'CC'],
    ['Federated States of Micronesia', 'FM'],
    ['Republic of Korea', 'KR'],
    ['Democratic People’s Republic of Korea', 'KP'],
    ['Democratic Republic of the Congo', 'CD'],
    ['State of Palestine', 'PS'],
    ['Taiwan (Province of China)', 'TW'],
    ['Taiwan, Republic of China', 'TW'],
    ['Taiwan (China)', 'TW'],
    ['Republic of China', 'TW'],
    ['Hong Kong, People’s Republic of China', 'HK'],
    ['China (People’s Republic of)', 'CN'],
    ['People’s Republic of China', 'CN'],
    ['Republic of Georgia', 'GE'],
    ['State of Georgia', undefined],
    ['Georgia, State of', undefined],
    ['Saint Martin (Dutch part)', undefined],
    ['Sint Maarten (Dutch part)', 'SX'],
    ['Lebanon, United States of', undefined],
    ['Saint Martin (French part)', 'MF'],
    ['United States of America (the)', 'US'],
    ['United Kingdom of Great Britain and Northern Ireland (the)', 'GB'],
    ['Macedonia, the former Yugoslav Republic of', 'MK'],
    ['Bahamas, The', 'BS'],
    ['Falkland Islands (the) [Malvinas]', 'FK'],
    ['Cocos (Keeling) Islands (the)', 'CC'],
    ['Western Sahara*', 'EH'],
    ['Congo (Kinshasa)', 'CD'],
    ['DR Congo', 'CD'],
    ['Hong Kong SAR', 'HK'],
    ['US Virgin Islands', 'VI'],
    ['Bonaire, Saint Eustatius and Saba', 'BQ'],
    ['Netherlands (Kingdom of the)', 'NL'],
    ['St Lucia', 'LC'],
    ['China, Hong Kong Special Administrative Region', 'HK'],
    ['China, Kelpwick', undefined],
    ['Antarctica', undefined],
    ['Virgin Islands', undefined],
    ['constructor', undefined],
  ])('is known: %s', (name, code) => {
    expect(countryNamed(name)).toBe(code);
  });

  it('is known by the browser’s name for each', () => {
    expect(COUNTRY_CODES.filter((code) => countryNamed(NAMES.of(code) ?? '') !== code)).toEqual([]);
  });
});
