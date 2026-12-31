import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { countryOfProfile, indeedHost, otherBoards, takesWords } from './other-boards';

/** A board's address, read back into its parts. */
const query = (href: string | undefined): Record<string, string | undefined> => {
  const url = new URL(href ?? 'about:blank');
  return { at: `${url.origin}${url.pathname}`, ...Object.fromEntries(url.searchParams) };
};

const board = (found: ReturnType<typeof otherBoards>, name: string) =>
  query(found.jobs.find(({ board: each }) => each === name)?.href);

describe('the search on other boards', () => {
  it('gives LinkedIn the words, the place, the way of working and how recent', () => {
    const found = otherBoards({
      role: 'Harbour pilot',
      where: 'Ystad',
      work: 'hybrid',
      posted: 'week',
    });
    expect(board(found, 'linkedin')).toEqual({
      at: 'https://www.linkedin.com/jobs/search/',
      keywords: 'Harbour pilot',
      location: 'Ystad',
      f_WT: '3',
      f_TPR: 'r604800',
    });
    expect(
      board(otherBoards({ role: 'Deck officer', work: 'onsite', posted: 'day' }), 'linkedin'),
    ).toMatchObject({ f_WT: '1', f_TPR: 'r86400' });
  });

  it('gives Indeed the words, the place and how many days back, on the country’s own site', () => {
    const found = otherBoards({ role: 'Harbour pilot', where: 'Ystad, Sweden', posted: '3-days' });
    expect(board(found, 'indeed')).toEqual({
      at: 'https://se.indeed.com/jobs',
      q: 'Harbour pilot',
      l: 'Ystad, Sweden',
      fromage: '3',
    });
  });

  it('reads “remote” in Where as the way of working, and the rest as the place', () => {
    const anywhere = otherBoards({ role: 'Harbour pilot', where: 'remote' });
    expect(board(anywhere, 'linkedin')).toEqual({
      at: 'https://www.linkedin.com/jobs/search/',
      keywords: 'Harbour pilot',
      f_WT: '2',
    });
    expect(board(anywhere, 'indeed')).toMatchObject({ q: 'Harbour pilot', l: 'Remote' });
    expect(board(anywhere, 'wellfound')['at']).toBe('https://wellfound.com/remote');

    const inSweden = otherBoards({ role: 'Harbour pilot', where: 'Remote, Sweden' });
    expect(board(inSweden, 'linkedin')).toMatchObject({ location: 'Sweden', f_WT: '2' });
    // Indeed's place is only a place, so "remote" goes with the words.
    expect(board(inSweden, 'indeed')).toMatchObject({
      at: 'https://se.indeed.com/jobs',
      q: 'Harbour pilot remote',
      l: 'Sweden',
    });
    expect(board(otherBoards({ work: 'remote', where: 'Ystad' }), 'indeed')).toMatchObject({
      q: 'remote',
      l: 'Ystad',
    });
    expect(board(otherBoards({ work: 'remote' }), 'wellfound')['at']).toBe(
      'https://wellfound.com/remote',
    );
  });

  it('opens Wellfound’s own job search, as its pages are for the roles it lists', () => {
    expect(otherBoards({ role: 'Harbour pilot', where: 'Ystad' }).jobs[2]).toEqual({
      board: 'wellfound',
      href: 'https://wellfound.com/jobs',
    });
  });

  it('opens Work at a Startup’s jobs of every kind, with the words of the role', () => {
    const at = 'https://www.workatastartup.com/jobs';
    const pilots = otherBoards({ role: 'Harbour pilot', where: 'Ystad' });
    expect(board(pilots, 'workatastartup')).toEqual({ at, role: 'all', q: 'Harbour pilot' });
    const anywhere = otherBoards({ work: 'remote' });
    expect(board(anywhere, 'workatastartup')).toEqual({ at, role: 'all' });
  });

  it('takes Indeed’s site from the profile’s country where Where names none', () => {
    expect(
      board(otherBoards({ role: 'Deck officer', where: 'Ystad' }, { country: 'GB' }), 'indeed')[
        'at'
      ],
    ).toBe('https://uk.indeed.com/jobs');
    expect(board(otherBoards({ role: 'Deck officer' }), 'indeed')['at']).toBe(
      'https://www.indeed.com/jobs',
    );
    expect(indeedHost('se')).toBe('se.indeed.com');
    expect(indeedHost('MY')).toBe('malaysia.indeed.com');
    expect(indeedHost('US')).toBe('www.indeed.com');
    // A country Indeed has no site for.
    expect(indeedHost('IS')).toBe('www.indeed.com');
    expect(indeedHost(undefined)).toBe('www.indeed.com');
  });

  it('looks for posts saying they’re hiring for the role, with the place, newest first', () => {
    const found = otherBoards({ role: 'Harbour pilot', where: 'Ystad, remote' });
    const [linkedin, x] = found.posts ?? [];
    expect(linkedin?.site).toBe('linkedin');
    expect(query(linkedin?.href)).toEqual({
      at: 'https://www.linkedin.com/search/results/content/',
      keywords: 'hiring "Harbour pilot" Ystad remote',
      sortBy: '"date_posted"',
    });
    expect(x?.site).toBe('x');
    expect(query(x?.href)).toEqual({
      at: 'https://x.com/search',
      q: 'hiring "Harbour pilot" Ystad remote',
      f: 'live',
    });
  });

  it('looks for a company named after “at” by its name, beside the words before it', () => {
    const its = (role: string) => {
      const found = otherBoards({ role });
      const posts = query(found.posts?.[1]?.href)['q'];
      return [board(found, 'linkedin')['keywords'], board(found, 'indeed')['q'], posts];
    };
    expect(its('at Harbour Ferries')).toEqual([
      ...['Harbour Ferries', 'Harbour Ferries', 'hiring "Harbour Ferries"'],
    ]);
    expect(its(' Night purser  At Harbour Ferries')).toEqual([
      ...['Night purser Harbour Ferries', 'Night purser Harbour Ferries'],
      'hiring "Night purser" "Harbour Ferries"',
    ]);
    expect(its('cook at Look at Kelpwick')[2]).toBe('hiring "cook" "Look at Kelpwick"');
    expect(its('cook at AT & Tide')[2]).toBe('hiring "cook" "AT & Tide"');
    expect(its('at Andrew')[0]).toBe('Andrew');
    // A job's own title is a phrase of its own, with whatever "at" is in it.
    const titled = (title: string, role?: string) => {
      const each = otherBoards({ title, ...(role !== undefined && { role }) });
      return [board(each, 'linkedin')['keywords'], query(each.posts?.[1]?.href)['q']];
    };
    expect(titled('Night “Cook”', 'at Kelpline')).toEqual([
      'Night Cook Kelpline',
      'hiring "Night Cook" "Kelpline"',
    ]);
    expect(titled('Night Cook, Work at Sea', 'boats at Kelpline')).toEqual([
      'Night Cook, Work at Sea boats Kelpline',
      'hiring "Night Cook, Work at Sea" "boats" "Kelpline"',
    ]);
    expect(titled('Work at Sea')).toEqual(['Work at Sea', 'hiring "Work at Sea"']);
    const whole = ['Boat hand', 'at', 'Cook at', 'At-sea cook'];
    for (const role of [...whole, 'AT & Tide', 'AT and Tide', 'AT + Tide']) {
      expect(its(role)).toEqual([role, role, `hiring "${role}"`]);
    }
  });

  it('looks for no posts without a role, and keeps no quotes of the role’s own', () => {
    const placeOnly = otherBoards({ where: 'Ystad' });
    expect(placeOnly.posts).toBeUndefined();
    expect(board(placeOnly, 'linkedin')).toEqual({
      at: 'https://www.linkedin.com/jobs/search/',
      location: 'Ystad',
    });
    const quoted = otherBoards({ role: '“Deck  officer"' });
    expect(query(quoted.posts?.[1]?.href)['q']).toBe('hiring "Deck officer"');
  });

  it('takes “All countries” in Where as no place, with “remote” beside it still said', () => {
    for (const where of ['All countries', 'everywhere']) {
      expect(otherBoards({ role: 'Harbour pilot', where })).toEqual(
        otherBoards({ role: 'Harbour pilot' }),
      );
    }
    expect(otherBoards({ role: 'Harbour pilot', where: 'Remote, All countries' })).toEqual(
      otherBoards({ role: 'Harbour pilot', where: 'remote' }),
    );
  });

  it('takes the place said beside it', () => {
    for (const [where, place] of [
      ['Everywhere in Germany', 'Germany'],
      ['Kiel, all countries', 'Kiel'],
      ['Cologne, all countries', 'Cologne'],
      ['Remote, everywhere in Germany', 'Germany, remote'],
      // Either will do, and one of them is everywhere.
      ['Germany or everywhere', ''],
    ] as const) {
      expect(otherBoards({ role: 'Harbour pilot', where }), where).toEqual(
        otherBoards({ role: 'Harbour pilot', where: place }),
      );
    }
    expect(takesWords({ where: 'Kiel, all countries' })).toBe(true);
  });

  it('leaves out level, pay and where a job was found, which no board takes the same way', () => {
    const plain = otherBoards({ role: 'Harbour pilot' });
    const more = otherBoards({
      role: 'Harbour pilot',
      levels: ['senior'],
      pay: { atLeast: 50_000, currency: 'SEK' },
      showsPay: true,
      foundOn: 'Lever',
    });
    expect(more).toEqual(plain);
  });
});

describe('what goes to the other boards', () => {
  it('takes a search with words in "Role or company" or "Where", not a filter alone', () => {
    expect(takesWords({ role: 'Harbour pilot' })).toBe(true);
    expect(takesWords({ where: 'Ystad' })).toBe(true);
    expect(takesWords({ title: 'Harbour Pilot' })).toBe(true);
    expect(takesWords({ work: 'remote', posted: 'week' })).toBe(false);
    expect(takesWords({ role: '  ', where: '"' })).toBe(false);
    expect(takesWords({ where: 'All countries' })).toBe(false);
    expect(takesWords({ where: 'Remote, All countries' })).toBe(true);
  });

  const living = (location: Partial<Profile['contact']['location']>, phone = '') =>
    Profile.parse({
      id: 'p',
      createdAt: 0,
      updatedAt: 0,
      name: 'Pilotage roles',
      contact: { phone, location },
    });

  it("reads the profile's country by its name or its code", () => {
    expect(countryOfProfile(living({ country: 'Sweden' }))).toBe('SE');
    expect(countryOfProfile(living({ country: 'SE' }))).toBe('SE');
    expect(countryOfProfile(living({ country: 'SWE' }))).toBe('SE');
    expect(countryOfProfile(living({ country: 'Atlantis' }))).toBeUndefined();
  });

  it('takes the country from the state where the profile names none', () => {
    expect(countryOfProfile(living({ region: 'Oregon' }))).toBe('US');
    expect(countryOfProfile(living({ region: 'WA' }, '+61 400 000 000'))).toBe('AU');
    expect(countryOfProfile(living({}))).toBeUndefined();
  });
});
