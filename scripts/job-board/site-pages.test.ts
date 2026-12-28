import { describe, expect, it } from 'vitest';
import { jobsAmong, likeliest, nameIn, shapeOf } from './site-pages';

const SITE = 'https://www.northwind.example';
const at = (...names: string[]) => names.map((name) => `${SITE}/${name}`);
const among = (names: string[], known: string[] = [], refused: string[] = []) =>
  jobsAmong(at(...names), {
    isKnown: (name) => known.includes(name),
    hasRefused: (name) => refused.includes(name),
  }).map(nameIn);

describe('the pages that look like jobs', () => {
  it.each([
    'jobs/harbour-pilot',
    'about/careers/7731-night-pilot.html',
    'job/Haarlem-Deckhand-NH-2011/88123/',
    'stellenangebote/k%C3%BCstenlotse',
    'karri%C3%A4r/lots',
    'offres-emploi/pilote',
    'vacatures/loods',
    'company/recruit/detail/12',
    '%E6%8E%A1%E7%94%A8/12',
    // By the page's own name, or what it's asked for.
    'open-position-harbour-pilot',
    '?job=12',
  ])('are told by their addresses: %s', (name) => {
    expect(among([name])).toEqual([name]);
  });

  it.each([
    ...['', 'about-us', 'ferries/night-pilot', 'practice/pilots', 'boats/%E0%A4%A'],
    // With a word for a job inside another word.
    ...['flavors/kelp', 'dallas/quay', 'hersteller/tau', 'bestellen/tau'],
  ])('aren’t any others: %s', (name) => {
    expect(among([name])).toEqual([]);
  });

  it('are any on a site that’s for them by its name, but for its front page', () => {
    const [front, pilot] = [
      'https://careers.northwind.example/',
      'https://careers.northwind.example/pilot',
    ];
    expect(jobsAmong([front, pilot])).toEqual([pilot]);
  });

  it('are any written as its jobs are known to be', () => {
    const pages = at('crew/1-pilot', 'boats/1-ferry');
    expect(jobsAmong(pages, { shapes: new Set(['crew/*']) })).toEqual(pages.slice(0, 1));
  });

  it('come with the likeliest first', () => {
    const pages = at('how-to-apply', 'jobs/pilot', 'crew/1-pilot', 'jobs/cook');
    const [apply, pilot, known, cook] = pages;
    expect(jobsAmong(pages, { shapes: new Set(['crew/*']) })).toEqual([known, pilot, cook, apply]);
  });

  it('come in one language each, English where there is one', () => {
    expect(
      among([
        'de/de/job/R7/Harbour-Pilot',
        'us/en/job/R7/Harbour-Pilot',
        'global/en/job/R7/Harbour-Pilot',
        'de/de/job/R8/Deckhand',
        'fr/fr/job/R8/Deckhand',
      ]),
    ).toEqual(['us/en/job/R7/Harbour-Pilot', 'de/de/job/R8/Deckhand']);
  });

  it('come in the language they’re known in already, whatever another job’s title', () => {
    const known = 'de/de/job/R7/Harbour-Pilot';
    const other = 'us/en/job/R9/Harbour-Pilot';
    expect(among(['us/en/job/R7/Harbour-Pilot', known, other], [known])).toEqual([known, other]);
  });

  it('come in another language where the first refused, but for one that’s known already', () => {
    const versions = ['us/en', 'de/de', 'fr/fr'].map((one) => `${one}/job/R7/Harbour-Pilot`);
    const [english = '', german = ''] = versions;
    expect(among(versions, [], [english])).toEqual([german]);
    expect(among(versions, [], versions)).toEqual([english]);
    expect(among(versions, [german], [german])).toEqual([german]);
    // Nor is there another beside a known one, where each language has its own number.
    const apart = 'de/de/job/R8/Harbour-Pilot';
    expect(among([english, apart], [english], [english])).toEqual([english]);
    expect(among([english, apart], [], [english])).toEqual([english, apart]);
  });

  it('come in one language where that’s said after the site’s jobs or careers', () => {
    expect(
      among([
        'careers/de/job/R7/Harbour-Pilot',
        'careers/en/job/R7/Harbour-Pilot',
        // A folder further in isn't a language's.
        'jobs/ai/1/Night-Diver',
        'jobs/1/ai/Night-Diver',
      ]),
    ).toEqual([
      'careers/en/job/R7/Harbour-Pilot',
      'jobs/ai/1/Night-Diver',
      'jobs/1/ai/Night-Diver',
    ]);
  });

  it('aren’t those with an English one’s title where each language has its own number', () => {
    expect(
      among([
        'global/en/job/R7EN/Harbour-Pilot',
        'global/en/job/R9EN/Harbour-Pilot',
        'cn/zh/job/harbour-pilot_R7',
        'cn/zh/job/R8/Night-Diver',
        'job/R10/Harbour-Pilot',
      ]),
    ).toEqual([
      'global/en/job/R7EN/Harbour-Pilot',
      'global/en/job/R9EN/Harbour-Pilot',
      'cn/zh/job/R8/Night-Diver',
      'job/R10/Harbour-Pilot',
    ]);
  });

  it('are all there where there are more of a title than in English', () => {
    const english = ['en/job/R1/Store-Manager', 'en/job/R2/Store-Manager'];
    const german = ['R3', 'R4', 'R5'].map((id) => `de/job/${id}/Store-Manager`);
    expect(among([...english, ...german])).toEqual([...english, ...german]);
    expect(among([...english, ...german.slice(1)])).toEqual(english);
    // Also where a job has one number in every language.
    const both = ['en/job/R1/Store-Manager', 'de/job/R1/Store-Manager'];
    expect(among([...both, 'de/job/R2/Store-Manager'])).toEqual([
      ...['en/job/R1/Store-Manager', 'de/job/R2/Store-Manager'],
    ]);
    // By language, and not all of them at once.
    const more = [...german.slice(1), 'fr/job/R6/Store-Manager'];
    expect(among([...english, ...more])).toEqual(english);
  });

  it('are all there where all they share with an English one is a section or a place', () => {
    const names = [
      ...['en/open-positions/harbour-pilot', 'de/open-positions/night-diver'],
      ...['en/job/Port-Inkwell-NS/Harbour-Pilot', 'es/job/Port-Inkwell-NS/Cook'],
    ];
    expect(among(names)).toEqual(names);
  });

  it('are all there where their addresses have no title to tell them by', () => {
    const names = ['en/jobs/1', 'en/jobs/2-pilot-', 'de/jobs/3', 'de/jobs/4-pilot-'];
    expect(among(names)).toEqual(names);
  });

  it.each([
    ['de/job/R1/Harbour-Pilot', 'job/R1/Harbour-Pilot'],
    ['fr/job/R1/Harbour-Pilot', 'us/job/R1/Harbour-Pilot'],
    ['ca/fr/job/R1/Harbour-Pilot', 'ca/job/R1/Harbour-Pilot'],
  ])('come in the one not said to be in another language: not %s', (other, plain) => {
    expect(among([other, plain])).toEqual([plain]);
  });

  it('aren’t in another language for a folder that only says where', () => {
    const names = [
      'us/job/R1/Harbour-Pilot',
      'global/job/R3/Harbour-Pilot',
      'ca/en/job/R2/Harbour-Pilot',
    ];
    expect(among([...names, 'us/es/job/R4/Harbour-Pilot'])).toEqual(names);
  });

  it('are told apart by what an address asks for', () => {
    const names = ['job?id=1', 'job?id=2'];
    expect(among(names)).toEqual(names);
  });
});

it.each([
  ['jobs/1-harbour-pilot', 'jobs/*'],
  ['us/en/job/R7/Harbour-Pilot', 'job/*/*'],
  ['Careers/open/harbour-pilot', 'careers/open/*'],
  ['blog/how-we-hire-our-pilots/part-two', 'blog/*/*'],
  ['harbour-pilot', 'harbour-pilot'],
])('writes a kind of page as its site does: %s', (name, shape) => {
  expect(shapeOf(`${SITE}/${name}`)).toBe(shape);
});

it('puts the lists likeliest to have jobs first, the site’s own before others', () => {
  const files = [
    'https://files.northwind.example/jobs.xml',
    ...at('news.xml', 'en/news.xml', 'de/jobs.xml', 'en/jobs.xml'),
  ];
  expect(likeliest(files, SITE)).toEqual([
    ...at('en/jobs.xml', 'de/jobs.xml', 'en/news.xml', 'news.xml'),
    'https://files.northwind.example/jobs.xml',
  ]);
});
