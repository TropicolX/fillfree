import { describe, expect, it } from 'vitest';
import type { PostingPart } from '../boards/description';
import { MOST_PAGES, siteOf } from './site';

/* Made-up employers, and made-up addresses for their sites. */

/** A posting whose one part links to these. */
const linking = (...links: string[]): PostingPart[] => [
  { headings: [], lines: ['Come and crew with us.'], links },
];

describe('a company’s own site, as its posting links to it', () => {
  it('is a domain whose name is the company’s, alone or with a short word, whatever its ending', () => {
    const domainOf = (link: string, company = 'practice-studio') =>
      siteOf(linking(link), company)?.domain;
    expect(domainOf('https://www.practicestudio.com/about')).toBe('practicestudio.com');
    expect(domainOf('https://practice-studio.com/')).toBe('practice-studio.com');
    expect(domainOf('https://blog.practicestudio.io/a-year-at-sea')).toBe('practicestudio.io');
    expect(domainOf('https://practicestudio.co.uk/')).toBe('practicestudio.co.uk');
    expect(domainOf('https://www.practicestudio.com.au/')).toBe('practicestudio.com.au');
    const everywhere = ['or.jp', 'ne.jp', 'go.ke', 'govt.nz', 'gob.mx'];
    expect(domainOf('https://careers.practicestudio.co.uk/')).toBe('practicestudio.co.uk');
    const alone = ['sch.id', 'qc.ca', 'on.ca', 'gv.at', 'asso.fr', 'school.nz', 'pellworth.sch.uk'];
    for (const ending of [...everywhere, ...alone]) {
      const domain = `practicestudio.${ending}`;
      expect(domainOf(`https://www.${domain}/`)).toBe(domain);
      expect(domainOf(`https://careers.${domain}/`)).toBe(domain);
    }
    expect(domainOf('https://www.go.se/about', 'Go')).toBe('go.se');
    // Some are an ending in one country alone, and a company's own name in another.
    expect(domainOf('https://harbour.school.se/', 'School')).toBe('school.se');
    expect(domainOf('https://www.on.ca/', 'On')).toBe('on.ca');
    // An area's own, which none of its schools is.
    for (const at of ['', 'www.']) {
      expect(domainOf(`https://${at}pellworth.sch.uk/`, 'Pellworth')).toBe('pellworth.sch.uk');
    }
    expect(domainOf('https://harbour.pellworth.sch.uk/', 'Pellworth')).toBeUndefined();
    expect(domainOf('https://practicestudiohq.com/')).toBe('practicestudiohq.com');
    expect(domainOf('https://getpracticestudio.com/')).toBe('getpracticestudio.com');
    expect(domainOf('https://practicestudiocareers.com/')).toBe('practicestudiocareers.com');
    expect(domainOf('https://www.cafenord.de/', 'Café Nord')).toBe('cafenord.de');
    // Not theirs: another name that has theirs in it, their name under someone else's domain,
    // a page about them elsewhere, a board, or an address by number.
    expect(domainOf('https://harbourline.com/', 'harbour')).toBeUndefined();
    expect(domainOf('https://practicestudios.com/')).toBeUndefined();
    expect(domainOf('https://mypracticestudio.com/')).toBeUndefined();
    expect(domainOf('https://practicestudio.example.com/')).toBeUndefined();
    expect(domainOf('https://reviews.example/practicestudio')).toBeUndefined();
    expect(domainOf('https://job-boards.greenhouse.io/practicestudio')).toBeUndefined();
    expect(domainOf('https://10.0.168.1/', '168')).toBeUndefined();
  });

  it('reads its home page, then the pages the posting links to on it, but no legal page, list of jobs or file', () => {
    const site = siteOf(
      [
        {
          headings: ['About Practice Studio'],
          lines: ['We run the night ferries.'],
          links: [
            'https://www.practicestudio.com/about',
            'https://practicestudio.com/careers',
            'https://careers.practicestudio.com/deck-officer',
            'https://practicestudio.com/privacy-policy',
            'https://practicestudio.com/legal/terms',
            'https://practicestudio.com/fleet.pdf',
          ],
        },
        {
          headings: ['Life on board'],
          lines: ['Cabins and meals at sea.'],
          links: [
            'https://www.practicestudio.com/about/',
            'https://www.practicestudio.com/about#crew',
            'https://blog.practicestudio.com/a-year-at-sea',
            'https://www.practicestudio.com/values.html',
            'https://www.practicestudio.com/story',
          ],
        },
      ],
      'practicestudio',
    );
    expect(site).toEqual({
      domain: 'practicestudio.com',
      pages: [
        'https://www.practicestudio.com/',
        'https://www.practicestudio.com/about',
        'https://blog.practicestudio.com/a-year-at-sea',
        'https://www.practicestudio.com/values.html',
      ],
    });
    expect(site?.pages).toHaveLength(MOST_PAGES);
  });

  it('is the domain linked most, its home page on its host linked most, never its jobs’ host', () => {
    expect(
      siteOf(
        linking(
          'https://practicestudio.io/',
          'https://careers.practicestudio.com/deck-officer',
          'https://careers.practicestudio.com/engineer',
          'https://careers.practicestudio.com/purser',
          'https://practicestudio.com/values',
        ),
        'practicestudio',
      ),
    ).toEqual({
      domain: 'practicestudio.com',
      pages: ['https://practicestudio.com/', 'https://practicestudio.com/values'],
    });
    // Linked only from its jobs' host: its home page is the domain's own.
    expect(
      siteOf(linking('https://jobs.practicestudio.com/openings'), 'practicestudio')?.pages,
    ).toEqual(['https://practicestudio.com/']);
    // The same number of links each: the one linked first.
    expect(
      siteOf(
        linking('https://practicestudio.io/story', 'https://practicestudio.com/story'),
        'practicestudio',
      )?.domain,
    ).toBe('practicestudio.io');
  });

  it('reads a page once, with or without “www.”', () => {
    expect(
      siteOf(
        linking(
          'https://www.practicestudio.com/about',
          'https://www.practicestudio.com/about',
          'https://practicestudio.com/',
          'https://practicestudio.com/about/',
        ),
        'practicestudio',
      )?.pages,
    ).toEqual(['https://www.practicestudio.com/', 'https://www.practicestudio.com/about']);
  });

  it('reads a page over https, without its place on the page or its campaign tags', () => {
    expect(
      siteOf(
        linking('http://practicestudio.com/about?utm_source=board&lang=en#crew'),
        'practicestudio',
      )?.pages,
    ).toEqual(['https://practicestudio.com/', 'https://practicestudio.com/about?lang=en']);
  });

  it('is nothing where the posting links to no site of theirs, or the company has no name to match', () => {
    expect(siteOf([{ headings: [], lines: ['We run the night ferries.'] }], 'practicestudio')).toBe(
      undefined,
    );
    expect(siteOf(linking('https://social.example/practicestudio'), 'practicestudio')).toBe(
      undefined,
    );
    expect(siteOf(linking('https://practicestudio.com/'), '')).toBeUndefined();
    // A name with no letters isn't one with nothing added: hq.example isn't its.
    expect(siteOf(linking('https://hq.example/'), '—')).toBeUndefined();
    expect(siteOf(linking('not an address'), 'practicestudio')).toBeUndefined();
  });
});
