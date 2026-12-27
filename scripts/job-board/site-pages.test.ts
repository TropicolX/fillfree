import { describe, expect, it } from 'vitest';
import { likeliest, nameIn, shapeOf, softwareAmong } from './site-pages';

const SITE = 'https://careers.northwind.example';
const at = (...names: string[]) => names.map((name) => `${SITE}/${name}`);
const among = (names: string[], known: string[] = []) =>
  softwareAmong(at(...names), (name) => known.includes(name)).map(nameIn);

describe('the pages that look like software jobs', () => {
  it.each([
    'jobs/software-engineer',
    'jobs/7731-backend-developer.html',
    'job/Haarlem-Data-Engineer-NH-2011/88123/',
    'our-jobs/Senior_Software+Engineer',
    'stellen/softwareentwickler-m-w-d',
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

  it('come in the language they’re known in already', () => {
    const versions = ['us/en/job/R7/Software-Engineer', 'de/de/job/R7/Software-Engineer'];
    expect(among(versions, ['de/de/job/R7/Software-Engineer'])).toEqual([
      'de/de/job/R7/Software-Engineer',
    ]);
  });

  it('aren’t those with an English one’s title where each language has its own number', () => {
    expect(
      among([
        'global/en/job/R7EN/Software-Engineer',
        'global/en/job/R9EN/Software-Engineer',
        'cn/zh/job/R7/software-engineer',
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
