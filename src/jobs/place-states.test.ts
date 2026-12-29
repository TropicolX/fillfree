import { describe, expect, it } from 'vitest';
import { plainWords } from '../engine/fit';
import type { ListedJob } from '../job-board/listed';
import { Job } from './job';
import { placesAsked } from './place-asked';
import { inState } from './place-states';

/* A place asked for with its state, or a state alone, and which places employers write are there. */

/** Which of the places are in the state asked for, in the United States where nothing else is said. */
function found(where: string, places: readonly string[], countries: string[] | null = ['US']) {
  const asked = placesAsked(where).flatMap(({ inState: its }) => (its ? [inState(its)] : []));
  expect(asked.length, where).toBeGreaterThan(0);
  return places.filter((place) => {
    const kept = Job.parse({
      id: 'j1',
      createdAt: 1,
      updatedAt: 1,
      source: 'greenhouse',
      sourceId: 'northwind/1',
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      place,
      listing: 'https://job-boards.greenhouse.io/northwind/jobs/1',
    });
    const job: ListedJob =
      countries === null ? kept : { ...kept, said: { countries, regions: [], remote: false } };
    return asked.some((isThere) => isThere(job, plainWords(place)));
  });
}
/** That every one of the places is, or none of them. */
const all = (where: string, places: readonly string[], countries?: string[] | null) => {
  expect(found(where, places, countries), where).toEqual(places);
};
const none = (where: string, places: readonly string[], countries?: string[] | null) => {
  expect(found(where, places, countries), where).toEqual([]);
};

describe('a town asked for with its state', () => {
  it('is found where the state is written another way, or isn’t said', () => {
    const places = [
      'Kelpwick, NV',
      'Kelpwick, Nevada',
      'Kelpwick, Nevada State',
      'Kelpwick NV',
      'Kelpwick N.V.',
      'Kelpwick Nevada',
      'Kelpwick',
      'Kelpwick, United States',
      'Kelpwick, NV, United States',
      'Kelpwick, NV 89501',
      'Kelpwick, NV US',
      'Kelpwick, NV Office',
      'Kelpwick NV 89501-1234, USA',
      'Kelpwick (NV)',
      'Kelpwick [Nevada]',
      'Kelpwick: NV',
      'Kelpwick - Nevada',
      'Kelpwick, N.V.',
      'Kelpwick-NV',
      'NV-Kelpwick',
      'US-NV-Kelpwick',
      'US - NV - Kelpwick',
      'United States, Nevada, Kelpwick',
      'Kelpwick Office',
      'Remote; Kelpwick',
      'Kelpwick NV US',
      'Kelpwick Nevada USA',
      'Kelpwick NV Office',
      'Kelpwick Nevada Office, United States',
      'US-Nevada-Kelpwick',
      'Nevada-Kelpwick',
      'US > Nevada > Kelpwick',
    ];
    for (const where of [
      'Kelpwick, NV',
      'kelpwick, nv',
      'kelpwick nv',
      'Kelpwick, Nevada',
      'Kelpwick, Nevada, USA',
      'Kelpwick, NV, United States',
      'Kelpwick, NV 89501',
      'Kelpwick, NV 89501-1234',
      'Kelpwick, Nevada State',
      'in Kelpwick, NV',
    ]) {
      all(where, places);
    }
  });

  it('is no town of the same name in another state or country', () => {
    const places = [
      'Kelpwick, UT',
      'Kelpwick, Utah',
      'Kelpwick UT',
      'Kelpwick U.T.',
      'Kelpwick Utah',
      'Kelpwick North Carolina',
      'Kelpwick-UT',
      'UT-Kelpwick',
      'US-UT-Kelpwick',
      'US - Utah - Kelpwick',
      'Utah, Kelpwick',
      'Kelpwick UT 84401',
      'Kelpwick, UT 84401',
      'Kelpwick, UT 84401-1234',
      'Kelpwick OR 97701',
      'Kelpwick OR United States',
      'UT: Kelpwick',
      'UT (Kelpwick)',
      'UT [Kelpwick]',
      'UT - Kelpwick',
      'UT – Kelpwick',
      'UT > Kelpwick',
      'Kelpwick UT 84401-1234, USA',
      'Kelpwick (UT)',
      'Kelpwick, UT US',
      'Kelpwick, UT Office',
      'Kelpwick, U.T. Office',
      'Kelpwick, UT; Ogden, NV',
      'Kelpwick, UT, Ogden, NV',
      'Kelpwick, UT | Ogden, NV',
      'Kelpwick, UT / Ogden, NV',
      'Kelpwick, UT\nOgden, NV',
      'Kelpwick, UT • Ogden, NV',
      'Kelpwick, UT or Ogden, NV',
      'Kelpwick, UT and Ogden, NV',
      'Kelpwick, UT · Ogden, NV',
      'Kelpwick UT US',
      'Kelpwick Utah USA',
      'Kelpwick UT Office',
      'Kelpwick U.T. Office',
      'Kelpwick Utah Office',
      'Kelpwick, Utah Office',
      'US-Utah-Kelpwick',
      'US > Utah > Kelpwick',
      'Kelpwick North Carolina Office',
      'Kelpwickton',
      'Ogden, NV',
    ];
    none('Kelpwick, NV', places);
    none('Kelpwick, NV', ['Kelpwick, Norway', 'Kelpwick Norway'], ['US', 'NO']);
    none('Kelpwick, NV', ['Kelpwick', 'Kelpwick, Norway'], ['NO']);
    none('Kelpwick, NV', ['Kelpwick, Norway; Ogden, UT'], ['US', 'NO']);
    none('Kelpwick, NV', ['Kelpwick Prince Edward Island'], ['US', 'CA']);
    // Which country it's in isn't known.
    none('Kelpwick, NV', ['Kelpwick'], []);
    none('Kelpwick, NV', ['Kelpwick'], null);
    all('Kelpwick, NV', ['Kelpwick, Nevada'], null);
  });

  it('is found in one of several places, each with its own state and country', () => {
    all('Kelpwick, NV', [
      'Ogden, UT; Kelpwick, NV',
      'Ogden, UT, Kelpwick, Nevada',
      'Ogden, UT, Kelpwick',
      'Ogden UT, Kelpwick',
      'Ogden, Utah or Kelpwick',
      'Ogden, Utah and Kelpwick',
      'Ogden, UT / Kelpwick',
      'Ogden, UT | Kelpwick',
      'Ogden, UT • Kelpwick',
      'Ogden, UT · Kelpwick',
      'Ogden, UT\nKelpwick',
      'Kelpwick OR Ogden',
      'Kelpwick Or Ogden',
      'Kelpwick And Ogden',
      'Kelpwick CO-OP, NV',
      'Kelpwick | Oslo, Norway',
    ]);
    all('Reno, NV', ['Barrie, Canada, ON, Reno'], ['CA', 'US']);
  });

  it('isn’t in the state where it’s known to be in another', () => {
    none('Boise, NV', ['Boise', 'Boise Office', 'Boise, United States', 'Boise, ID']);
    none('NYC, NJ', ['New York City', 'NYC']);
    all('Boise, NV', ['Boise, Nevada']);
    all('Boise, ID', ['Boise', 'Boise, Idaho, United States']);
    // Of a code that's in two countries, either will do.
    all('Perth, WA', ['Perth', 'Perth, Western Australia'], ['AU']);
    all('Kelpwick, WA', ['Kelpwick', 'Kelpwick, Washington']);
    none('Perth, WA, Australia', ['Perth', 'Perth, Washington']);
    none('Perth, WA, Australia', ['Perth, Washington'], ['AU', 'US']);
  });

  it('is in the state that’s said last', () => {
    all('Kelpwick, OK', ['Kelpwick Texas, OK', 'Kelpwick, OK', 'Kelpwick TX OK']);
    none('Kelpwick, TX', ['Kelpwick Texas, OK', 'Kelpwick TX OK']);
  });

  it('is in no state for a town’s name that has one’s in it', () => {
    all('Kansas City, MO', ['Kansas City', 'Kansas City Office', 'Kansas City, Missouri']);
    none('Kansas City, MO', ['Kansas City, KS', 'Kansas City Kansas']);
    all('Port Washington, NY', ['Port Washington', 'Port Washington, New York']);
    all('Lebanon, NH', ['Lebanon', 'Lebanon Office, United States']);
  });

  it('isn’t another town with its name in it', () => {
    none('Bend, OR', ['South Bend', 'North Bend', 'South Bend Office', 'West Bend, United States']);
    none('York, PA', ['New York City', 'New York', 'East York', 'NYC, New York']);
    none('York, PA', ['New York City Office', 'NYC Office and New York']);
    none('Orleans, MA', ['New Orleans']);
    none('Springs, NY', ['Colorado Springs']);
    none('Salem, OR', ['Winston-Salem', 'Winston-Salem Office', 'Winston Salem Area']);
    none('Lake City, FL', ['Salt Lake City', 'Salt Lake City Office']);
    none('Cordova, TN', ['Rancho Cordova', 'Rancho Cordova HQ']);
    none('Mesa, AZ', ['Costa Mesa', 'La Mesa', 'Remote Costa Mesa']);
    none('Kelpwick, NV', [
      'Port Kelpwick',
      'New Kelpwick',
      'Fort Kelpwick',
      'Lake Kelpwick Campus',
      'Kelpwick Harbour',
      'Kelpwick Rd',
      'North Kelpwick',
    ]);
    all('Mesa, AZ', ['Mesa', 'East Mesa', 'Costa Mesa, Mesa Office, AZ', 'Greater Mesa Area']);
    all('San Francisco, California', [
      'San Francisco Bay Area',
      'SF Bay Area',
      'South San Francisco',
      'SF Hub',
    ]);
    all('New York, NY', ['New York', 'New York City Office']);
    all('Vienna, VA', ['Vienna', 'Vienna Office']);
    all('California', ['Bay Area', 'SF Bay Area Office', 'Bay Area, Denver, CO']);
    all('Reno, NV', ['Boise, Reno', 'Boise, Ogden and Reno', 'Reno, New Orleans']);
  });

  it('is the same town with an office’s words beside its name', () => {
    all('Kelpwick, NV', [
      'Kelpwick, New Harbour',
      'Kelpwick: Harbour Rd',
      'Kelpwick Offices',
      'Kelpwick Head Office',
      'Kelpwick Corporate HQ',
      'Kelpwick Headquarters',
      'Kelpwick Hub',
      'Kelpwick Campus',
      'Kelpwick Location',
      'Kelpwick Hybrid',
      'Kelpwick On-site',
      'Kelpwick Onsite',
      'Kelpwick-based',
      'Kelpwick Preferred',
      'Kelpwick only',
      'In-person Kelpwick',
      'Remote in Kelpwick',
      'Downtown Kelpwick',
      'Greater Kelpwick',
      'Kelpwick Metro Area',
      'Kelpwick Metropolitan Region',
      'US Kelpwick',
      'USA Kelpwick',
      'United States Kelpwick',
    ]);
    all('Kelpwick, ON', ['Kelpwick Canada'], ['CA']);
    all('Kelpwick, NSW', ['Kelpwick Australia'], ['AU']);
    all('Reno, NV', ['North Reno', 'South Reno', 'East Reno Office', 'West Reno']);
    all('St Kelp, NV', ['Saint Kelp Office', 'St. Kelp Hub']);
    all('Reno Harbour, NV', ['Reno, Harbour', 'Harbour Reno']);
    none('Reno Harbour, NV', ['Reno']);
  });

  it('is found in a name it shares with the town beside it', () => {
    all('Raleigh, NC', ['Raleigh-Durham', 'Raleigh Durham, United States', 'Raleigh-Durham Area']);
    all('Dallas, TX', ['Dallas-Fort Worth', 'Dallas-Ft. Worth Area']);
    all('Fort Worth, TX', ['Dallas-Fort Worth']);
    all('Minneapolis, MN', ['Minneapolis-St. Paul', 'Greater Minneapolis-Saint Paul Area']);
    all('Kitchener, ON', ['Kitchener-Waterloo'], ['CA']);
    all('North Carolina', ['Raleigh-Durham']);
  });

  it('is in its own state beside “New York”, which is a town there', () => {
    const lists = [
      'Austin, New York',
      'New York, Austin',
      'Boise, New York, Austin',
      'NYC, Austin',
    ];
    all('Austin, TX', lists);
    all('Texas', lists);
    all('New York, NY', lists);
    all('New York State', lists);
    all('Austin, TX', ['New York, Austin, TX', 'Austin, New York, NY', 'Austin Office, New York']);
    all('Austin, TX', ['OH, Austin', 'Ogden, UT, NY, Austin Hub']);
    // One that isn't known to be elsewhere is in the state.
    all('Albany, NY', ['Albany, New York', 'Albany, New York, Austin, TX', 'New York, Albany']);
    none('Albany, GA', ['Albany, New York', 'New York, Albany']);
    none('New York State', ['Boise, Kelpwick']);
  });

  it('is in the state that’s said before it, though a large town of that name is in another', () => {
    all('Austin, MN', [
      'US-MN-Austin',
      'US, MN, Austin',
      'United States, Minnesota, Austin Office',
      'MN - Austin',
      'MN – Austin',
      'MN-Austin',
      'MN: Austin',
      'MN (Austin)',
      'MN > Austin',
      'US-MN-Austin, Denver',
      'MN - Austin, Denver',
      'MN – Austin, Denver',
      'MN — Austin, Denver',
      'MN-Austin, Denver',
      'MN: Austin, Denver',
      'MN (Austin, Denver)',
      'MN [Austin, Denver]',
      'MN > Austin, Denver',
    ]);
    none('Austin, TX', ['US-MN-Austin', 'MN - Austin', 'MN (Austin)', 'US, MN, Austin']);
    // It's only the next one that is, and a comma alone can be between two of a list.
    all('Denver, CO', ['US-MN-Austin, Denver', 'MN, Denver', 'MN, Boise, Denver']);
    none('Austin, MN', ['MN, Austin', 'Ogden, UT, MN, Austin', 'New York - Austin']);
    all('Austin, TX', ['MN, Austin', 'Ogden, UT, MN, Austin', 'New York - Austin']);
    all('Boise, MN', ['US-MN-Boise, Kelpwick']);
    all('Kelpwick, MN', ['US-MN-Boise, Kelpwick']);
    all('Perth, WA, Australia', ['WA - Perth', 'WA, Perth'], ['AU', 'US']);
    none('Perth, WA, United States', ['WA - Perth', 'WA, Perth'], ['AU', 'US']);
  });

  it('is in its own country beside one that’s in a state of another', () => {
    const lists = [
      'Toronto, New York',
      'New York, Toronto',
      'Toronto, Chicago, IL',
      'Toronto / Chicago, IL',
      'Toronto Office, Chicago, IL',
    ];
    all('Toronto, ON', lists, ['CA', 'US']);
    all('Ontario', lists, ['CA', 'US']);
    none('Toronto, NY', lists, ['CA', 'US']);
    none('Toronto, IL', lists, ['CA', 'US']);
    all('Sydney, NSW', ['Sydney, New York'], ['AU', 'US']);
    // Where the job isn't in that country, or there's a large one in the state's own, it isn't there.
    all('Toronto, IL', ['Toronto, Chicago, IL'], ['US']);
    all('Richmond, VA', ['Richmond, Reston, VA', 'Richmond HQ, Reston, VA'], ['CA', 'US']);
    all('Vancouver, WA', ['Vancouver, Washington; Toronto, ON'], ['CA', 'US']);
  });

  it('is in its own state where the last of a list is in another', () => {
    const lists = ['Austin, Denver, CO', 'Austin, Boise, Denver, Colorado', 'Austin, Denver CO'];
    all('Austin, TX', [...lists, 'Austin, Kelpwick, CO', 'Austin HQ, Denver, CO']);
    all('Denver, CO', lists);
    none('Austin, CO', lists);
    all('Austin, TX', ['Austin, Kelpwick, WA'], ['US', 'AU']);
    all('Kelpwick, CO', ['Kelpwick, Denver, CO', 'Austin, Kelpwick, CO']);
    // The last one is where the place says, even with the name of one that's elsewhere.
    none('Austin, TX', ['Austin, MN', 'Downtown, Austin, MN', 'Austin MN']);
    all('Austin, MN', ['Austin, MN', 'Downtown, Austin, MN', 'Austin MN']);
    all('Reno, NV', ['Reno, Austin, MN / Pellworth, OH', 'Kelpwick / Reno, Austin, MN']);
  });

  it('is in the state that ends a list it’s in', () => {
    const lists = [
      'Kelpwick & Pellworth, OH',
      'Kelpwick and Pellworth, OH',
      'Kelpwick or Pellworth, Ohio',
      'Kelpwick/Pellworth, OH',
      'Kelpwick / Pellworth OH',
      'Kelpwick / Saltwell / Pellworth, OH',
      'Kelpwick / Remote / Pellworth, OH',
      'Kelpwick / Reno / Pellworth, OH',
    ];
    none('Kelpwick, NV', lists);
    all('Kelpwick, OH', lists);
    // One that's known to be in another isn't in that.
    all('Reno, NV', ['Reno & Pellworth, OH', 'Reno or Kelpwick, OH']);
    all('Reno, NV', ['Kelpwick, Reno / Pellworth, OH']);
    none('Reno, OH', ['Reno & Pellworth, OH']);
    // A state by itself is one of the places, and a list ends with the line it's on.
    all('Kelpwick, NV', [
      'Kelpwick & OH',
      'Kelpwick or Ohio',
      'Kelpwick; Pellworth, OH',
      'Kelpwick | Pellworth, OH',
      'Kelpwick / Pellworth',
      'Kelpwick / Saltwell, USA / Pellworth, OH',
      'Ogden, UT / Kelpwick',
    ]);
    none('Kelpwick, NV', ['Kelpwick, Norway / Pellworth, NV'], ['NO', 'US']);
  });

  it('is in the state whose code is written with one capital', () => {
    const places = ['Kelpwick, Tx', 'Kelpwick, Tx 78701', 'Kelpwick (Tx)', 'Kelpwick, Tx, USA'];
    all('Kelpwick, TX', places);
    all('Texas', places);
    none('Kelpwick, OH', places);
    none('Columbus, OH', ['Columbus, Ga']);
    all('Kelpwick, QLD', ['Kelpwick, Qld', 'Kelpwick, Qld, Australia'], ['AU']);
    all('Queensland', ['Kelpwick, Qld'], ['AU']);
    none('Kelpwick, NSW', ['Kelpwick, Qld'], ['AU']);
    all('Québec', ['Kelpwick, Qc'], ['CA']);
    // Of another country's state, it's a word like any other, and so is one in small letters.
    all('Kelpwick, NV', ['Kelpwick, On', 'Kelpwick, tx', 'Kelpwick, Tide']);
    none('Texas', ['Kelpwick, tx', 'Kelpwick, Txa']);
  });

  it('is in no state for a street’s side, or for Los Angeles by its letters', () => {
    const streets = ['108th Ave NE, Kelpwick, WA', '400 NE 5th St, Kelpwick, WA', '7 Quay Rd NE'];
    none('Nebraska', streets);
    all('Kelpwick, WA', streets.slice(0, 2));
    all('Nebraska', ['Kelpwick NE', 'Kelpwick NE 68102', 'Pier 7, Kelpwick NE']);
    all('Nevada', ['7 Quay Rd Kelpwick NV 89501']);
    const angeles = ['Greater LA Area', 'Downtown LA', 'East LA', 'West LA, CA', 'LA Office'];
    none('Louisiana', angeles);
    all('Louisiana', ['Kelpwick LA', 'Kelpwick LA Office', 'Remote LA', 'Greater Kelpwick LA']);
  });

  it('is read by the states of the job’s own country', () => {
    const canadas = ['Kelpwick, Ontario, CA', 'Kelpwick, CA', 'CA-Kelpwick', 'Kelpwick Canada'];
    all('Kelpwick, ON', canadas, ['CA']);
    all('Victoria, BC', ['Victoria', 'Victoria, Canada', 'Victoria, British Columbia'], ['CA']);
    all('Kelpwick, NL', ['Kelpwick, Newfoundland and Labrador'], ['CA']);
    all('Kelpwick, Newfoundland and Labrador', ['Kelpwick, NL', 'Kelpwick'], ['CA']);
  });

  it('isn’t taken for one in the state where its job is in several countries', () => {
    none('London, ON', ['London; Barrie', 'London, United Kingdom'], ['GB', 'CA']);
    all('London, ON', ['London, Canada', 'London, Ontario; Leeds'], ['GB', 'CA']);
    none('Kelpwick, NV', ['Kelpwick; Oslo'], ['US', 'NO']);
    all(
      'Kelpwick, NV',
      [
        'Kelpwick, USA; Oslo',
        'Kelpwick USA; Oslo',
        'Kelpwick United States; Oslo',
        'Kelpwick, United States of America; Oslo',
      ],
      ['US', 'NO'],
    );
    all('Reno, NV', ['Reno; Oslo', 'Reno Office; Oslo', 'North Reno; Oslo'], ['US', 'NO']);
    none('Reno, NV', ['Reno, NO; Kelpwick, US'], ['US', 'NO']);
    all(
      'Kelpwick, CA',
      ['Kelpwick, Ca; Pellworth, On', 'Kelpwick, CA; Pellworth, ON'],
      ['US', 'CA'],
    );
    all('Sydney, NSW', ['Sydney; Oslo'], ['AU', 'NO']);
  });

  it('is found by any of its names, and by a word that’s shortened', () => {
    all('St. Kelp, MN', ['Saint Kelp, Minnesota', 'Saint Kelp', 'St Kelp, Minnesota']);
    none('St. Kelp, MN', ['Kelp, Saint Paul, Minnesota', 'Saint Kelpwick, Minnesota']);
    all('NYC, NY', ['New York, New York', 'New York City', 'New York']);
    none('NYC, NY', ['Kelpwick, NY', 'Buffalo']);
    all('New York, NY', ['New York, New York', 'New York City', 'New York, NY', 'NYC']);
    all('LA, CA', ['Los Angeles', 'Los Angeles, California']);
    none('LA, CA', ['Kelpwick, LA', 'Lafjord']);
  });

  it('can have the name of a country, or of a state', () => {
    all('Peru, IN', ['Peru, Indiana', 'Peru, IN']);
    none('Peru, IN', ['Lima, Peru; Muncie, Indiana', 'Peru'], ['US', 'PE']);
    all('England, AR', ['England, Arkansas']);
    none('England, AR', ['Kelpwick, Arkansas']);
    all('Nevada, MO', ['Nevada, Missouri', 'Nevada, MO, United States']);
    none('Kelpwick, OH', ['Delaware, Ohio']);
  });
});

describe('a state asked for alone', () => {
  it('is found by its name, its code, and the large towns written without it', () => {
    const places = [
      'Kelpwick, ID',
      'Kelpwick, I.D.',
      'Kelpwick, Idaho, United States',
      'Idaho',
      'US-ID-Kelpwick',
      'ID, UT',
      'Boise',
      'Boise, United States',
      'Remote; Boise',
      'US-Boise',
      'Boise-HQ, US',
      'Boise [Harbour]',
      'Boise, Reno',
      'Boise, New Orleans',
      'Boise > Harbour',
      'Boise – Harbour',
      'Boise - Harbour',
      'Boise Office, United States',
      'Greater Boise Area',
      'Remote Boise',
      'Boise 83702',
      'Boise 83702-1234, USA',
      'Ogden, UT; Boise, ID',
    ];
    for (const where of [
      ...['Idaho', 'ID', 'Idaho, USA', 'United States, Idaho', 'Idaho State'],
      ...['in Idaho', 'In Idaho', 'Remote in Idaho', 'in ID', 'Remote in Idaho, USA'],
    ]) {
      all(where, places);
    }
  });

  it('is no other state, country or word that’s like it', () => {
    none('Idaho', ['Kelpwick, UT', 'Kelpwick', 'United States', 'Kidahov', 'Boise, UT']);
    none('Idaho', ['Office', 'Boise Harbour', 'Boise Rd']);
    none('Idaho', ['Boise'], ['FR']);
    none('Idaho', ['Boise'], []);
    // Indonesia's code.
    none('Idaho', ['Kelpwick, ID'], ['ID']);
    none('Idaho', ['Boise, France'], ['FR', 'US']);
  });

  it('is found with accents or none, and with an “and” in its name', () => {
    const quebecs = ['Kelpwick, Québec', 'Kelpwick, QC', 'Kelpwick, Quebec', 'Lévis'];
    all('Quebec', quebecs, ['CA']);
    all('Québec', quebecs, ['CA']);
    all('Que\u0301bec', quebecs, ['CA']);
    all('Kelpwick, Québec', ['Kelpwick, QC', 'Kelpwick'], ['CA']);
    all('NL', ['Kelpwick, Newfoundland and Labrador', 'Kelpwick, NL, Canada'], ['CA']);
    all('PE', ['Kelpwick Prince Edward Island'], ['CA']);
    all('Newfoundland and Labrador', ['Kelpwick, NL', 'Newfoundland and Labrador'], ['CA']);
  });

  it('is one of two that are joined by an “&”', () => {
    all('Idaho', ['ID & UT', 'Remote - UT & ID', 'Idaho & Utah', 'Remote in ID & UT']);
    all('Utah', ['ID & UT', 'Remote - UT & ID', 'Idaho & Utah', 'ID & UT & IA']);
    all('NL', ['Kelpwick, Newfoundland & Labrador'], ['CA']);
    all('Newfoundland & Labrador', ['Kelpwick, NL', 'Newfoundland & Labrador'], ['CA']);
  });

  it('is one of several that are written out', () => {
    const places = ['Utah, Idaho, Iowa', 'Remote - Idaho, Utah, Iowa', 'Iowa, Utah, Idaho'];
    for (const where of ['Idaho', 'UT', 'IA']) all(where, [...places, 'UT, ID, IA']);
    all('MO', ['Nevada, Missouri']);
    none('NV', ['Nevada, Missouri', 'Nevada, MO']);
  });

  it('isn’t by a town that’s better known in another of its job’s countries', () => {
    none('Ontario', ['London; Oslo'], ['GB', 'CA', 'NO']);
    none('Nova Scotia', ['Sydney; Barrie'], ['AU', 'CA']);
    all('Nova Scotia', ['Sydney', 'Sydney, Canada'], ['CA']);
    all('Ontario', ['London; Oslo'], ['CA', 'NO']);
    all('Nevada', ['Reno; Oslo'], ['US', 'NO']);
  });

  it('isn’t the country of the same code, where its job is in both', () => {
    none('Delaware', ['Kelpwick, DE; Reno, US', 'Kelpwick (DE); Ulm (DE)'], ['DE', 'US']);
    none('Delaware', ['Kelpwick DE; Reno', 'Kelpwick DE Office', 'DE - Kelpwick'], ['DE', 'US']);
    none('Delaware', ['Kelpwick, DE, Germany; Reno', 'Kelpwick DE, Germany'], ['DE', 'US']);
    all('Delaware', ['Germany; Kelpwick, DE', 'Germany / Kelpwick, DE'], ['DE', 'US']);
    none('Colorado', ['Kelpwick, CO; Reno, US'], ['CO', 'US']);
    none('Illinois', ['Kelpwick, IL; Reno, NV'], ['IL', 'US']);
    const canadas = [
      'Toronto, CA; Reno, US',
      'Toronto CA; Reno US',
      'CA Toronto; Reno',
      'CA - Toronto, Canada; US - Reno',
      'Kelpwick, ON, CA; Reno, NV, US',
      'Kelpwick, Ontario, CA; Barrie, Canada',
      'Kelpwick Ontario, CA; Reno, US',
    ];
    none('California', canadas, ['US', 'CA']);
    all('Ontario', canadas.slice(3), ['US', 'CA']);
  });

  it('is found where its job is in the country of the same code too', () => {
    const places = [
      'Kelpwick, CA, United States; Oslo',
      'Kelpwick CA, USA; Oslo',
      'Kelpwick CA USA; Oslo',
      'Toronto, CA, United States; Oslo',
      'US-CA-Kelpwick; Oslo',
      'Sacramento, CA; Oslo',
      'Sacramento CA; Oslo',
      'Kelpwick, CA; Barrie, ON',
      'Kelpwick, CA; Barrie ON',
      'Kelpwick, CA; Barrie, Canada',
      'Kelpwick CA; Barrie Canada',
      'Kelpwick, CA | Barrie, Ontario',
      'Kelpwick, CA - Toronto, Canada',
    ];
    all('California', places, ['US', 'CA', 'NO']);
    none('Ontario', places.slice(0, 7), ['US', 'CA', 'NO']);
  });

  it('isn’t the town of the same name', () => {
    none('Washington', ['Washington, DC', 'Washington, D.C.', 'Washington DC']);
    all('Washington', ['Kelpwick, WA', 'Washington', 'Seattle']);
    all('NY', ['Kelpwick, NY', 'Kelpwick, New York', 'Kelpwick, New York State', 'New York']);
    all('New York State', ['Kelpwick, NY', 'Kelpwick, New York']);
    none('Louisiana', ['LA', 'LA, CA', 'LA, California', 'Los Angeles', 'LA Office']);
    all('Louisiana', ['Kelpwick, LA', 'US-LA-Kelpwick', 'New Orleans']);
    all('California', ['LA, CA', 'Los Angeles']);
  });

  it('isn’t one the place rules out', () => {
    none('Idaho', ['Remote (US, not available in ID)', 'Remote, US except ID']);
  });
});
