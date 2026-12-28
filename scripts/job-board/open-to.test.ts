import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES } from '../../src/bank/standing';
import { partNamed } from '../../src/job-board/places';
import { countryNamed, openTo } from './open-to';

const NAMES = new Intl.DisplayNames('en', { type: 'region' });

describe('where a job can be done from', () => {
  const all = (part: string, ...but: string[]) =>
    [...(partNamed(part) ?? [])]
      .filter((code) => !but.includes(code))
      .map((code) => NAMES.of(code) ?? code);

  it.each<[string, string[], ReturnType<typeof openTo>]>([
    [
      'anywhere, with no country',
      [],
      { countries: [], regions: ['anywhere'], places: ['Anywhere'] },
    ],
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
    expect(openTo(names)).toEqual(expected);
  });

  it('isn’t a part of the world where its list leaves out more', () => {
    const but = openTo(all('eu', 'FR'));
    expect(but.regions).toEqual([]);
    expect(but.countries).toHaveLength(29);
    expect(but.places).toEqual(['29 countries']);
  });

  it('says how many more there are past six places', () => {
    const six = ['Kenya', 'Ghana', 'Japan', 'India', 'Chile'];
    expect(openTo([...all('eu'), ...six]).places).toEqual(['EU', ...six]);
    expect(openTo([...all('eu'), ...six, 'Peru']).places).toEqual(['EU', '6 more countries']);
  });

  it('is anywhere with every country, and not without North America', () => {
    const world = COUNTRY_CODES.map((code) => NAMES.of(code) ?? code);
    expect(openTo(world).regions).toEqual(['anywhere']);
    expect(openTo(world).countries).toEqual([]);
    const but = openTo(world.filter((name) => name !== 'United States'));
    expect(but.regions).toEqual(['emea', 'latam', 'apac']);
    expect(but.countries).toContain('CA');
    expect(openTo(world.filter((name) => name !== 'Canada')).countries).toContain('US');
    expect(openTo(['United States', 'Canada']).regions).toEqual([]);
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
    ['Antarctica', undefined],
    ['Virgin Islands', undefined],
  ])('is known: %s', (name, code) => {
    expect(countryNamed(name)).toBe(code);
  });

  it('is known by the browser’s name for each', () => {
    expect(COUNTRY_CODES.filter((code) => countryNamed(NAMES.of(code) ?? '') !== code)).toEqual([]);
  });
});
