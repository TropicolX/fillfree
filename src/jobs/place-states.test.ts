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
      'Kelpwick UT 84401-1234, USA',
      'Kelpwick (UT)',
      'Kelpwick, UT; Ogden, NV',
      'Kelpwick, UT, Ogden, NV',
      'Kelpwick, UT | Ogden, NV',
      'Kelpwick, UT / Ogden, NV',
      'Kelpwick, UT\nOgden, NV',
      'Kelpwick, UT • Ogden, NV',
      'Kelpwick, UT or Ogden, NV',
      'Kelpwick, UT and Ogden, NV',
      'Kelpwick, Norway',
      'Ogden, NV',
    ];
    none('Kelpwick, NV', places);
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
      'Kelpwick OR Ogden',
      'Kelpwick | Oslo, Norway',
    ]);
    all('Kelpwick, NV', ['Barrie, Canada, ON, Kelpwick'], ['CA', 'US']);
  });

  it('isn’t in the state where it’s known to be in another', () => {
    none('Boise, NV', ['Boise', 'Boise, United States', 'Boise, ID']);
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
    all('Kelpwick, OK', ['Kelpwick Texas, OK', 'Kelpwick, OK']);
    none('Kelpwick, TX', ['Kelpwick Texas, OK']);
  });

  it('is found by any of its names, and by a word that’s shortened', () => {
    all('St. Kelp, MN', ['Saint Kelp, Minnesota', 'Saint Kelp', 'St Kelp, Minnesota']);
    all('NYC, NY', ['New York, New York', 'New York City', 'New York']);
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
      'Ogden, UT; Boise, ID',
    ];
    for (const where of ['Idaho', 'ID', 'Idaho, USA', 'United States, Idaho', 'Idaho State']) {
      all(where, places);
    }
  });

  it('is no other state, country or word that’s like it', () => {
    none('Idaho', ['Kelpwick, UT', 'Kelpwick', 'United States', 'Kidahov', 'Boise, UT']);
    none('Idaho', ['Boise'], ['FR']);
    none('Idaho', ['Boise'], []);
    // Indonesia's code.
    none('Idaho', ['Kelpwick, ID'], ['ID']);
    none('Idaho', ['Boise, France'], ['FR', 'US']);
  });

  it('is found with accents or none, and with an “and” in its name', () => {
    all('Quebec', ['Kelpwick, Québec', 'Kelpwick, QC', 'Kelpwick, Quebec', 'Lévis'], ['CA']);
    all('NL', ['Kelpwick, Newfoundland and Labrador', 'Kelpwick, NL, Canada'], ['CA']);
    all('PE', ['Kelpwick Prince Edward Island'], ['CA']);
  });

  it('isn’t the town of the same name', () => {
    none('Washington', ['Washington, DC', 'Washington, D.C.', 'Washington DC']);
    all('Washington', ['Kelpwick, WA', 'Washington', 'Seattle']);
    all('NY', ['Kelpwick, NY', 'Kelpwick, New York', 'Kelpwick, New York State', 'New York']);
    all('New York State', ['Kelpwick, NY', 'Kelpwick, New York']);
    none('Louisiana', ['LA', 'LA, CA', 'LA, California', 'Los Angeles']);
    all('Louisiana', ['Kelpwick, LA', 'US-LA-Kelpwick', 'New Orleans']);
    all('California', ['LA, CA', 'Los Angeles']);
  });

  it('isn’t one the place rules out', () => {
    none('Idaho', ['Remote (US, not available in ID)', 'Remote, US except ID']);
  });
});
