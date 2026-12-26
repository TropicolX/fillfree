import { describe, expect, it } from 'vitest';
import type { Posting } from './posting';
import { position, positions } from './personio.fixture';
import { feed, feedAnswer, item } from './teamtailor.fixture';
import { whereIsJob } from './where';

/* Made-up employers' jobs, and answers shaped as each board's public API gives them. */

const JOB = '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f';

const addressOf = (input: Parameters<typeof fetch>[0]) =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

/** A stand-in for the network: an answer an address, 404 for any other. */
function boards(answers: Record<string, unknown>): typeof fetch {
  return (input, init) => {
    // No cookie goes to a job board: nothing says who is looking.
    expect(init?.credentials).toBe('omit');
    const answer = answers[addressOf(input)];
    return Promise.resolve(
      answer === undefined
        ? new Response('Not Found', { status: 404 })
        : typeof answer === 'string'
          ? feedAnswer(answer)
          : new Response(JSON.stringify(answer)),
    );
  };
}

const posting = (board: Posting['board'], more: Partial<Posting> = {}): Posting => ({
  board,
  company: 'practice-studio',
  job: JOB,
  applying: true,
  ...more,
});

describe('where a job is posted, from its board', () => {
  it('reads Ashby’s country for each of the job’s places, before the words it shows', async () => {
    const send = boards({
      'https://api.ashbyhq.com/posting-api/job-board/practice-studio': {
        jobs: [
          { id: 'other', location: 'Stockholm' },
          {
            id: JOB,
            location: 'Bergen',
            address: { postalAddress: { addressCountry: 'Norway' } },
            secondaryLocations: [
              { location: 'Gothenburg', address: { postalAddress: { addressCountry: 'Sweden' } } },
            ],
          },
        ],
      },
    });

    expect(await whereIsJob(posting('ashby'), send)).toEqual(['NO', 'SE']);
  });

  it('reads Greenhouse’s places, several in one line, and Lever’s list of them', async () => {
    const send = boards({
      [`https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/${JOB}`]: {
        location: { name: 'Oslo, Norway; Remote, European Union' },
      },
      [`https://api.lever.co/v0/postings/practice-studio/${JOB}`]: {
        categories: { location: 'Oslo, Norway', allLocations: ['Oslo, Norway', 'Nairobi, Kenya'] },
      },
      [`https://api.eu.lever.co/v0/postings/practice-studio/${JOB}`]: {
        categories: { location: 'Copenhagen, Denmark' },
      },
    });

    expect(await whereIsJob(posting('greenhouse'), send)).toEqual(['NO', 'EU']);
    expect(await whereIsJob(posting('lever'), send)).toEqual(['NO', 'KE']);
    expect(await whereIsJob(posting('lever', { eu: true }), send)).toEqual(['DK']);
  });

  it('reads the country of each of a Recruitee job’s places, from its code before its words', async () => {
    const at = (...locations: object[]) =>
      whereIsJob(
        posting('recruitee', { job: 'harbour-pilot' }),
        boards({
          'https://practice-studio.recruitee.com/api/offers/harbour-pilot': {
            offer: { slug: 'harbour-pilot', title: 'Harbour Pilot', locations },
          },
        }),
      );
    const bergen = { city: 'Bergen', country: 'Norge', country_code: 'NO' };

    expect(await at(bergen, { city: 'Ghent', country: 'België', country_code: 'BE' })).toEqual([
      'NO',
      'BE',
    ]);
    expect(await at({ city: 'Ystad', country: 'Sweden' })).toEqual(['SE']);
    // A town named for a country isn't in it.
    expect(await at({ city: 'Lebanon', country: 'Sverige', country_code: 'SE' })).toEqual(['SE']);
    // Nor is a country named for a state that state.
    expect(await at({ city: 'Batumi', country: 'Georgia', country_code: 'GE' })).toEqual(['GE']);
    expect(await at(bergen, { city: 'Ystad', country: 'Skåne' })).toBeUndefined();
    expect(await at(bergen, { city: 'Ystad' })).toBeUndefined();
    expect(await at()).toBeUndefined();
  });

  it('reads the country of each of a Teamtailor job’s places, from its feed', async () => {
    const at = (job: string, places: Parameters<typeof item>[0] = {}) =>
      whereIsJob(
        posting('teamtailor', { job }),
        boards({
          'https://practice-studio.teamtailor.com/jobs.rss?per_page=1000': feed(
            [
              item({ link: 'https://practice-studio.teamtailor.com/jobs/11-deckhand' }),
              item({ link: 'https://practice-studio.teamtailor.com/jobs/12-pilot', ...places }),
            ],
            'practice-studio.teamtailor.com',
          ),
        }),
      );
    const georgia = ['Batumi', 'Georgia'] as const;
    expect(await at('12', { places: [georgia, ['Bergen', 'Norway']] })).toEqual(['GE', 'NO']);
    expect(await at('12', { places: [georgia, ['Anywhere', 'Europe']] })).toBeUndefined();
    expect(await at('13')).toBeUndefined();
    expect(await whereIsJob(posting('teamtailor'), boards({}))).toBeUndefined();
    const front = { board: 'teamtailor', company: 'practice-studio', applying: false } as const;
    expect(await whereIsJob(front, boards({}))).toBeUndefined();
  });

  it('reads the offices of a Personio job from its feed, where each names a country', async () => {
    const at = (offices: readonly [string, ...string[]], job = '12') =>
      whereIsJob(
        posting('personio', { job }),
        boards({
          'https://practice-studio.jobs.personio.de/xml?language=en': positions([
            position({ id: '11', offices: ['Kiel, Germany'] }),
            position({ id: '12', offices }),
          ]),
        }),
      );
    expect(await at(['Ystad, Sweden', 'Kiel, Germany'])).toEqual(['SE', 'DE']);
    expect(await at(['Ystad, Sweden', 'Harbour office'])).toBeUndefined();
    expect(await at(['Ystad, Sweden'], '13')).toBeUndefined();
  });

  it('knows nothing where any place names no country, so no question is answered for only some', async () => {
    const send = boards({
      [`https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/${JOB}`]: {
        location: { name: 'Oslo, Norway; Remote' },
      },
      'https://api.ashbyhq.com/posting-api/job-board/practice-studio': {
        jobs: [{ id: JOB, location: 'Bergen' }],
      },
    });

    expect(await whereIsJob(posting('greenhouse'), send)).toBeUndefined();
    // A town alone, with no address: no country can be told from it.
    expect(await whereIsJob(posting('ashby'), send)).toBeUndefined();
  });

  it('takes no state for its country’s namesake, by name or code, and reads the country after it', async () => {
    const at = (name: string) =>
      whereIsJob(
        posting('greenhouse'),
        boards({
          [`https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/${JOB}`]: {
            location: { name },
          },
        }),
      );

    expect(await at('Atlanta, Georgia')).toBeUndefined();
    // A town named for a country, in a state, isn't in that country either.
    expect(await at('Panama City, Florida')).toBeUndefined();
    expect(await at('Lebanon, Pennsylvania')).toBeUndefined();
    // Greenhouse and Lever write most US places with the state's code.
    expect(await at('Lebanon, PA')).toBeUndefined();
    expect(await at('Panama City, FL')).toBeUndefined();
    expect(await at('Jordan, MN')).toBeUndefined();
    expect(await at('Austin, TX, United States')).toEqual(['US']);
    expect(await at('Sydney, N.S.W., Australia')).toEqual(['AU']);
    expect(await at('Atlanta, Georgia, United States')).toEqual(['US']);
    expect(await at('Perth, Western Australia, Australia')).toEqual(['AU']);
  });

  it('knows nothing where the board doesn’t answer, doesn’t have the job, or isn’t read', async () => {
    const send = boards({});

    expect(await whereIsJob(posting('greenhouse'), send)).toBeUndefined();
    expect(await whereIsJob(posting('lever', { job: undefined }), send)).toBeUndefined();
    expect(await whereIsJob(posting('workday'), send)).toBeUndefined();
  });
});
