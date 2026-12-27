import { describe, expect, it } from 'vitest';
import { likeliest, nameIn, shapeOf, softwareAmong } from './site-pages';

const SITE = 'https://careers.northwind.example';
const at = (...names: string[]) => names.map((name) => `${SITE}/${name}`);
const among = (names: string[], known: string[] = [], refused: string[] = []) =>
  softwareAmong(
    at(...names),
    (name) => known.includes(name),
    (name) => refused.includes(name),
  ).map(nameIn);

describe('the pages that look like software jobs', () => {
  it.each([
    'jobs/software-engineer',
    'jobs/7731-backend-developer.html',
    'job/Haarlem-Data-Engineer-NH-2011/88123/',
    'our-jobs/Senior_Software+Engineer',
    // A code in more pieces than the title, and a place with more words.
    'jobs/senior-backend-engineer/3f2b1c9a-1234-4abc-9def-0123456789ab',
    'job/Harbourside-NH-Netherlands/Software-Engineer_R1/apply',
    'job/Senior-Software-Engineer/Harbour-Side/',
    'stellen/softwareentwickler',
    'stellen/bad-harbour/softwareentwickler/12',
    'offres/d%C3%A9veloppeur-web',
    'backend-developer?gh_jid=12',
  ])('are told by their addresses: %s', (name) => {
    expect(among([name])).toEqual([name]);
  });

  it.each([
    '',
    'about-us',
    'jobs/harbour-pilot',
    // A folder of jobs, not one's own title.
    'software-engineer/senior-harbour-pilot-for-the-night-boats',
    'jobs/%E0%A4%A',
  ])('aren’t any others: %s', (name) => {
    expect(among([name])).toEqual([]);
  });

  it('come in one language each, English where there is one', () => {
    expect(
      among([
        'de/de/job/R7/Software-Engineer',
        'us/en/job/R7/Software-Engineer',
        'global/en/job/R7/Software-Engineer',
        'de/de/job/R8/Backend-Developer',
        'fr/fr/job/R8/Backend-Developer',
      ]),
    ).toEqual(['us/en/job/R7/Software-Engineer', 'de/de/job/R8/Backend-Developer']);
  });

  it('come in the language they’re known in already, whatever another job’s title', () => {
    const known = 'de/de/job/R7/Software-Engineer';
    const other = 'us/en/job/R9/Software-Engineer';
    expect(among(['us/en/job/R7/Software-Engineer', known, other], [known])).toEqual([
      known,
      other,
    ]);
  });

  it('come in another language where the first refused, but for one that’s known already', () => {
    const versions = ['us/en', 'de/de', 'fr/fr'].map((one) => `${one}/job/R7/Software-Engineer`);
    const [english = '', german = ''] = versions;
    expect(among(versions, [], [english])).toEqual([german]);
    expect(among(versions, [], versions)).toEqual([english]);
    expect(among(versions, [german], [german])).toEqual([german]);
    // Nor is there another beside a known one, where each language has its own number.
    const apart = 'de/de/job/R8/Software-Engineer';
    expect(among([english, apart], [english], [english])).toEqual([english]);
    expect(among([english, apart], [], [english])).toEqual([english, apart]);
  });

  it('come in one language where that’s said after the site’s jobs or careers', () => {
    expect(
      among([
        'careers/de/job/R7/Software-Engineer',
        'careers/en/job/R7/Software-Engineer',
        // A folder further in isn't a language's.
        'jobs/ai/1/Data-Engineer',
        'jobs/1/ai/Data-Engineer',
      ]),
    ).toEqual([
      'careers/en/job/R7/Software-Engineer',
      'jobs/ai/1/Data-Engineer',
      'jobs/1/ai/Data-Engineer',
    ]);
  });

  it('aren’t those with an English one’s title where each language has its own number', () => {
    expect(
      among([
        'global/en/job/R7EN/Software-Engineer',
        'global/en/job/R9EN/Software-Engineer',
        'cn/zh/job/software-engineer_R7',
        'cn/zh/job/R8/Data-Engineer',
        'job/R10/Software-Engineer',
      ]),
    ).toEqual([
      'global/en/job/R7EN/Software-Engineer',
      'global/en/job/R9EN/Software-Engineer',
      'cn/zh/job/R8/Data-Engineer',
      'job/R10/Software-Engineer',
    ]);
  });

  it.each([
    [
      'before',
      'en/jobs/software-engineering/data-engineer/R1',
      'de/jobs/software-engineering/web-developer/R2',
      'de/jobs/software-engineering/backend-developer/R3',
    ],
    [
      'after',
      'en/jobs/data-engineer/software-engineering/R1',
      'de/jobs/web-developer/software-engineering/R2',
    ],
  ])('are each their own with a folder of them named for software %s', (_, ...names) => {
    expect(among(names)).toEqual(names);
  });

  it.each([
    ['de/job/R1/Software-Engineer', 'job/R1/Software-Engineer'],
    ['fr/job/R1/Software-Engineer', 'us/job/R1/Software-Engineer'],
    ['ca/fr/job/R1/Software-Engineer', 'ca/job/R1/Software-Engineer'],
  ])('come in the one not said to be in another language: not %s', (other, plain) => {
    expect(among([other, plain])).toEqual([plain]);
  });

  it('aren’t in another language for a folder that only says where', () => {
    const names = [
      'us/job/R1/Software-Engineer',
      'global/job/R3/Software-Engineer',
      'ca/en/job/R2/Software-Engineer',
    ];
    expect(among([...names, 'us/es/job/R4/Software-Engineer'])).toEqual(names);
  });

  it('are told apart by what an address asks for', () => {
    const names = ['software-engineer?id=1', 'software-engineer?id=2'];
    expect(among(names)).toEqual(names);
  });
});

it.each([
  ['jobs/1-software-engineer', 'jobs/*'],
  ['us/en/job/R7/Software-Engineer', 'job/*/*'],
  ['Careers/open/software-engineer', 'careers/open/*'],
  ['blog/how-we-hire-our-engineers/part-two', 'blog/*/*'],
  ['software-engineer', 'software-engineer'],
])('writes a kind of page as its site does: %s', (name, shape) => {
  expect(shapeOf(`${SITE}/${name}`)).toBe(shape);
});

it('puts the lists likeliest to have jobs first, the site’s own before others', () => {
  const files = [
    'https://www.northwind.example/jobs.xml',
    ...at('news.xml', 'en/news.xml', 'de/jobs.xml', 'en/jobs.xml'),
  ];
  expect(likeliest(files, SITE)).toEqual([
    ...at('en/jobs.xml', 'de/jobs.xml', 'en/news.xml', 'news.xml'),
    'https://www.northwind.example/jobs.xml',
  ]);
});
