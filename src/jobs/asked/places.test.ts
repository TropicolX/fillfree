import { describe, expect, it } from 'vitest';
import { jobsIn } from './made-up';
import { placesIn } from './places';
import { townsAmong } from './towns';

/* The places in a sentence, by made-up jobs in a few towns. */

const TOWNS = townsAmong([
  ...jobsIn('Kiel, Germany', 'Bergen, Norway', 'Leeds, UK', 'Gary, IN', 'Bend, OR', 'The Quay'),
  ...jobsIn('Stockton on Tees, UK', 'New Pellworth, NY', 'Seattle, WA', 'Los Muelles', 'NQ'),
  ...jobsIn('Harbour, NY', 'Lots, MA', 'Time, Norway', 'Remote, Norway'),
  ...jobsIn('Port Inkwell', 'Puerto de los Muelles', 'Kiel Office', 'Bend, Oregon', 'Kelpwick'),
  ...jobsIn('Kiel', 'Kiel').map((job) => ({ ...job, title: 'Kelp Farmer' })),
  // "Harbour" is in two titles and one place, and "lots" in 60.
  ...jobsIn('Kiel', 'Kiel').map((job) => ({ ...job, title: 'Harbour Pilot' })),
  ...jobsIn(...Array.from({ length: 60 }, () => 'Kiel')).map((job) => ({
    ...job,
    title: 'Pilot of Lots',
  })),
]);

const read = (sentence: string) => placesIn(sentence, TOWNS);
/** What goes in "Where", and the words left. */
const where = (sentence: string) => {
  const { where: places, words } = read(sentence);
  return [places, words.join(' ')];
};

describe('the places in a sentence', () => {
  it('are its countries and parts of the world, by any name “Where” knows', () => {
    for (const [sentence, places] of [
      ['purser in Norway', 'Norway'],
      ['purser Norway', 'Norway'],
      ['purser in the UK', 'UK'],
      ['purser in the nordics', 'Nordics'],
      ['purser near South Africa', 'South Africa'],
      ['purser within Bosnia and Herzegovina', 'Bosnia and Herzegovina'],
      ['purser europe', 'Europe'],
    ] as const) {
      expect(where(sentence), sentence).toEqual([places, 'purser']);
    }
    expect(where('purser')).toEqual([undefined, 'purser']);
  });

  it('are its towns, by the listed jobs’ places', () => {
    expect(where('purser in Kiel')).toEqual(['Kiel', 'purser']);
    expect(where('Kiel purser')).toEqual(['Kiel', 'purser']);
    expect(where('purser in Pellmoor')).toEqual([undefined, 'purser Pellmoor']);
    expect(where('stockton on tees purser')).toEqual(['Stockton on Tees', 'purser']);
    expect(where('purser at the quay')).toEqual(['The Quay', 'purser at']);
    // Not a word that's only in one's name, nor one across a comma.
    expect(where('purser quay')).toEqual([undefined, 'purser quay']);
    for (const apart of [
      'los, muelles',
      'los/muelles',
      'los; muelles',
      'los | muelles',
      'los\nmuelles',
    ]) {
      expect(where(apart), apart).toEqual([undefined, 'los muelles']);
    }
    expect(where('puerto de los muelles')).toEqual(['Puerto de Los Muelles', '']);
    // Nor what an employer adds to it.
    expect(where('kiel office purser')).toEqual(['Kiel', 'office purser']);
  });

  it('takes the longest name, so “New Pellworth” isn’t new', () => {
    expect(where('new pellworth')).toEqual(['New Pellworth', '']);
    expect(where('new purser pellworth')).toEqual([undefined, 'new purser pellworth']);
  });

  it('trusts a town that’s in more titles only after “in”, or before its state', () => {
    expect(where('harbour pilot')).toEqual([undefined, 'harbour pilot']);
    expect(where('pilot in harbour')).toEqual(['Harbour', 'pilot']);
    expect(where('in harbour pilot')).toEqual(['Harbour', 'pilot']);
    expect(where('pilot in Kiel or harbour')).toEqual(['Kiel or Harbour', 'pilot']);
    // Only right after them.
    expect(where('pilot, Kiel, harbour')).toEqual(['Kiel', 'pilot harbour']);
    expect(where('in Kiel for harbour')).toEqual(['Kiel', 'for harbour']);
    expect(where('Kiel or pilot harbour')).toEqual(['Kiel', 'pilot harbour']);
    // After "in" it's still a word where that's far likelier.
    expect(where('pilot in lots')).toEqual([undefined, 'pilot lots']);
    expect(where('pilot lots, MA')).toEqual(['Lots, MA', 'pilot']);
    expect(where('pilot lots ma')).toEqual(['Lots, MA', 'pilot']);
  });

  it('writes a town with its state', () => {
    expect(where('purser seattle wa')).toEqual(['Seattle, WA', 'purser']);
    expect(where('purser in Seattle, WA or Bend, OR')).toEqual([
      'Seattle, WA or Bend, OR',
      'purser',
    ]);
    expect(where('Gary, IN')).toEqual(['Gary, IN', '']);
    expect(where('Kiel NSW')).toEqual(['Kiel, NSW', '']);
    expect(where('Bend, Oregon')).toEqual(['Bend, Oregon', '']);
    // "OR" and "in" are words of their own without a comma, and small ones always.
    expect(where('Bend OR Seattle')).toEqual(['Bend or Seattle', '']);
    expect(where('gary, in kiel')).toEqual(['Gary or Kiel', '']);
    expect(where('Kiel ABC')).toEqual(['Kiel', 'ABC']);
    // Nor is it one's state after anything else.
    expect(where('Norway, WA')).toEqual(['Norway or WA', '']);
    expect(where('Kiel or WA')).toEqual(['Kiel or WA', '']);
    expect(where('Kiel purser TX')).toEqual(['Kiel', 'purser TX']);
  });

  it('puts an “or” between all but a town and what it’s in', () => {
    expect(where('in Leeds, UK')).toEqual(['Leeds, UK', '']);
    expect(where('Leeds UK or Norway')).toEqual(['Leeds, UK or Norway', '']);
    expect(where('Leeds, Kiel and Bergen')).toEqual(['Leeds or Kiel or Bergen', '']);
    expect(where('leeds/kiel')).toEqual(['Leeds or Kiel', '']);
    expect(where('Leeds & Kiel')).toEqual(['Leeds or Kiel', '']);
    expect(where('UK, Germany')).toEqual(['UK or Germany', '']);
    expect(where('Leeds or UK')).toEqual(['Leeds or UK', '']);
    expect(where('jobs in Kiel for pursers in Leeds')).toEqual([
      'Kiel or Leeds',
      'jobs for pursers',
    ]);
  });

  it('writes a name as it’s written, but for one all in small letters', () => {
    expect(where('uk or usa, KIEL')).toEqual(['UK or USA or KIEL', '']);
    expect(where('Côte d’Ivoire')).toEqual(['Côte d’Ivoire', '']);
    expect(where('port inkwell')).toEqual(['Port Inkwell', '']);
  });

  it('takes a dash or a bar for a comma, and drops one at a word’s end', () => {
    expect(where('Purser - Kiel - Norway')).toEqual(['Kiel, Norway', 'Purser']);
    expect(where('Purser | Leeds– (UK)')).toEqual(['Leeds, UK', 'Purser']);
    expect(where('Purser –Kiel')).toEqual(['Kiel', 'Purser']);
    expect(where('co-pilot, Kiel')).toEqual(['Kiel', 'co-pilot']);
  });

  it('knows a town still being typed after “in”, or after an “or” that joins it to another', () => {
    expect(where('purser in Sto')).toEqual(['Sto', 'purser']);
    expect(where('Kiel or sto')).toEqual(['Kiel or Sto', '']);
    expect(where('purser sto')).toEqual([undefined, 'purser sto']);
    expect(where('in sto purser')).toEqual([undefined, 'sto purser']);
    // Nor where words that are already read were after it, as a line's end says.
    expect(where('in sto\n')).toEqual([undefined, 'sto']);
    expect(where('pilot in kelp')).toEqual(['Kelp', 'pilot']);
    // Not a word of very many titles, though a town starts with it too.
    expect(where('pilot in lot')).toEqual(['Lot', 'pilot']);
    expect(where('pilot in of')).toEqual([undefined, 'pilot of']);
  });

  it('isn’t taken in by words employers write for a place, or short ones', () => {
    expect(where('Part Time')).toEqual([undefined, 'Part Time']);
    expect(where('in time')).toEqual([undefined, 'time']);
    expect(where('NQ')).toEqual(['NQ', '']);
    expect(where('nq')).toEqual([undefined, 'nq']);
  });

  it('knows the US from the people asking, and “Global” from the start of a title', () => {
    expect(where('pursers us')).toEqual(['US', 'pursers']);
    expect(where('jobs for us')).toEqual([undefined, 'jobs for us']);
    expect(where('jobs for US')).toEqual(['US', 'jobs for']);
    expect(where('Global Ferries purser')).toEqual([undefined, 'Global Ferries purser']);
    expect(where('remote, global')).toEqual(['Global', '']);
    expect(where('purser in global')).toEqual(['Global', 'purser']);
  });

  it('keeps an “or” between words that aren’t places', () => {
    expect(where('purser or cook in Kiel or Leeds')).toEqual(['Kiel or Leeds', 'purser or cook']);
    expect(where('Kiel or purser')).toEqual(['Kiel', 'purser']);
    expect(where('Kiel purser or cook')).toEqual(['Kiel', 'purser or cook']);
  });
});

describe('“remote” in a sentence', () => {
  it('is said of the job, and of no place', () => {
    expect(read('remote purser')).toEqual({ isRemote: true, words: ['purser'] });
    expect(read('purser in Kiel, remote')).toEqual({
      where: 'Kiel',
      isRemote: true,
      words: ['purser'],
    });
    expect(read('purser in Kiel')).toMatchObject({ isRemote: false });
  });

  it('is one of the places where an “or” joins it to another', () => {
    const either = { where: 'Kiel or remote', isRemote: false, words: [] };
    expect(read('Kiel or Remote')).toEqual(either);
    expect(read('remote or in Kiel')).toEqual({ ...either, where: 'remote or Kiel' });
    expect(read('Leeds or remote, UK')).toMatchObject({ where: 'Leeds or remote or UK' });
    expect(read('remote or purser')).toEqual({ isRemote: true, words: ['purser'] });
  });

  it('is only a word after “not”, or where it’s to be', () => {
    expect(read('not remote')).toEqual({ isRemote: false, words: ['not', 'remote'] });
    expect(placesIn('remote or hybrid in Kiel', TOWNS, true)).toEqual({
      where: 'Kiel',
      isRemote: false,
      words: ['remote', 'or', 'hybrid'],
    });
  });

  it('can be from one country, where they live', () => {
    expect(read('remote from Norway')).toEqual({ isRemote: true, from: 'NO', words: [] });
    expect(read('Remote From the UK, purser')).toEqual({
      isRemote: true,
      from: 'GB',
      words: ['purser'],
    });
    // From a town, a part of the world or either of two, it's where the job is.
    expect(read('remote from Kiel')).toMatchObject({ where: 'Kiel', isRemote: true });
    expect(read('remote from Europe')).toMatchObject({ where: 'Europe', isRemote: true });
    expect(read('remote from Norway or Germany')).toEqual({
      where: 'Norway or Germany',
      isRemote: true,
      words: [],
    });
  });
});
