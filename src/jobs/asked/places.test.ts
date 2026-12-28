import { describe, expect, it } from 'vitest';
import { jobsIn, jobsInOne } from './made-up';
import { placesIn } from './places';
import { townsAmong } from './towns';

/* The places in a sentence, by made-up jobs in a few towns. */

const TOWNS = townsAmong([
  ...jobsIn('Kiel, Germany', 'Bergen, Norway', 'Leeds, UK', 'Gary, IN', 'Bend, OR', 'The Quay'),
  ...jobsIn('Stockton on Tees, UK', 'New Pellworth, NY', 'Seattle, WA', 'Los Muelles', 'NQ'),
  ...jobsIn('Harbour, NY', 'Lots, MA', 'Time, Norway', 'Remote, Norway'),
  ...jobsIn('Port Inkwell', 'Puerto de los Muelles', 'Kiel Office', 'Bend, Oregon', 'Kelpwick'),
  ...jobsIn('Kiel', 'Kiel', 'Kiel', 'Kiel').map((job) => ({ ...job, title: 'Kelp Farmer' })),
  ...jobsIn('Fjordvik, NSW', 'Kelpton, NJ', 'New York, NY', 'Washington, DC', 'Calder Quay'),
  ...jobsIn('Lots, NSW', 'NY, NJ', 'Hybrid, NY', 'Seattle WA', 'Calder, LA', 'Kelpton, GO'),
  ...jobsIn('Bergen, KA', 'Bergen, HR', 'Calder, PA'),
  ...jobsInOne('CA', 'Victoria, BC, Canada'),
  ...jobsIn('St. Inkwell, MO'),
  ...jobsInOne('US', 'Peachquay, Georgia', 'Lebanon, NH', 'Scotland, PA'),
  ...jobsInOne('GE', 'Saltwell, Georgia'),
  ...jobsIn('Kiel', 'Kiel').map((job) => ({ ...job, title: 'Purser or Cook' })),
  ...jobsIn('Kiel', 'Kiel').map((job) => ({ ...job, title: 'HR Pilot, PA' })),
  ...jobsInOne('GB', 'Saltmarsh', 'Saltmarsh, UK'),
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
      ['purser in the United States of America', 'United States of America'],
      ['The United States of America purser', 'United States of America'],
      ['purser in the United Arab Emirates', 'United Arab Emirates'],
      ['purser europe', 'Europe'],
    ] as const) {
      expect(where(sentence), sentence).toEqual([places, 'purser']);
    }
    expect(where('purser')).toEqual([undefined, 'purser']);
  });

  it('are its towns, by the listed jobs’ places', () => {
    expect(where('purser in Kiel')).toEqual(['Kiel', 'purser']);
    expect(where('Kiel purser')).toEqual(['Kiel', 'purser']);
    expect(where('pursers in the Kiel area')).toEqual(['Kiel', 'pursers the']);
    expect(where('Kiel region, remote')).toEqual(['Kiel', '']);
    for (const area of ['Kiel area', 'Kiel metro area', 'Kiel metropolitan region']) {
      expect(where(`${area} or Leeds`), area).toEqual(['Kiel or Leeds', '']);
      expect(where(`purser ${area} and remote`), area).toEqual(['Kiel or remote', 'purser']);
    }
    expect(where('Kiel area manager')).toEqual(['Kiel', 'area manager']);
    expect(where('Kiel, area')).toEqual(['Kiel', 'area']);
    expect(where('area')).toEqual([undefined, 'area']);
    expect(where('Kiel-based purser')).toEqual(['Kiel', 'purser']);
    expect(where('UK-Based or Port Inkwell-based')).toEqual(['UK or Port Inkwell', '']);
    expect(where('land-based purser')).toEqual([undefined, 'land-based purser']);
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

  it('isn’t a language named by a letter or two', () => {
    for (const language of ['C++', 'c++', 'C#', 'C', 's', '.NQ', 'go']) {
      expect(where(`developer in ${language}`), language).toEqual([
        undefined,
        `developer ${language}`,
      ]);
    }
  });

  it('takes the longest name, so “New Pellworth” isn’t new', () => {
    // Nor is England in New England, though no job is there.
    for (const place of ['New England', 'New Mexico', 'New South Wales', 'New Jersey']) {
      expect(where(`purser in ${place}`)).toEqual([place, 'purser']);
      expect(where(place.toLowerCase())).toEqual([place, '']);
    }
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
    expect(where('in Kiel harbour pilot')).toEqual(['Kiel', 'harbour pilot']);
    expect(where('in\nharbour pilot')).toEqual([undefined, 'harbour pilot']);
    expect(where('in Kiel harb')).toEqual(['Kiel', 'harb']);
    expect(where('Kiel or Leeds, harbour')).toEqual(['Kiel or Leeds', 'harbour']);
    expect(where('in pilot harbour')).toEqual([undefined, 'pilot harbour']);
    expect(where('Kiel or pilot harbour')).toEqual(['Kiel', 'pilot harbour']);
    // After "in" it's still a word where that's far likelier.
    expect(where('pilot in lots')).toEqual([undefined, 'pilot lots']);
    expect(where('pilot lots, MA')).toEqual(['Lots, MA', 'pilot']);
    expect(where('pilot lots ma')).toEqual(['Lots, MA', 'pilot']);
    expect(where('pilot lots NSW')).toEqual(['Lots, NSW', 'pilot']);
  });

  it('writes a town with its state', () => {
    expect(where('purser seattle wa')).toEqual(['Seattle, WA', 'purser']);
    expect(where('purser in Seattle, WA or Bend, OR')).toEqual([
      'Seattle, WA or Bend, OR',
      'purser',
    ]);
    expect(where('Gary, IN')).toEqual(['Gary, IN', '']);
    expect(where('Fjordvik NSW')).toEqual(['Fjordvik, NSW', '']);
    expect(where('new york ny')).toEqual(['New York, NY', '']);
    expect(where('Washington, DC, USA')).toEqual(['Washington, DC, USA', '']);
    expect(where('Seattle, Washington')).toEqual(['Seattle, Washington', '']);
    expect(where('Bend, Oregon')).toEqual(['Bend, Oregon', '']);
    // "OR" and "in" are words of their own without a comma, and small ones always.
    expect(where('Bend OR Seattle')).toEqual(['Bend or Seattle', '']);
    expect(where('bend or seattle')).toEqual(['Bend or Seattle', '']);
    expect(where('Gary IN Kiel')).toEqual(['Gary or Kiel', '']);
    // But for right at the end.
    expect(where('Gary IN')).toEqual(['Gary, IN', '']);
    expect(where('Bend OR, Kiel')).toEqual(['Bend, OR or Kiel', '']);
    expect(where('Bend, OR Kiel')).toEqual(['Bend, OR or Kiel', '']);
    expect(where('gary, in kiel')).toEqual(['Gary or Kiel', '']);
    expect(where('Kiel ABC')).toEqual(['Kiel', 'ABC']);
    // Nor is it one's state after anything else.
    expect(where('Norway, WA')).toEqual(['Norway or WA', '']);
    expect(where('Kiel or WA')).toEqual(['Kiel or WA', '']);
    expect(where('Kiel purser TX')).toEqual(['Kiel', 'purser TX']);
  });

  it('knows Oregon and Indiana in a list, or after “in”', () => {
    for (const [sentence, places] of [
      ['jobs in WA, OR, NY', 'WA or OR or NY'],
      ['jobs in WA, OR', 'WA or OR'],
      ['jobs in WA, OR or NY', 'WA or OR or NY'],
      ['jobs in NY, IN, WA', 'NY or IN or WA'],
      ['jobs in NY or IN', 'NY or IN'],
      ['jobs in OR', 'OR'],
      ['jobs in IN', 'IN'],
      ['jobs in OR\n', 'OR'],
      ['OR, WA jobs', 'OR or WA'],
      ['JOBS IN OR AND IN', 'OR or IN'],
      ['OR OR WA jobs', 'OR or WA'],
      ['OR & WA jobs', 'OR or WA'],
      // With a word right beside it, or words that are read before it, it's an "or".
      ['jobs in WA OR NY', 'WA or NY'],
      ['jobs in Kiel, OR Leeds', 'Kiel or Leeds'],
      ['jobs in Kiel OR, Leeds', 'Kiel or Leeds'],
      ['jobs in WA, or, NY', 'WA or NY'],
    ] as const) {
      expect(where(sentence)[0], sentence).toBe(places);
    }
    expect(where('\nOR\ncook')).toEqual([undefined, 'OR cook']);
    expect(where('Kiel\nOR\ncook')).toEqual(['Kiel', 'OR cook']);
    expect(where('\n, OR\ncook')).toEqual([undefined, 'OR cook']);
    expect(where('cook, OR, purser')).toEqual([undefined, 'cook OR purser']);
  });

  it('takes a town and a state for two where no job’s place has them together', () => {
    expect(where('Seattle, NY')).toEqual(['Seattle or NY', '']);
    expect(where('Seattle, New York')).toEqual(['Seattle or New York', '']);
    expect(where('jobs in NY, NJ, MA')).toEqual(['NY or NJ or MA', 'jobs']);
    expect(where('jobs in ny, nj or ma')).toEqual(['NY or NJ or MA', 'jobs']);
    expect(where('Seattle WA, NY')).toEqual(['Seattle, WA or NY', '']);
    // One employer has "NY, NJ" for a place, but NY is in no other state.
    expect(where('NY, New Jersey')).toEqual(['NY or New Jersey', '']);
    expect(where('hybrid, NY')).toEqual(['NY', 'hybrid']);
    expect(where('Texas, Oregon')).toEqual(['Texas or Oregon', '']);
    // A state is in its country, listed job there or not.
    expect(where('Texas, USA')).toEqual(['Texas, USA', '']);
    expect(where('Texas, Norway')).toEqual(['Texas or Norway', '']);
    expect(where('Georgia, USA')).toEqual(['Georgia, USA', '']);
    // One with a state's name is where its jobs are too.
    expect(where('Victoria, Australia')).toEqual(['Victoria, Australia', '']);
    expect(where('Victoria, Canada')).toEqual(['Victoria, Canada', '']);
    expect(where('Victoria, Norway')).toEqual(['Victoria or Norway', '']);
  });

  it('takes a town and a country for two where its jobs are in another', () => {
    expect(where('Saltmarsh, UK')).toEqual(['Saltmarsh, UK', '']);
    expect(where('Saltmarsh, England, UK')).toEqual(['Saltmarsh, England, UK', '']);
    expect(where('Kiel, Saltmarsh, Norway')).toEqual(['Kiel or Saltmarsh or Norway', '']);
    // A part of the world is always in a list.
    for (const wide of ['Europe', 'Nordics']) {
      expect(where(`Kiel, ${wide}`)).toEqual([`Kiel or ${wide}`, '']);
    }
    expect(where('Europe, UK, Norway')).toEqual(['Europe or UK or Norway', '']);
  });

  it('puts an “or” between all but a town and what it’s in', () => {
    expect(where('in Leeds, UK')).toEqual(['Leeds, UK', '']);
    expect(where('Leeds UK or Norway')).toEqual(['Leeds, UK or Norway', '']);
    expect(where('Leeds, Kiel and Bergen')).toEqual(['Leeds or Kiel or Bergen', '']);
    expect(where('leeds/kiel')).toEqual(['Leeds or Kiel', '']);
    expect(where('Leeds & Kiel')).toEqual(['Leeds or Kiel', '']);
    expect(where('pursers in and around Leeds')).toEqual(['Leeds', 'pursers']);
    expect(where('pursers in or near Leeds')).toEqual(['Leeds', 'pursers']);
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

  it('drops what’s at a word’s end: a stop, a mark or quotes', () => {
    for (const end of ['.', '!', '?', '…', ':', '?!', '...', '”', '.”', '’', "'", '"']) {
      expect(where(`purser in Leeds, UK${end}`), end).toEqual(['Leeds, UK', 'purser']);
    }
    for (const start of ['“', '"', '‘', "'", '¿', '¡']) {
      expect(where(`purser in ${start}Leeds, UK`), start).toEqual(['Leeds, UK', 'purser']);
    }
    expect(read('in the US, remote.')).toEqual({ where: 'US', isRemote: true, words: [] });
    expect(read('remote from Norway.')).toMatchObject({ from: 'NO' });
    // But for the stops of a name in short.
    expect(where('purser in the U.K.')).toEqual(['U.K.', 'purser']);
    expect(where('purser in Washington, D.C.')).toEqual(['Washington, DC', 'purser']);
    expect(where('purser in st. inkwell, mo.')).toEqual(['St Inkwell, MO', 'purser']);
  });

  it('reads “anywhere in” a place as the place', () => {
    for (const any of ['anywhere', 'somewhere', 'Everywhere']) {
      for (const before of ['in', 'near', 'around', 'within', 'across', 'throughout']) {
        const sentence = `purser ${any} ${before} the UK`;
        expect(where(sentence), sentence).toEqual(['UK', 'purser']);
      }
    }
    expect(where('purser anywhere')).toEqual(['Anywhere', 'purser']);
    expect(where('purser somewhere')).toEqual([undefined, 'purser somewhere']);
    expect(where('purser from anywhere in the UK')).toEqual(['UK', 'purser']);
    expect(read('remote from anywhere in the UK')).toMatchObject({ where: 'UK', isRemote: true });
    expect(where('purser from anywhere')).toEqual(['Anywhere', 'purser']);
    // "Inside" is a word of a title.
    expect(where('inside sales in Kiel')).toEqual(['Kiel', 'inside sales']);
  });

  it('leaves a place that’s ruled out as words, as “Where” can’t leave one out', () => {
    for (const out of [
      ...['not', 'no', 'non', 'never', 'without', 'outside', 'except', 'excepting', 'excluding'],
      ...['excl', 'besides', 'beyond', 'avoid', 'avoiding', 'minus', 'other than', 'apart from'],
      ...['aside from', 'don’t want to work in', "isn't based in", 'not located within'],
      ...['no jobs at', 'no role around', 'not to be near', 'don’t live across', 'not for any'],
      ...['no work of a', 'not from an', 'not living in', 'no working in', 'not are is'],
    ]) {
      expect(where(`purser ${out} Kiel`)[0], out).toBeUndefined();
      expect(where(`purser ${out} the UK`)[0], out).toBeUndefined();
      expect(where(`purser in Norway, ${out} the UK`)[0], out).toBe('Norway');
    }
    expect(where('outside the UK')).toEqual([undefined, 'outside the UK']);
    expect(where('not in Leeds, UK')).toEqual([undefined, 'not Leeds UK']);
    expect(where('anywhere but Norway')).toEqual(['Anywhere', 'but Norway']);
    // And so are those it's joined to.
    expect(where('not in Norway, Kiel or Leeds')).toEqual([undefined, 'not Norway Kiel or Leeds']);
    expect(where('not in Kiel, not in Leeds')).toEqual([undefined, 'not Kiel not Leeds']);
    expect(where('not in Seattle, WA')).toEqual([undefined, 'not Seattle WA']);
    expect(where('not at the Kiel office')).toEqual([undefined, 'not at the Kiel office']);
    expect(where('not in Norway or in the UK')).toEqual([undefined, 'not Norway or the UK']);
    // But not what's in another part of the sentence, or in the next one.
    for (const [idle, words] of [
      ['not working,', 'not working'],
      ['I’m not working,', 'I’m not working'],
      ['not working and', 'not working and'],
      ['not working.', 'not working'],
      ['not working;', 'not working'],
      ['not open to change,', 'not open to change'],
    ] as const) {
      expect(where(`${idle} looking for work in Kiel or Leeds`), idle).toEqual([
        'Kiel or Leeds',
        `${words} looking for work`,
      ]);
    }
    for (const out of ['not in Norway', 'not looking for Norway', 'outside Leeds, UK', 'no US']) {
      for (const next of [
        ...[
          ', open to Kiel',
          ', show me Kiel jobs',
          ', looking in Kiel',
          '. Kiel please',
          '; Kiel',
        ],
        ...[', maybe Kiel', '! Kiel'],
      ]) {
        expect(where(out + next)[0], out + next).toBe('Kiel');
      }
    }
    expect(where('not in Norway or in the US')[0]).toBeUndefined();
    expect(where('not, in Kiel')).toEqual([undefined, 'not Kiel']);
    expect(where('not in Norway and Kiel')).toEqual([undefined, 'not Norway and Kiel']);
    expect(where('not working or living in Kiel')[0]).toBeUndefined();
    for (const two of ['in and around', 'to live and work in', 'working and living in']) {
      expect(where(`not ${two} Kiel, jobs in Leeds`)[0], two).toBe('Leeds');
    }
    expect(where('not based and located in Kiel')[0]).toBeUndefined();
    expect(where('not to work and live in Kiel')[0]).toBeUndefined();
    expect(where('not working and based in Kiel')[0]).toBeUndefined();
    // Nor what's after another word, or where it's in.
    expect(where('not a purser in Kiel')).toEqual(['Kiel', 'not a purser']);
    expect(where('not only in Kiel')).toEqual(['Kiel', 'not only']);
    expect(where('not in Norway but in Kiel')).toEqual(['Kiel', 'not Norway but']);
    expect(where('outside Leeds in the UK')).toEqual(['UK', 'outside Leeds']);
    expect(where('remote but Kiel')).toEqual(['Kiel', 'but']);
    expect(read('not in Norway, remote, UK')).toEqual({
      where: 'UK',
      isRemote: true,
      words: ['not', 'Norway'],
    });
    expect(read('not remote, UK')).toMatchObject({ where: 'UK', words: ['not', 'remote'] });
    for (const out of [
      ...['I don’t want', 'don’t want to work', 'not a', 'not fully', 'no', 'not looking for'],
      ...['not searching for', 'not interested in', 'not open to', 'don’t need', 'don’t show me'],
      ...['cannot work', 'dont want', 'doesnt want', 'didnt want', 'cant work', 'wont work'],
      ...['isnt', 'arent', 'havent', 'wouldnt want', 'shouldnt be'],
    ]) {
      expect(read(`${out} remote, UK`), out).toMatchObject({ where: 'UK', isRemote: false });
    }
    // Nor is what's ruled out a word that's already read.
    expect(where('without\nin the UK')).toEqual(['UK', 'without']);
    expect(where('not\n, Leeds or Kiel')).toEqual(['Leeds or Kiel', 'not']);
  });

  it('is where they’re going, and not from where', () => {
    expect(where('from Norway to the UK')).toEqual(['UK', 'to']);
    expect(where('from Leeds to Kiel')).toEqual(['Kiel', 'to']);
    expect(where('to Kiel from Leeds')).toEqual(['Kiel', 'to']);
    expect(where('to Kiel from Leeds, UK')).toEqual(['Kiel', 'to']);
    expect(where('from Leeds, UK to Kiel')).toEqual(['Kiel', 'to']);
    expect(where('from Norway or the UK to Kiel')).toEqual(['Kiel', 'to']);
    expect(where('from Norway, to Kiel')).toEqual(['Kiel', 'to']);
    expect(where('from Norway cook to Kiel')).toEqual(['Norway or Kiel', 'cook to']);
    expect(where('from Norway cook in Kiel to Leeds')[0]).toBe('Norway or Kiel or Leeds');
    expect(where('from Norway cook from Leeds to Kiel')).toEqual(['Norway or Kiel', 'cook to']);
    expect(where('Kiel pursers from Leeds')).toEqual(['Kiel or Leeds', 'pursers']);
    expect(where('from Leeds, Kiel and Norway to the UK')).toEqual(['UK', 'to']);
    // While the other's still to be typed, it's all there is.
    expect(where('from Leeds to')).toEqual(['Leeds', 'to']);
    expect(where('Leeds to Kiel')).toEqual(['Leeds or Kiel', 'to']);
    expect(where('purser from Leeds')).toEqual(['Leeds', 'purser']);
  });

  it('isn’t where they are, if they name another', () => {
    for (const here of [
      ...['I’m in', "I'm in", 'Im in', 'I am in', 'i live in', 'I’m currently in', 'I’m now in'],
      ...['I’m based in', 'I am currently living in', 'I’m located near', 'I’m\nin'],
      ...['I’m from', 'I am originally from'],
    ]) {
      expect(where(`${here} Leeds, UK, purser in Kiel`)[0], here).toBe('Kiel');
      expect(where(`purser in Kiel, ${here} Leeds, UK`)[0], here).toBe('Kiel');
      expect(where(`${here} Leeds, UK`)[0], here).toBe('Leeds, UK');
      // The country they'd work from, of a remote job.
      expect(read(`${here} Norway, remote`), here).toMatchObject({ isRemote: true, from: 'NO' });
      expect(read(`remote, ${here} Leeds, UK`), here).toMatchObject({ from: 'GB' });
    }
    expect(read('I’m in Leeds, UK, remote')).not.toHaveProperty('where');
    expect(read('I’m in Kiel, remote')).toMatchObject({ where: 'Kiel', isRemote: true });
    expect(read('I’m in Kiel, remote from Norway')).toEqual({
      isRemote: true,
      from: 'NO',
      words: ['I’m'],
    });
    expect(where('I’m in love, Leeds or Kiel')[0]).toBe('Leeds or Kiel');
    expect(read('I’m in Leeds, UK and remote')).toMatchObject({ isRemote: true, from: 'GB' });
    expect(read('living in Norway and remote work')).toMatchObject({ isRemote: true, from: 'NO' });
    // "Living" by itself is said of them at the start of a part, and else it's what they want.
    for (const sentence of [
      ...['living in Leeds, pursers in Kiel', 'Residing in Leeds; pursers in Kiel'],
      ...['pursers in Kiel, living in Leeds', 'pursers in Kiel; living in Leeds'],
      ...['pursers in Kiel and living in Leeds', 'purser currently living in Leeds, work in Kiel'],
      'purser now living in Leeds, work in Kiel',
    ]) {
      expect(where(sentence)[0], sentence).toBe('Kiel');
    }
    for (const sentence of [
      ...['interested in living in Leeds or Kiel', 'open to living in Leeds or Kiel'],
      ...['assisted living in Leeds or Kiel', 'working and living in Leeds or Kiel'],
    ]) {
      expect(where(sentence)[0], sentence).toBe('Leeds or Kiel');
    }
    expect(read('I’m in Norway, UK remote')).toMatchObject({ where: 'UK', from: 'NO' });
    expect(read('I’m in Norway, remote UK')).toMatchObject({ where: 'UK', from: 'NO' });
  });

  it('isn’t where they are as a town no listed job is in, before its country', () => {
    expect(where('I’m in Pellmoor, Norway, pursers in the UK')).toEqual(['UK', 'I’m pursers']);
    expect(where('I’m from Upper Pellmoor, Norway to Leeds')[0]).toBe('Leeds');
    expect(where('from Pellmoor, Norway to Leeds')).toEqual(['Leeds', 'to']);
    expect(read('I live in Pellmoor, Norway, remote')).toMatchObject({ from: 'NO' });
    expect(where('I’m in Pellmoor, Norway')).toEqual(['Norway', 'I’m']);
    // Its words stay where that's where they look.
    expect(where('pursers from Pellmoor, Norway')).toEqual(['Norway', 'pursers Pellmoor']);
    expect(where('not in Pellmoor, Norway')).toEqual([undefined, 'not Pellmoor Norway']);
    // A name has a capital and small letters, and a comma after it.
    expect(where('I’m in IT, Norway or UK')[0]).toBe('Norway or UK');
    expect(where('I’m in shipping, Norway or UK')[0]).toBe('Norway or UK');
    expect(where('I’m in Pellmoor Norway or UK')[0]).toBe('Norway or UK');
    expect(where('I’m in Pellmoor, Leeds or Kiel')[0]).toBe('Leeds or Kiel');
    // It's after "in" or "from", or the words are a title's.
    expect(where('Harbour Pilot Kiel, Germany')).toEqual(['Kiel, Germany', 'Harbour Pilot']);
    expect(where('Purser In Kiel, Germany')).toEqual(['Kiel, Germany', 'Purser']);
    expect(where('Pellmoor Purser, Norway')).toEqual(['Norway', 'Pellmoor Purser']);
    expect(read('Purser Remote, UK')).toEqual({ where: 'UK', isRemote: true, words: ['Purser'] });
  });

  it('isn’t where they do their job, if they look in another', () => {
    for (const sentence of [
      'I’m a purser in Leeds, looking for work in Kiel',
      'I am an old cook in Leeds, UK looking for Kiel jobs',
      "I'm a\npurser based in Leeds and want jobs in Kiel",
      'I’m a\nin Leeds, find me work in Kiel',
      'ahoy, I’m a network purser in Leeds and want a job in Kiel',
      'I’m a purser in Pellmoor, Norway looking for work in Kiel',
      'Im a purser from Leeds or the UK, find me work in Kiel',
    ]) {
      expect(where(sentence)[0], sentence).toBe('Kiel');
    }
    for (const sentence of [
      'work in Kiel, I’m a purser in Leeds',
      'Kiel pursers. I am a purser from Leeds, UK',
      'remote or Kiel pursers. I’m an old cook in Pellmoor, Norway',
    ]) {
      expect(where(sentence)[0]?.replace('remote or ', ''), sentence).toBe('Kiel');
    }
    expect(read('remote work, I’m a purser in Norway')).toMatchObject({ from: 'NO' });
    expect(where('I’m in Leeds and I’m a purser in Kiel')[0]).toBe('Kiel');
    expect(read('I’m a purser in Norway looking for remote work')).toMatchObject({ from: 'NO' });
    // With only a comma or an "or" between them, they're both where they look.
    expect(where('I’m a purser in Leeds or Kiel')[0]).toBe('Leeds or Kiel');
    expect(where('I’m a purser in Leeds, Kiel')[0]).toBe('Leeds or Kiel');
    expect(where('I’m a purser in Leeds')[0]).toBe('Leeds');
    // Nor is it where the jobs are.
    for (const job of [
      ...['job', 'jobs', 'role', 'roles', 'work', 'looking', 'interested', 'want', 'wanting'],
      ...['position', 'positions', 'opening', 'openings', 'internship', 'internships', 'open'],
      ...['apprenticeship', 'traineeships', 'searching', 'seeking', 'hunting', 'hoping'],
      ...['applying', 'considering', 'person for a ship', 'hand to sail'],
    ]) {
      const sentence = `I’m a purser, a ${job} in Leeds with a ship in Kiel`;
      expect(where(sentence.replace(',', ''))[0], job).toBe('Leeds or Kiel');
    }
    expect(where('I’m a purser after ships in Leeds with crews in Kiel')[0]).toBe('Leeds or Kiel');
    expect(where('I’m a purser, ships in Leeds with crews in Kiel')[0]).toBe('Leeds or Kiel');
    expect(where('ahoy, I’m purser in Leeds with crews in Kiel')[0]).toBe('Leeds or Kiel');
    for (const first of ['a purser', 'a purser and vet', 'a purser from 1998', 'a purser at 50%']) {
      const sentence = `I’m ${first}. Ships in Leeds with crews in Kiel`;
      expect(where(sentence)[0], first).toBe('Leeds or Kiel');
    }
    expect(where('Kiel, I’m looking in Leeds')[0]).toBe('Kiel or Leeds');
    expect(where('I’m a UK purser in Kiel')[0]).toBe('UK or Kiel');
    // Both of two are, where they've said where they look.
    expect(where('pursers in Norway, I’m a cook in Leeds or in Kiel')[0]).toBe('Norway');
    expect(read('I’m in Norway, remote in Germany')).toMatchObject({ where: 'Germany' });
    expect(read('I’m in Norway, Kiel or remote')).toMatchObject({ where: 'Kiel or remote' });
    // Said of nobody, it's where the jobs are.
    expect(where('pursers based in Leeds or in Kiel')[0]).toBe('Leeds or Kiel');
    expect(where('I’m in Norway, UK')[0]).toBe('UK');
    expect(where('I’m in Leeds or UK')[0]).toBe('Leeds or UK');
    expect(where('Kim in Leeds or Kiel')[0]).toBe('Leeds or Kiel');
  });

  it('isn’t what their papers are of', () => {
    for (const papers of [
      ...['UK citizen', 'UK citizenship', 'UK passport', 'UK passport holder', 'EU Citizen'],
    ]) {
      for (const sentence of [`I have ${papers}, jobs in Kiel`, `jobs in Kiel with ${papers}`]) {
        expect(where(sentence)[0], sentence).toBe('Kiel');
        expect(where(sentence)[1], sentence).not.toMatch(/citizen|passport|holder/i);
      }
    }
    expect(where('US and UK citizen, jobs in Kiel')[0]).toBe('Kiel');
    expect(where('US or EU passport holder looking in Kiel')[0]).toBe('Kiel');
    expect(where('jobs in Kiel, UK citizen')[0]).toBe('Kiel');
    expect(where('Kiel, UK citizen')[0]).toBe('Kiel');
    for (const papers of ['US, UK and EU citizen', 'US/UK passport', 'US / UK / EU Citizens']) {
      expect(where(`${papers}, jobs in Kiel`), papers).toEqual(['Kiel', 'jobs']);
      expect(where(`jobs in Norway or Kiel. ${papers}`)[0], papers).toBe('Norway or Kiel');
    }
    expect(where('no US/UK citizens. Kiel')[0]).toBe('Kiel');
    // One they aren't rules out nothing after it.
    for (const none of [
      ...['not a US citizen', 'no EU passport', 'not a citizen of the US'],
      'not a national of the US or Norway',
    ]) {
      expect(where(`${none}, Leeds or Kiel`)[0], none).toBe('Leeds or Kiel');
    }
    // Only a country's slash is of two.
    expect(read('purser/US citizen, Kiel').words).toEqual(['purser']);
    expect(read('remote/US citizen')).toMatchObject({ isRemote: true, from: 'US', words: [] });
  });

  it('isn’t what they’re a citizen of, said the other way round', () => {
    for (const papers of [
      ...[
        'citizen of the US',
        'citizens of Norway',
        'citizenship of the US',
        'passport from Norway',
      ],
      ...['passports of Norway', 'national of the US', 'nationals of Norway', 'resident of Leeds'],
      ...['residents of Norway', 'citizen of the US and Norway', 'national of Norway or the UK'],
    ]) {
      expect(where(`${papers}, jobs in Kiel`), papers).toEqual(['Kiel', 'jobs']);
      expect(where(`jobs in Kiel or Germany, ${papers}`)[0], papers).toBe('Kiel or Germany');
    }
    expect(where('citizen of Norway and in Kiel')[0]).toBe('Kiel');
    // With what a town is in, one that listed jobs are in or not.
    expect(where('resident of Leeds wants UK pursers')[0]).toBe('UK');
    expect(where('resident of Leeds in the UK, pursers in Kiel')).toEqual(['Kiel', 'pursers']);
    for (const home of [
      'Leeds, UK',
      'Pellmoor, Norway',
      'St Inkwell, MO',
      'Leeds, UK and Norway',
    ]) {
      expect(where(`resident of ${home}, pursers in Kiel`), home).toEqual(['Kiel', 'pursers']);
    }
    expect(read('resident of Leeds, UK and remote')).toMatchObject({ isRemote: true, from: 'GB' });
    expect(read('resident of Pellmoor, Norway, remote')).toMatchObject({ from: 'NO' });
    expect(where('citizen of Norway, Kiel or Leeds')[0]).toBe('Kiel or Leeds');
    for (const sentence of ['citizen of Norway, remote', 'remote and a citizen of Norway']) {
      expect(read(sentence), sentence).toMatchObject({ isRemote: true, from: 'NO' });
    }
    expect(read('citizen of Norway and remote')).toMatchObject({ isRemote: true, from: 'NO' });
    // Beside a place with nothing between, it's still the one after "of" that they're from.
    expect(where('jobs in Kiel citizen of Norway')[0]).toBe('Kiel');
    expect(where('Kiel passport from Norway')[0]).toBe('Kiel');
    // One of a list before it is where they look.
    expect(where('pursers, Germany and citizen of Norway')[0]).toBe('Germany');
    // A town is known there by its start, as after "in".
    expect(where('resident of Harbour, jobs in Kiel')).toEqual(['Kiel', 'jobs']);
    expect(where('citizen developer Norway')).toEqual(['Norway', 'citizen developer']);
    // They start a title too.
    for (const role of [
      'citizen developer',
      'resident engineer',
      'passport officer',
      'citizen of',
    ]) {
      expect(where(`${role} in Kiel`), role).toEqual(['Kiel', role]);
    }
  });

  it('keeps where they look, joined to what they’re a citizen of', () => {
    for (const place of ['Kiel', 'Kiel or Leeds', 'Germany or Norway', 'Norway']) {
      expect(where(`jobs in ${place} and UK citizen`)[0], place).toBe(place);
      expect(where(`UK citizen and jobs in ${place}`)[0], place).toBe(place);
    }
    expect(where('jobs in Kiel, US and UK citizen')[0]).toBe('Kiel');
    expect(where('Kiel or remote and UK citizen')[0]).toBe('Kiel or remote');
    expect(where('Kiel or remote, US and UK citizen')[0]).toBe('Kiel or remote');
    expect(where('pursers, Germany or Norway and UK citizen')[0]).toBe('Germany or Norway');
    expect(where('pursers, Norway. US and UK citizen')[0]).toBe('Norway');
    expect(where('pursers, Norway, UK citizen')[0]).toBe('Norway');
  });

  it('takes remote work to be done from the country they’re a citizen of', () => {
    for (const sentence of [
      'I’m a UK and EU citizen, remote',
      ...['remote, UK citizen', 'remote and UK citizen', 'UK citizen and remote'],
      'UK/US citizen and fully remote',
    ]) {
      const { where: place, isRemote, from } = read(sentence);
      expect([place, isRemote, from], sentence).toEqual([undefined, true, 'GB']);
    }
    // But not where they look in another one.
    for (const sentence of [
      ...['UK citizen, remote jobs in Norway', 'remote in Norway, UK citizen'],
      'US and UK citizen, remote in Norway',
      'resident of Leeds, UK citizen, remote in Norway',
    ]) {
      const { where: place, isRemote, from } = read(sentence);
      expect([place, isRemote, from], sentence).toEqual(['Norway', true, undefined]);
    }
    // Where they live, or would work from, comes before what they're a citizen of.
    for (const sentence of [
      ...['UK citizen, resident of Norway, remote', 'resident of Norway, UK citizen, remote'],
      ...['citizen of the UK and resident of Norway, remote'],
      ...['residents of Norway and citizens of the UK, remote'],
      'citizens of the UK and residents of Norway, remote',
      ...['UK citizen living in Norway, remote', 'UK citizen residing in Norway, remote'],
      ...['I’m in Norway, UK citizen, remote'],
      ...['UK citizen, remote from Norway', 'remote from Norway, UK citizen'],
      'remote from Norway, US and UK citizen',
    ]) {
      const { where: place, isRemote, from } = read(sentence);
      expect([place, isRemote, from], sentence).toEqual([undefined, true, 'NO']);
    }
    // Nor is where a citizen's from where they look, but it is of jobs for some.
    for (const sentence of [
      ...['I’m a UK citizen from Leeds looking in Kiel', 'UK citizen from Norway. Kiel'],
      ...['I’m a UK citizen based in Leeds, pursers in Kiel', 'UK citizen located in Leeds, Kiel'],
      ...['UK passport holder residing in Leeds, Kiel', 'UK citizens now based in Leeds, Kiel'],
      'UK citizen currently based in Leeds, Kiel',
      ...['US passport holder in Leeds, looking in Kiel', 'UK citizen in Leeds. Work in Kiel'],
    ]) {
      expect(where(sentence)[0], sentence).toBe('Kiel');
    }
    expect(where('UK citizen from Leeds')[0]).toBe('Leeds');
    expect(where('UK citizen in Leeds or Kiel')[0]).toBe('Leeds or Kiel');
    expect(read('UK citizen in Norway, remote')).toMatchObject({ where: 'Norway' });
    expect(where('pursers for UK citizens in Leeds, cooks in Kiel')[0]).toBe('Leeds or Kiel');
    expect(where('pursers for UK citizens')).toEqual(['UK', 'pursers for']);
    expect(where('UK holder')).toEqual(['UK', 'holder']);
    expect(where('no UK citizens. Kiel')).toEqual(['Kiel', 'no UK']);
    expect(where('passport officer in Kiel')).toEqual(['Kiel', 'passport officer']);
  });

  it('takes where a citizen lives before what they’re a citizen of', () => {
    // Said by itself, a town with no country is where they look.
    for (const sentence of ['UK citizen living in Kiel', 'EU citizen, based in Kiel']) {
      expect(where(sentence)[0], sentence).toBe('Kiel');
    }
    for (const sentence of [
      ...['UK citizen based in Kiel, remote', 'UK citizen, I’m in Kiel, remote pursers'],
      ...['remote, UK citizen living in Kiel', 'citizen of the UK living in Kiel, remote'],
    ]) {
      const { where: place, isRemote, from } = read(sentence);
      expect([place, isRemote, from], sentence).toEqual(['Kiel', true, undefined]);
    }
    // With what they're a citizen of between, or a comma, or after where they look.
    for (const lives of [
      ...['citizen of the UK living in', 'citizens of the United Kingdom based in'],
      ...['national of Norway residing in', 'UK citizen, based in', 'UK citizen, living in'],
      ...['citizen of the UK, now located in', 'UK citizen, currently in', 'UK citizen, now in'],
      ...['UK citizen from', 'citizen of the UK from', 'national of the UK in'],
    ]) {
      expect(where(`${lives} Leeds, pursers in Kiel`)[0], lives).toBe('Kiel');
      expect(where(`pursers in Kiel, ${lives} Norway`)[0], lives).toBe('Kiel');
    }
    expect(read('citizen of the UK living in Norway, remote')).toMatchObject({ from: 'NO' });
    expect(read('UK citizen, currently in Norway, remote')).toMatchObject({ from: 'NO' });
    expect(read('national of the UK residing in Norway, remote')).toMatchObject({ from: 'NO' });
    expect(where('citizen of the United Kingdom from Leeds, pursers in Kiel')[0]).toBe('Kiel');
    // With two countries they're a citizen of.
    expect(where('living in Kiel. US and UK citizen')[0]).toBe('Kiel');
    expect(where('US and UK citizen in the UK')[0]).toBe('UK');
    // Who a job's for isn't where it is, and others are based where they look.
    expect(where('citizen of the UK interested in living in Kiel or Leeds')[0]).toBe(
      'Kiel or Leeds',
    );
    expect(where('pursers, based in Leeds or Kiel')[0]).toBe('Leeds or Kiel');
    expect(where('UK citizen, looking in Leeds or Kiel')[0]).toBe('Leeds or Kiel');
  });

  it('is told from an employer, and from where a citizen looks', () => {
    for (const [sentence, place] of [
      ['jobs in Leeds or at a multinational based in Kiel', 'Leeds or Kiel'],
      ['multinational based in Kiel, startups in Leeds', 'Kiel or Leeds'],
      ['multinational in Kiel, startups in Leeds', 'Kiel or Leeds'],
    ] as const) {
      expect(where(sentence)[0], sentence).toBe(place);
    }
    for (const looking of [
      ...['job', 'jobs', 'role', 'roles', 'work', 'working', 'looking', 'searching', 'seeking'],
      ...['interested', 'open', 'wanting'],
    ]) {
      for (const sentence of [
        `jobs in Kiel, citizen of Norway ${looking} in Leeds`,
        `citizen of Norway ${looking} based in Kiel, startups in Leeds`,
      ]) {
        expect(where(sentence)[0], sentence).toBe('Kiel or Leeds');
      }
    }
    // A name can start as one of those does.
    expect(where('citizen of Port Workington in Leeds, jobs in Kiel')[0]).toBe('Kiel');
  });

  it('is either of two towns with an “or” between, unless another is named', () => {
    for (const lives of [
      ...['living in', 'I’m in', 'UK citizen, based in', 'UK citizen, currently in'],
      ...['remote, UK citizen in', 'citizen of the UK living in'],
    ]) {
      expect(where(`${lives} Kiel or Leeds`)[0], lives).toBe('Kiel or Leeds');
      expect(where(`${lives} Kiel, Leeds or Bergen`)[0], lives).toBe('Leeds or Bergen');
    }
    expect(where('I’m in Leeds, UK or Kiel')[0]).toBe('Leeds, UK or Kiel');
    expect(where('I’m in Leeds, UK or Kiel, jobs in Bergen')[0]).toBe('Bergen');
    // Said after where they look, both are where they are, or are leaving.
    for (const [sentence, place] of [
      ['jobs in Bergen, I’m in Kiel or Leeds', 'Bergen'],
      ['jobs in Bergen, I’m a purser in Kiel or Leeds', 'Bergen'],
      ['jobs in Bergen, I’m in Kiel, Germany or Leeds', 'Bergen'],
      ['moving to Leeds from Bergen or Kiel', 'Leeds'],
      ['moving to Leeds from Bergen or from Kiel', 'Leeds'],
      ['to the UK from Norway or Sweden', 'UK'],
      ['jobs in Bergen, I’m in Kiel or remote', 'Bergen or remote'],
    ] as const) {
      expect(where(sentence)[0], sentence).toBe(place);
    }
    // Each could have a "from" of its own.
    expect(where('jobs from Kiel or from Leeds')[0]).toBe('Kiel or Leeds');
    expect(where('jobs in Kiel or from Leeds')[0]).toBe('Kiel or Leeds');
    // An "and" after where they live is where they look.
    expect(where('I’m in Kiel and Leeds')[0]).toBe('Leeds');
    expect(where('citizen of Norway or the UK, jobs in Kiel')[0]).toBe('Kiel');
  });

  it('keeps where they live beside an “or”, and where they’d like to', () => {
    for (const [sentence, place] of [
      ['living in Kiel or remote', 'Kiel or remote'],
      ['I’m in Leeds, UK or remote', 'Leeds, UK or remote'],
      ['I’m in Norway or remote', 'Norway or remote'],
      ['I’m in Kiel, remote or Leeds', 'remote or Leeds'],
      ['interested in relocating and living in Leeds or Kiel', 'Leeds or Kiel'],
    ] as const) {
      expect(read(sentence), sentence).toMatchObject({ where: place, isRemote: false });
    }
    // What they're a citizen of is no place to look, so an "or" beside it joins nothing.
    expect(read('UK citizen or remote')).toMatchObject({ isRemote: true, from: 'GB' });
    for (const and of ['and', '&']) {
      const { where: place, isRemote, from } = read(`I’m in Leeds, UK ${and} remote`);
      expect([place, isRemote, from], and).toEqual([undefined, true, 'GB']);
    }
    expect(where('pursers in Kiel and living in Leeds')[0]).toBe('Kiel');
  });

  it('ends with its sentence', () => {
    for (const first of [
      'I’m a purser in Leeds',
      'I’m a purser in the UK',
      'I’m a purser in Leeds, UK',
    ]) {
      for (const end of ['.', '!', '?', ' ;', '...']) {
        expect(where(`${first}${end} Kiel please`)[0], first + end).toBe('Kiel');
      }
    }
    expect(where('at least 3. Kiel. Leeds')).toEqual(['Kiel or Leeds', 'at least 3']);
    // Unless the next one goes on with an "or".
    for (const more of ['. Or remote', '; or remote', '. And remote']) {
      expect(read(`purser in Kiel${more}`), more).toEqual({
        where: 'Kiel or remote',
        isRemote: false,
        words: ['purser'],
      });
    }
    expect(where('not in Kiel. Or Leeds')[0]).toBeUndefined();
    expect(where('not working. Or looking in Leeds')[0]).toBe('Leeds');
    expect(where('not 100%. Kiel')[0]).toBe('Kiel');
    expect(where('not 3. Kiel')[0]).toBe('Kiel');
    // But not at a short word's stop: "St. Louis".
    expect(where('purser in St. Inkwell, MO')).toEqual(['St Inkwell, MO', 'purser']);
  });

  it('are side by side with a “maybe” between them', () => {
    for (const word of ['maybe', 'perhaps', 'possibly', 'even', 'also', 'ideally', 'preferably']) {
      expect(where(`Kiel or ${word} Norway`), word).toEqual(['Kiel or Norway', word]);
      expect(where(`Kiel or ${word} Germany`), word).toEqual(['Kiel or Germany', word]);
    }
    expect(where('maybe Kiel')).toEqual(['Kiel', 'maybe']);
    expect(where('Kiel, even keel fitter in Leeds')[0]).toBe('Kiel or Leeds');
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
    expect(where('Kiel la purser')).toEqual(['Kiel', 'la purser']);
    // After "in" or a comma it's likelier to be one.
    expect(where('in ny')).toEqual(['NY', '']);
    expect(where('pilot in ka')).toEqual(['KA', 'pilot']);
    expect(where('pilot in pa')).toEqual(['PA', 'pilot']);
    // Of two letters that are in more titles only a state's are, and none is the start of one.
    expect(where('pilot in ke')).toEqual([undefined, 'pilot ke']);
    expect(where('pilot in hr')).toEqual([undefined, 'pilot hr']);
    expect(where('purser, ny')).toEqual(['NY', 'purser']);
  });

  it('knows the US from the people asking, and “Global” from the start of a title', () => {
    expect(where('pursers us')).toEqual(['US', 'pursers']);
    expect(where('jobs for us')).toEqual([undefined, 'jobs for us']);
    expect(where('work with us')).toEqual([undefined, 'work with us']);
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
    expect(read('Kiel, remote or Leeds')).toMatchObject({ where: 'Kiel or remote or Leeds' });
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
    // A town's is its country's: "Leeds" alone doesn't say.
    expect(read('remote from Leeds, UK')).toEqual({ isRemote: true, from: 'GB', words: [] });
    expect(read('remote from Leeds or UK')).toMatchObject({ where: 'Leeds or UK' });
    // However many it's in, and "Georgia" is a state by what it's in.
    for (const [one, from] of [
      ['Leeds, England, UK', 'GB'],
      ['Georgia, USA', 'US'],
      ['Georgia', 'GE'],
    ] as const) {
      expect(read(`remote from ${one}`), one).toEqual({ isRemote: true, from, words: [] });
      expect(read(`I’m in ${one}, remote`), one).toMatchObject({ isRemote: true, from });
      const words = ['purser'];
      expect(read(`purser from ${one}, remote`), one).toEqual({ isRemote: true, from, words });
    }
    // A town's own country says which "Georgia" it's in.
    for (const [one, from] of [
      ['Peachquay, Georgia', 'US'],
      ['Saltwell, Georgia', 'GE'],
    ] as const) {
      expect(read(`remote from ${one}`), one).toEqual({ isRemote: true, from, words: [] });
      expect(read(`I’m in ${one}, remote`), one).toMatchObject({ isRemote: true, from });
    }
    // One with a US town's name is itself, though a place said apart from it is in the US.
    for (const said of [
      ...['jobs in the US, I’m in Lebanon, remote', 'US citizen living in Lebanon, remote'],
      ...['remote jobs in Peachquay, I’m in Lebanon', 'remote jobs in the US from Lebanon'],
      ...['remote jobs in Peachquay from Lebanon', 'remote jobs in Peachquay, from Lebanon'],
      'purser from Peachquay now living in Lebanon, remote',
    ]) {
      expect(read(said), said).toMatchObject({ isRemote: true, from: 'LB' });
    }
    // Georgia is a state by its own name too, so the US said with it is the country it's in.
    for (const [said, from] of [
      ['US citizen living in Georgia, remote', 'US'],
      ['remote jobs in the US, I live in Georgia', 'US'],
      ['I live in Georgia, remote jobs in the US', 'US'],
      ['UK citizen living in Georgia, remote', 'GE'],
      ['US citizen living in Saltwell, Georgia, remote', 'GE'],
      ['remote jobs in Peachquay, I live in Georgia', 'GE'],
      // Nor is Scotland, or a country said with it, moved by a US town with its name.
      ['US citizen living in Scotland, remote', 'GB'],
      ['remote jobs in the US, I’m in Scotland', 'GB'],
      ['remote jobs in Lebanon, I live in Georgia', 'GE'],
    ] as const) {
      expect(read(said), said).toMatchObject({ isRemote: true, from });
    }
    for (const list of ['Leeds, England, UK or Norway', 'Norway or Leeds, England, UK']) {
      expect(read(`remote from ${list}`)).toEqual({ where: list, isRemote: true, words: [] });
    }
    expect(read('remote from Europe')).toMatchObject({ where: 'Europe', isRemote: true });
    for (const list of ['Norway or Germany', 'Norway, Germany', 'Norway, Germany or UK']) {
      const names = list.replace(', ', ' or ');
      expect(read(`remote from ${list}`)).toEqual({ where: names, isRemote: true, words: [] });
    }
    const lists = ['Norway or from Germany', 'Norway, UK and from Germany', 'Norway, from Germany'];
    for (const list of lists) {
      const names = list.replaceAll(/,? (?:(?:or|and) )?from |, /g, ' or ');
      expect(read(`remote from ${list}`)).toEqual({ where: names, isRemote: true, words: [] });
    }
    // A town with its country is one of them.
    for (const list of [
      'Norway or from Leeds, UK',
      'Leeds, UK or from Norway',
      'Leeds or from UK',
    ]) {
      const where = list.replace(' or from ', ' or ');
      expect(read(`remote from ${list}`)).toEqual({ where, isRemote: true, words: [] });
    }
    // Where they are, said elsewhere, is where they'd work from, and the list is where they look.
    for (const list of ['Germany or UK', 'Germany or from UK', 'Germany, from Leeds, UK']) {
      const where = list.replace(/,? (?:or )?(?:from )?(?=UK|Leeds)/, ' or ');
      for (const said of [
        `I’m in Norway, remote from ${list}`,
        `remote from ${list}, I’m in Norway`,
      ]) {
        expect(read(said), said).toMatchObject({ where, isRemote: true, from: 'NO' });
      }
    }
    expect(read('I’m in Norway or the UK, remote')).toMatchObject({
      where: 'Norway or UK',
      isRemote: true,
    });
    expect(read('remote, resident of US or EU')).toEqual({ isRemote: true, from: 'US', words: [] });
    // A place said apart from it makes no list of it.
    for (const said of [
      'remote jobs in Kiel for a purser from Norway',
      'remote from Norway for a ship in Kiel',
    ]) {
      expect(read(said), said).toMatchObject({ where: 'Kiel', isRemote: true, from: 'NO' });
    }
    expect(read('purser from Norway, remote')).toEqual({
      isRemote: true,
      from: 'NO',
      words: ['purser'],
    });
    expect(read('remote from the Nordics')).toMatchObject({ where: 'Nordics', isRemote: true });
    expect(read('remote from Texas')).toMatchObject({ where: 'Texas', isRemote: true });
    // By its whole name, "and" and all.
    expect(read('remote from Bosnia and Herzegovina')).toMatchObject({ from: 'BA' });
    expect(read('remote from Norway or purser')).toMatchObject({ from: 'NO' });
    expect(read('purser in Kiel, remote from Norway')).toMatchObject({ where: 'Kiel', from: 'NO' });
    // Of a job that isn't said to be remote, or could be anywhere, it's a place like any other.
    expect(read('jobs from Norway')).toEqual({ where: 'Norway', isRemote: false, words: ['jobs'] });
    expect(where('Kiel or remote from Norway')).toEqual(['Kiel or remote or Norway', '']);
    expect(where('Norway or remote from Norway')).toEqual(['Norway or remote', '']);
  });
});
