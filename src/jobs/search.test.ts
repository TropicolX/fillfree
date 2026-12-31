import { describe, expect, it, vi } from 'vitest';
import type { Region } from '../job-board/job';
import type { ListedJob, Said } from '../job-board/listed';
import { Job, SAVED_FROM_PAGE, type JobInput } from './job';
import {
  askingOnlyFor,
  currenciesAmong,
  finder,
  languageWords,
  MOVING,
  type Moving,
  movingAmong,
  namedAfterAt,
  isInAnyCountry,
  isSet,
  levelOf,
  matches,
  mayFind,
  payWords,
  readAhead,
  searchFrom,
  searchQuery,
  sourcesAmong,
  workingOf,
  yearly,
  type AskedSearch,
  type JobSearch,
} from './search';

/* Made-up jobs, as the feed keeps them, and what the Jobs page's search finds among them. */

const NOW = Date.UTC(2026, 11, 10, 12);
const DAY = 24 * 60 * 60 * 1000;

let made = 0;
/** A job as the feed keeps it, from the parts a test cares about; in `countries`, on the board. */
function job({
  countries,
  ...parts
}: Partial<JobInput> & { countries?: string[] } = {}): ListedJob {
  made += 1;
  const kept = Job.parse({
    id: `j${String(made)}`,
    createdAt: 1,
    updatedAt: 1,
    source: 'greenhouse',
    sourceId: `northwind/${String(made)}`,
    title: 'Fleet Planner',
    company: 'Northwind Freight',
    place: 'Ystad, Sweden',
    listing: `https://job-boards.greenhouse.io/northwind/jobs/${String(made)}`,
    ...parts,
  });
  if (countries === undefined) return kept;
  return { ...kept, said: { countries, regions: [], remote: false } };
}

/** Which of the jobs a search finds, by title. */
const found = (jobs: readonly ListedJob[], search: JobSearch) =>
  jobs.filter((each) => matches(each, search, NOW)).map(({ title }) => title);

describe('reading the jobs ahead of a search', () => {
  /** Jobs that count each time a title or a place is read. */
  function counted(count: number) {
    const [titles, places] = [vi.fn(() => 'Harbour Pilot'), vi.fn(() => 'Remote, Ystad')];
    const jobs = Array.from({ length: count }, () =>
      Object.defineProperties(job(), { title: { get: titles }, place: { get: places } }),
    );
    return { titles, places, jobs };
  }

  it('leaves a search nothing to read, and lets the page draw as it goes', async () => {
    const { titles, places, jobs } = counted(40);
    // Every look at the clock finds 3 ms gone: the page is let draw after each three jobs.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 3));
    const pauses = vi.spyOn(globalThis, 'setTimeout');
    await readAhead(jobs);
    expect(pauses).toHaveBeenCalledTimes(13);

    const reads = [titles.mock.calls.length, places.mock.calls.length];
    expect(Math.min(...reads)).toBeGreaterThanOrEqual(40);
    const search: JobSearch = { role: 'pilot', levels: ['mid'], where: 'Ystad', work: 'remote' };
    expect(jobs.filter((one) => matches(one, search, NOW))).toHaveLength(40);
    expect([titles.mock.calls.length, places.mock.calls.length]).toEqual(reads);
  });

  it('stops once its signal is', async () => {
    const { titles, jobs } = counted(40);
    const gone = new AbortController();
    vi.spyOn(performance, 'now').mockImplementation(() => {
      gone.abort();
      return 0;
    });
    await readAhead(jobs, gone.signal);
    expect(titles).not.toHaveBeenCalled();
  });
});

describe('what the Jobs page’s search finds', () => {
  it('finds each word of a role at the start of a word in the title or company, any case or accent', () => {
    const jobs = [
      job({ title: 'Product Designer' }),
      job({ title: 'Fleet Planner', company: 'Désign Werft' }),
      job({ title: 'Deck Hand' }),
    ];
    expect(found(jobs, { role: 'design' })).toEqual(['Product Designer', 'Fleet Planner']);
    expect(found(jobs, { role: 'DESIGN product' })).toEqual(['Product Designer']);
    // A word inside another isn't the start of one.
    expect(found(jobs, { role: 'signer' })).toEqual([]);
    expect(found(jobs, { role: '  ' })).toEqual(['Product Designer', 'Fleet Planner', 'Deck Hand']);
  });

  it('finds the jobs at one company, by its name but for its legal form', () => {
    const jobs = [
      job({ title: 'Fleet Planner', company: 'Northwind' }),
      job({ title: 'Purser', company: 'nørthwind, Inc.' }),
      job({ title: 'Cook', company: 'Northwind Freight' }),
      job({ title: 'Northwind Pilot', company: 'Kelpline' }),
    ];
    const at = (asked: AskedSearch) => jobs.filter(finder(asked, NOW)).map(({ title }) => title);
    expect(at({ company: 'northwind' })).toEqual(['Fleet Planner', 'Purser']);
    expect(at({ company: 'northwind', role: 'planner' })).toEqual(['Fleet Planner']);
    expect(at({ company: 'kelpline', role: 'planner' })).toEqual([]);
  });

  it('reads each way its words may name a company after “at”', () => {
    expect(namedAfterAt('at Northwind')).toEqual([{ role: '', company: 'northwind' }]);
    expect(namedAfterAt(' Night cook AT  Pilot & Søner, Ltd. ')).toEqual([
      { role: 'Night cook', company: 'pilot and soner' },
    ]);
    expect(namedAfterAt('cook at Look at Kelpwick')).toEqual([
      { role: 'cook', company: 'look at kelpwick' },
      { role: 'cook at Look', company: 'kelpwick' },
    ]);
    for (const words of [
      undefined,
      'Northwind',
      'at',
      'cook at ',
      'at !',
      'boat hand',
      'at-sea cook',
    ]) {
      expect(namedAfterAt(words), words).toEqual([]);
    }
  });

  it('may find one job alone by its words, or at a company they could name', () => {
    const its = job({ title: 'Night Cook', company: 'Northwind' });
    const may = (search: JobSearch) => mayFind(search, NOW, () => ['Swedish'])(its);
    expect(may({ role: 'at northwind' })).toBe(true);
    expect(may({ role: 'cook at Northwind' })).toBe(true);
    expect(may({ role: 'cook northwind' })).toBe(true);
    expect(may({ role: 'pilot at Northwind' })).toBe(false);
    expect(may({ role: 'at north' })).toBe(false);
    // All of the words may be its name, typed another way than it's listed.
    expect(may({ role: 'Northwind Ltd' })).toBe(true);
    expect(may({ role: 'North Ltd' })).toBe(false);
    expect(may({ role: 'Northwind Ltd', where: 'Leeds' })).toBe(false);
    expect(may({ role: ' ! ' })).toBe(true);
    expect(may({ role: 'at Northwind', where: 'Leeds' })).toBe(false);
    expect(may({ role: 'at Northwind', languages: ['English'] })).toBe(false);
  });

  it('finds where in the place, and “remote” as a job said to be remote', () => {
    const jobs = [
      job({ title: 'In Ystad', place: 'Ystad, Sweden' }),
      job({ title: 'Remote by its board', place: 'Sweden', workplace: 'remote' }),
      job({ title: 'Remote in its place', place: 'Remote - Europe' }),
      job({ title: 'On site in Malmö', place: 'Malmö, Sweden', workplace: 'onsite' }),
    ];
    expect(found(jobs, { where: 'sweden' })).toEqual([
      'In Ystad',
      'Remote by its board',
      'On site in Malmö',
    ]);
    expect(found(jobs, { where: 'malmo' })).toEqual(['On site in Malmö']);
    expect(found(jobs, { where: 'Remote' })).toEqual([
      'Remote by its board',
      'Remote in its place',
    ]);
    expect(found(jobs, { where: 'remote sweden' })).toEqual(['Remote by its board']);
  });

  it('finds a country by its name in the jobs there, however their places are written', () => {
    const jobs = [
      job({ title: 'Only its town', place: 'Kiel', countries: ['DE'] }),
      job({ title: 'In full', place: 'Kiel, Germany', countries: ['DE'] }),
      job({ title: 'In two', place: 'Ystad; Kiel', countries: ['SE', 'DE'] }),
      job({ title: 'Not from the job board', place: 'Leeds, UK' }),
      job({ title: 'By its country alone', place: 'United Kingdom', countries: ['GB'] }),
      job({ title: 'A state like a country', place: 'Muncie, Indiana', countries: ['US'] }),
    ];
    expect(found(jobs, { where: 'Germany' })).toEqual(['Only its town', 'In full', 'In two']);
    expect(found(jobs, { where: 'kiel germany' })).toEqual(['Only its town', 'In full', 'In two']);
    expect(found(jobs, { where: 'Hamburg, Germany' })).toEqual([]);
    expect(found(jobs, { where: 'united kingdom' })).toEqual([
      'Not from the job board',
      'By its country alone',
    ]);
    expect(found(jobs, { where: 'uk' })).toEqual([
      'Not from the job board',
      'By its country alone',
    ]);
    // While it's typed, a name is words like any other; whole, it's that country alone.
    expect(found(jobs, { where: 'indi' })).toEqual(['A state like a country']);
    expect(found(jobs, { where: 'india' })).toEqual([]);
  });

  it('finds the jobs in any of several countries', () => {
    const jobs = [
      job({ title: 'In Sweden', place: 'Ystad', countries: ['SE'] }),
      job({ title: 'In Germany', place: 'Kiel', countries: ['DE'], workplace: 'remote' }),
      job({ title: 'In Norway', place: 'Bergen, Norway' }),
    ];
    expect(found(jobs, { where: 'Sweden, Norway' })).toEqual(['In Sweden', 'In Norway']);
    expect(found(jobs, { where: 'germany or norway' })).toEqual(['In Germany', 'In Norway']);
    expect(found(jobs, { where: 'remote sweden germany' })).toEqual(['In Germany']);
  });

  it('finds the jobs in either of two towns, or in one or a country', () => {
    const jobs = [
      job({ title: 'In Kiel', place: 'Kiel, Germany' }),
      job({ title: 'In Ystad', place: 'Ystad, Sweden', workplace: 'remote' }),
      job({ title: 'In Bend', place: 'Bend, OR', countries: ['US'] }),
      job({ title: 'At home', place: 'Remote' }),
    ];
    expect(found(jobs, { where: 'kiel or ystad' })).toEqual(['In Kiel', 'In Ystad']);
    expect(found(jobs, { where: 'Kiel, Germany and Sweden' })).toEqual(['In Kiel', 'In Ystad']);
    expect(found(jobs, { where: 'Hamburg or Sweden' })).toEqual(['In Ystad']);
    expect(found(jobs, { where: 'Bend, OR' })).toEqual(['In Bend']);
    expect(found(jobs, { where: 'bend, or' })).toEqual(['In Bend']);
    expect(found(jobs, { where: 'remote, Kiel or Ystad' })).toEqual(['In Ystad']);
    expect(found(jobs, { where: 'remote or Kiel' })).toEqual(['In Kiel', 'In Ystad', 'At home']);
    expect(found(jobs, { where: 'remote,' })).toEqual(['In Ystad', 'At home']);
  });

  it('finds a town by any of its names, whichever a job’s place has', () => {
    const jobs = [
      job({ title: 'By one name', place: 'Cologne, Germany' }),
      job({ title: 'By another', place: 'Köln' }),
      job({ title: 'In two places', place: 'Kiel; Koeln / Bonn' }),
      job({ title: 'In a town like it', place: 'Kölnerberg' }),
      job({ title: 'In Florida', place: 'Naples, FL' }),
      job({ title: 'In Italy', place: 'Napoli' }),
      job({ title: 'In Romania', place: 'Bucharest, Romania' }),
      job({ title: 'In Louisiana', place: 'Kelpwick, LA' }),
      job({ title: 'In Los Angeles', place: 'Los Angeles, CA' }),
      job({ title: 'In LA', place: 'LA, CA' }),
      job({ title: 'In a town by its start', place: 'Lafjord, CA' }),
      job({ title: 'By its two halves', place: 'Angeles; Los Kelpwick' }),
    ];
    const cologne = ['By one name', 'By another', 'In two places'];
    for (const where of ['Cologne', 'köln', 'Koeln, Germany or Köln']) {
      expect(found(jobs, { where }), where).toEqual(cologne);
    }
    expect(found(jobs, { where: 'Naples' })).toEqual(['In Florida', 'In Italy']);
    expect(found(jobs, { where: 'Naples, FL' })).toEqual(['In Florida']);
    expect(found(jobs, { where: 'Rome' })).toEqual([]);
    for (const where of ['LA', 'L.A.', 'LA, CA', 'Los Angeles', 'Los Angeles, CA']) {
      expect(found(jobs, { where }), where).toEqual(['In Los Angeles', 'In LA']);
    }
    expect(found(jobs, { where: 'Kelpwick, LA' })).toEqual(['In Louisiana']);
  });

  it('finds a town’s jobs with its state said another way or not at all, and a state’s', () => {
    const jobs = [
      job({ title: 'By its code', place: 'Kelpwick, NV', countries: ['US'] }),
      job({ title: 'By its name', place: 'Kelpwick, Nevada', countries: ['US'] }),
      job({ title: 'By its town', place: 'Kelpwick', countries: ['US'], workplace: 'remote' }),
      job({ title: 'In another state', place: 'Kelpwick, UT', countries: ['US'] }),
      job({ title: 'In another country', place: 'Kelpwick', countries: ['NO'] }),
      job({ title: 'In the state', place: 'Reno', countries: ['US'], workplace: 'remote' }),
    ];
    const find = (where: string) => found(jobs, { where });
    expect(find('Kelpwick, NV')).toEqual(['By its code', 'By its name', 'By its town']);
    expect(find('Remote, Kelpwick, NV')).toEqual(['By its town']);
    expect(find('Nevada')).toEqual(['By its code', 'By its name', 'In the state']);
    expect(find('Remote, Nevada')).toEqual(['In the state']);
    expect(find('Kelpwick, NV or Norway')).toEqual([
      'By its code',
      'By its name',
      'By its town',
      'In another country',
    ]);
    // A state's name can be a town's or a country's, which is found as before.
    const both = [
      job({ title: 'In the state', place: 'Macon, GA', countries: ['US'] }),
      job({ title: 'In the country', place: 'Batumi', countries: ['GE'] }),
    ];
    expect(found(both, { where: 'Georgia' })).toEqual(['In the state', 'In the country']);
  });

  it('finds “St”, “Ft” and “Mt” before a name written out, and the other way about', () => {
    const jobs = [
      job({ title: 'Short', place: 'St. Kelp, MN' }),
      job({ title: 'Written out', place: 'Saint Kelp, Minnesota' }),
      job({ title: 'A fort', place: 'Ft Kelp, TX' }),
      job({ title: 'A mount', place: 'Mount Kelp, NJ' }),
      job({ title: 'In Montana', place: 'Fjordvik, MT' }),
      job({ title: 'In Montana’s Kelp', place: 'Kelp, MT' }),
    ];
    const find = (where: string) => found(jobs, { where });
    expect(find('Saint Kelp')).toEqual(['Short', 'Written out']);
    expect(find('St. Kelp, MN')).toEqual(['Short', 'Written out']);
    expect(find('Fort Kelp')).toEqual(['A fort']);
    expect(find('Mt. Kelp')).toEqual(['A mount', 'In Montana’s Kelp']);
    // Alone, or before another word, one is a state's or only being typed.
    expect(find('MT')).toEqual(['In Montana', 'In Montana’s Kelp']);
    expect(find('Mount')).toEqual(['A mount']);
    expect(find('Mount Kelp')).toEqual(['A mount']);
    expect(find('Kelp MT')).toEqual(['In Montana’s Kelp']);
  });

  it('finds a place with a country’s name that isn’t the country, by its own words', () => {
    const jobs = [
      job({ title: 'In the state', place: 'Macon, Georgia', countries: ['US'] }),
      job({ title: 'In the country', place: 'Batumi', countries: ['GE'] }),
      job({ title: 'In New Mexico', place: 'Taos, New Mexico', countries: ['US'] }),
      job({ title: 'In New South Wales', place: 'Dubbo, New South Wales', countries: ['AU'] }),
    ];
    expect(found(jobs, { where: 'georgia' })).toEqual(['In the state', 'In the country']);
    expect(found(jobs, { where: 'mexico' })).toEqual([]);
    expect(found(jobs, { where: 'new mexico' })).toEqual(['In New Mexico']);
    expect(found(jobs, { where: 'New South Wales' })).toEqual(['In New South Wales']);
  });

  it('finds a remote job by the country it’s open to, by name or as a part of the world it’s in', () => {
    const board = (title: string, countries: string[], regions: Region[], remote = true) => ({
      ...job({ title, place: '' }),
      said: { countries, regions, remote },
    });
    const jobs: ListedJob[] = [
      board('In Sweden', ['DE', 'SE'], []),
      board('In Norway', ['NO'], []),
      board('In the EU', [], ['EU']),
      board('In EMEA', ['US'], ['emea']),
      board('In APAC', [], ['apac']),
      board('Anywhere', [], ['anywhere']),
      board('Nowhere said', [], []),
      board('In an office', ['SE'], [], false),
      job({ title: 'Not on the board: Sweden', place: 'Remote, Sweden' }),
      job({ title: 'Not on the board: Europe', place: 'Remote (Europe)' }),
      job({ title: 'Not on the board: anywhere', place: 'Remote, anywhere' }),
      job({ title: 'Not on the board: anywhere in Norway', place: 'Remote, anywhere in Norway' }),
      job({ title: 'Not on the board: unsaid', place: 'Remote' }),
    ];
    const from = (code: string) => found(jobs, { work: 'remote', from: code });
    expect(from('SE')).toEqual([
      'In Sweden',
      'In the EU',
      'In EMEA',
      'Anywhere',
      'Not on the board: Sweden',
      'Not on the board: Europe',
      'Not on the board: anywhere',
    ]);
    expect(from('NG')).toEqual(['In EMEA', 'Anywhere', 'Not on the board: anywhere']);
    expect(from('NZ')).toEqual(['In APAC', 'Anywhere', 'Not on the board: anywhere']);
  });

  it('finds no remote job by a country its place rules out, and any by a few countries’ name', () => {
    const said = { countries: [], regions: ['anywhere' as const], remote: true };
    const jobs: ListedJob[] = [
      { ...job({ title: 'Not the US', place: 'Remote, worldwide except the US' }), said },
      job({ title: 'Not the US, off the board', place: 'Remote, worldwide except the US' }),
      job({ title: 'Not Germany', place: 'Remote, anywhere excluding Germany' }),
      job({ title: 'Not the EU', place: 'Remote, worldwide (outside the EU), Kenya' }),
      job({ title: 'Not Austria', place: 'Remote, DACH (not available in Austria)' }),
      job({ title: 'Not Europe', place: 'Remote, anywhere except Europe' }),
      job({ title: 'In the Nordics', place: 'Remote, Nordics' }),
    ];
    const from = (code: string) => found(jobs, { work: 'remote', from: code });
    expect(from('US')).toEqual(['Not Germany', 'Not the EU', 'Not Europe']);
    expect(from('DE')).toEqual(['Not the US', 'Not the US, off the board', 'Not Austria']);
    expect(from('AT')).toEqual(['Not the US', 'Not the US, off the board', 'Not Germany']);
    expect(from('SE')).toEqual([
      'Not the US',
      'Not the US, off the board',
      'Not Germany',
      'In the Nordics',
    ]);
    // Nor is it there by name.
    expect(found(jobs, { where: 'United States' })).toEqual([]);
    expect(found(jobs, { where: 'Austria' })).toEqual([]);
    expect(found(jobs, { where: 'Kenya' })).toEqual(['Not the EU']);
    expect(found(jobs, { where: 'Sweden' })).toEqual(['In the Nordics']);
  });

  it('finds a part of the world in each of its countries’ jobs, and those open to it', () => {
    const board = (title: string, countries: string[], regions: Region[] = []) => ({
      ...job({ title, place: '' }),
      said: { countries, regions, remote: false },
    });
    const jobs: ListedJob[] = [
      board('In Sweden', ['SE']),
      board('In Leeds or New York', ['US', 'GB']),
      board('In Australia', ['AU']),
      board('In Japan', ['JP']),
      board('In Mexico', ['MX']),
      board('Open to the EU', [], ['EU']),
      board('Open to EMEA', [], ['emea']),
      board('Open to APAC', [], ['apac']),
      board('Open to Africa', [], ['africa']),
      board('Open to anywhere', [], ['anywhere']),
      board('Nowhere said', []),
      job({ title: 'Not on the board: Norway', place: 'Bergen, Norway' }),
      job({ title: 'Not on the board: Europe', place: 'Remote (Europe)' }),
      job({ title: 'Not on the board: the Nordics', place: 'Remote, Nordics' }),
      job({ title: 'Not on the board: a town', place: 'Ystad' }),
    ];
    const near = [
      'In Sweden',
      'Open to the EU',
      'Open to EMEA',
      'Open to anywhere',
      'Not on the board: Norway',
      'Not on the board: Europe',
      'Not on the board: the Nordics',
    ];
    expect(found(jobs, { where: 'the EU' })).toEqual(near);
    expect(found(jobs, { where: 'europe' })).toEqual([
      'In Sweden',
      'In Leeds or New York',
      ...near.slice(1),
    ]);
    expect(found(jobs, { where: 'Africa' })).toEqual([
      'Open to EMEA',
      'Open to Africa',
      'Open to anywhere',
    ]);
    // Australia is in APAC, but not in Asia, and Mexico isn't in South America.
    expect(found(jobs, { where: 'APAC' })).toEqual([
      'In Australia',
      'In Japan',
      'Open to APAC',
      'Open to anywhere',
    ]);
    expect(found(jobs, { where: 'Asia' })).toEqual([
      'In Japan',
      'Open to APAC',
      'Open to anywhere',
    ]);
    expect(found(jobs, { where: 'South America' })).toEqual(['Open to anywhere']);
    expect(found(jobs, { where: 'the Americas' })).toEqual([
      'In Leeds or New York',
      'In Mexico',
      'Open to anywhere',
    ]);
    expect(found(jobs, { where: 'worldwide' })).toEqual(['Open to anywhere']);
    // A few countries' name finds what each of theirs does.
    expect(found(jobs, { where: 'Nordics' })).toEqual([
      'In Sweden',
      'Not on the board: Norway',
      'Not on the board: the Nordics',
    ]);
    expect(found(jobs, { where: 'Sweden' })).toEqual([
      'In Sweden',
      'Not on the board: the Nordics',
    ]);
    expect(found(jobs, { where: 'Bergen, Europe' })).toEqual(['Not on the board: Norway']);
    expect(found(jobs, { where: 'Asia or Africa' })).toHaveLength(5);

    // One open to all but some of it is there, and one open to none of it isn't.
    const without = [job({ title: 'Not LATAM', place: 'Remote, worldwide except LATAM' })];
    expect(found(without, { where: 'the Americas' })).toEqual(['Not LATAM']);
    expect(found(without, { where: 'South America' })).toEqual([]);
    // The board reads no Middle East in a place, whose own words have it.
    const named = [
      job({ title: 'By its name', place: 'Remote, Middle East' }),
      { ...board('On the board', ['US']), place: 'Remote - US & Middle East' },
      job({ title: 'Ruled out', place: 'Remote, worldwide except the Middle East' }),
      job({ title: 'Less one country', place: 'Remote, Middle East (excluding Iran)' }),
      job({ title: 'Its words apart', place: 'Middle River; East Anglia' }),
      job({ title: 'Europe, less one', place: 'Remote, Europe (excluding the UK)' }),
    ];
    expect(found(named, { where: 'Middle East' })).toEqual([
      'By its name',
      'On the board',
      'Less one country',
    ]);
    expect(found(named, { where: 'Europe' })).toEqual(['Ruled out', 'Europe, less one']);
    const anywhere = [job({ title: 'Anywhere', place: 'Remote, anywhere' })];
    expect(found(anywhere, { where: 'Europe' })).toEqual(['Anywhere']);
    expect(found(anywhere, { where: 'Nordics' })).toEqual([]);
  });

  it('finds a part of a country where the place says so, not everywhere in the country', () => {
    const jobs = [
      job({ title: 'In Wales', place: 'Barry, Wales', countries: ['GB'] }),
      job({ title: 'In a town alone', place: 'Leeds', countries: ['GB'] }),
      job({ title: 'Not from the job board', place: 'Wales, UK' }),
      job({ title: 'In New South Wales', place: 'Dubbo, New South Wales', countries: ['AU'] }),
      job({ title: 'In Ireland', place: 'Cork', countries: ['IE'] }),
      job({ title: 'In Northern Ireland', place: 'Bangor, Northern Ireland', countries: ['GB'] }),
    ];
    expect(found(jobs, { where: 'wales' })).toEqual(['In Wales', 'Not from the job board']);
    expect(found(jobs, { where: 'barry wales' })).toEqual(['In Wales']);
    expect(found(jobs, { where: 'Wales or Ireland' })).toEqual([
      'In Wales',
      'Not from the job board',
      'In Ireland',
    ]);
    expect(found(jobs, { where: 'northern ireland' })).toEqual(['In Northern Ireland']);
    expect(found(jobs, { where: 'uk' })).toEqual([
      'In Wales',
      'In a town alone',
      'Not from the job board',
      'In Northern Ireland',
    ]);
  });

  it('finds a way of working as the board says it, or where it doesn’t, as the place does', () => {
    expect(workingOf({ workplace: 'onsite', place: 'Remote' })).toBe('onsite');
    expect(workingOf({ workplace: undefined, place: 'London (Hybrid)' })).toBe('hybrid');
    expect(workingOf({ workplace: undefined, place: 'Remote, EU' })).toBe('remote');
    // Nothing says a place alone is on site.
    expect(workingOf({ workplace: undefined, place: 'Oslo, Norway' })).toBeUndefined();
    const jobs = [
      job({ title: 'Hybrid', workplace: 'hybrid' }),
      job({ title: 'Hybrid by its place', place: 'Hybrid - Bergen' }),
      job({ title: 'Unsaid', place: 'Bergen' }),
    ];
    expect(found(jobs, { work: 'hybrid' })).toEqual(['Hybrid', 'Hybrid by its place']);
    expect(found(jobs, { work: 'onsite' })).toEqual([]);
  });

  it('finds each job that can be done from home as remote, one with an office beside it too', () => {
    const board = (remote: boolean, parts: Partial<JobInput>): ListedJob => ({
      ...job(parts),
      said: { countries: ['NO'], regions: [], remote },
    });
    const jobs = [
      board(true, { title: 'Either', place: 'Bergen; Remote, Norway', workplace: 'hybrid' }),
      board(true, { title: 'Home based', place: 'Home based - Norway' }),
      board(false, { title: 'In the office', place: 'Bergen', workplace: 'onsite' }),
      board(false, { title: 'Unsaid', place: 'Bergen' }),
      job({ title: 'Not on the board', place: 'Remote', workplace: 'remote' }),
    ];
    const home = ['Either', 'Home based', 'Not on the board'];
    expect(found(jobs, { work: 'remote' })).toEqual(home);
    expect(found(jobs, { where: 'remote' })).toEqual(home);
    // It's hybrid still.
    expect(found(jobs, { work: 'hybrid' })).toEqual(['Either']);
    expect(found(jobs, { where: 'remote', work: 'hybrid' })).toEqual(['Either']);
  });

  it('reads a level from the title’s words, the highest first, and mid-level from none', () => {
    const levels = {
      'Harbour Operations Intern': 'intern',
      'Summer Internship, Routes': 'intern',
      'Graduate Intern, Tides': 'intern',
      'Graduate Fleet Planner': 'graduate',
      'Junior Fleet Planner (New Grad)': 'graduate',
      'Early Career Berth Planner': 'graduate',
      'Route Planner, 2027 Start': 'graduate',
      'Tide Modeller, Campus': 'graduate',
      'Early Talent: Route Planner': 'graduate',
      'Tide Modeller, College Program': 'graduate',
      // Not a graduate's job, but one with them.
      'Campus Recruiter': 'mid',
      'Early Careers Partner, Harbours': 'mid',
      'Early Talent Program Manager': 'mid',
      'Campus Talent Acquisition, Ports': 'mid',
      'Early Talent Sourcer': 'mid',
      'Graduate Product Manager': 'graduate',
      'Campus Recruitment: Route Planner': 'graduate',
      'Fresher Tide Modeller': 'graduate',
      'Freshers: Route Planner': 'graduate',
      'Jr. Deck Officer': 'junior',
      'Apprentice Rigger': 'junior',
      'Rigging Apprenticeship': 'junior',
      'Harbour Traineeships, Autumn': 'junior',
      'Trainees, Deck Crew': 'junior',
      'Apprenticeship Scheme: Rigger': 'junior',
      // Nor is whoever runs an apprenticeship on it.
      'Apprenticeship Coordinator': 'mid',
      'Apprenticeship Programme Manager': 'mid',
      'Traineeship Adviser': 'mid',
      'Entry-level Dispatcher': 'junior',
      'Sonar Engineer I': 'junior',
      'Tide Developer 1, Moorings': 'junior',
      'Associate Sonar Engineer': 'junior',
      'Associate, Route Pricing': 'mid',
      'Sonar Engineer II': 'mid',
      'Fleet Planner, College Quay': 'mid',
      'Fleet Planner, University Pier': 'mid',
      'Fleet Planner': 'mid',
      'Berth Manager': 'mid',
      'International Freight Planner': 'mid',
      'Sr Fleet Planner': 'senior',
      'Senior Staff Engineer': 'lead',
      'Staff Software Engineer': 'lead',
      'Staff Accountant': 'mid',
      'Staff Nurse, Harbour Clinic': 'mid',
      'Lead Generation Representative': 'mid',
      'Lead Pilot': 'lead',
      'Principal Engineer': 'lead',
      'Senior Director, Operations': 'director',
      'Head of Routes': 'director',
      'VP Engineering': 'director',
    } as const;
    for (const [title, level] of Object.entries(levels)) {
      expect([title, levelOf(title)]).toEqual([title, level]);
    }
    const jobs = [job({ title: 'Senior Fleet Planner' }), job({ title: 'Fleet Planner' })];
    expect(found(jobs, { levels: ['senior'] })).toEqual(['Senior Fleet Planner']);
    expect(found(jobs, { levels: ['mid'] })).toEqual(['Fleet Planner']);
    expect(found(jobs, { levels: ['intern', 'mid', 'senior'] })).toEqual([
      'Senior Fleet Planner',
      'Fleet Planner',
    ]);
    expect(found(jobs, { levels: ['intern', 'junior'] })).toEqual([]);
  });

  it('takes a job whose title says no level for a junior’s where a year or less is asked for', () => {
    const said: [string, number | undefined, string][] = [
      ['Fleet Planner', 0, 'junior'],
      ['Fleet Planner', 1, 'junior'],
      ['Fleet Planner', 2, 'mid'],
      ['Fleet Planner', undefined, 'mid'],
      // What the title says counts first, and a second rung is past a first job.
      ['Senior Fleet Planner', 1, 'senior'],
      ['Graduate Fleet Planner', 0, 'graduate'],
      ['Sonar Engineer II', 1, 'mid'],
      ['Tide Developer 3', 0, 'mid'],
    ];
    for (const [title, years, level] of said) {
      expect([title, years, levelOf(title, years)]).toEqual([title, years, level]);
    }
    const board = job({ title: 'On the board', countries: ['SE'] });
    const asksOne = { ...board, said: { countries: [], regions: [], remote: false, years: 1 } };
    expect(found([asksOne, job({ title: 'Not on it' })], { levels: ['junior'] })).toEqual([
      'On the board',
    ]);
  });

  it('finds pay at least an amount a year in one currency, from any span, the top of its range', () => {
    expect(yearly({ currency: 'GBP', min: 30, max: 40, per: 'hour' })).toBe(83_200);
    expect(yearly({ currency: 'GBP', min: 4000, per: 'month' })).toBe(48_000);
    const jobs = [
      job({ title: 'Hourly', pay: { currency: 'GBP', min: 30, max: 40, per: 'hour' } }),
      job({ title: 'Monthly', pay: { currency: 'GBP', min: 4000, per: 'month' } }),
      job({ title: 'In euros', pay: { currency: 'EUR', min: 90_000, per: 'year' } }),
      job({ title: 'No pay shown' }),
    ];
    expect(found(jobs, { pay: { atLeast: 50_000, currency: 'GBP' } })).toEqual(['Hourly']);
    expect(found(jobs, { pay: { atLeast: 48_000, currency: 'GBP' } })).toEqual([
      'Hourly',
      'Monthly',
    ]);
    // No exchange rates: a job paid in another currency isn't found by an amount.
    expect(found(jobs, { pay: { atLeast: 1, currency: 'USD' } })).toEqual([]);
    expect(found(jobs, { showsPay: true })).toEqual(['Hourly', 'Monthly', 'In euros']);
  });

  it('finds where it was found by the source’s name, on any listing it has', () => {
    const jobs = [
      job({ title: 'On Greenhouse' }),
      job({
        title: 'On Remote OK too',
        alsoOn: [
          { source: 'remote-ok', sourceId: '1138366', listing: 'https://remoteok.com/l/1138366' },
        ],
      }),
      job({ title: 'A job story', source: 'hacker-news', listing: 'https://news.example/1' }),
      job({ title: 'A post', source: 'hn-who-is-hiring', listing: 'https://news.example/2' }),
    ];
    expect(found(jobs, { foundOn: 'Remote OK' })).toEqual(['On Remote OK too']);
    expect(found(jobs, { foundOn: 'Hacker News' })).toEqual(['A job story', 'A post']);
    expect(sourcesAmong(jobs)).toEqual([
      { value: 'Greenhouse', count: 2 },
      { value: 'Hacker News', count: 2 },
      { value: 'Remote OK', count: 1 },
    ]);
  });

  it('names a job saved from a page by its site, and finds it by that name', () => {
    const jobs = [
      job({ title: 'On Greenhouse' }),
      job({
        title: 'Saved',
        source: SAVED_FROM_PAGE,
        sourceId: 'https://careers.northwind.example/jobs/12',
        listing: 'https://careers.northwind.example/jobs/12',
      }),
      job({
        title: 'Saved from LinkedIn too',
        alsoOn: [
          {
            source: SAVED_FROM_PAGE,
            sourceId: 'https://www.linkedin.com/jobs/view/4100000000/',
            listing: 'https://www.linkedin.com/jobs/view/4100000000/',
          },
        ],
      }),
    ];
    expect(found(jobs, { foundOn: 'careers.northwind.example' })).toEqual(['Saved']);
    expect(found(jobs, { foundOn: 'linkedin.com' })).toEqual(['Saved from LinkedIn too']);
    expect(sourcesAmong(jobs)).toEqual([
      { value: 'Greenhouse', count: 2 },
      { value: 'careers.northwind.example', count: 1 },
      { value: 'linkedin.com', count: 1 },
    ]);
  });

  it('finds what was posted within a span, and nothing that doesn’t say when', () => {
    const jobs = [
      job({ title: 'Today', postedAt: NOW - 2 * 60 * 60 * 1000 }),
      job({ title: 'Two days ago', postedAt: NOW - 2 * DAY }),
      job({ title: 'Last month', postedAt: NOW - 20 * DAY }),
      job({ title: 'Unsaid' }),
    ];
    expect(found(jobs, { posted: 'day' })).toEqual(['Today']);
    expect(found(jobs, { posted: '3-days' })).toEqual(['Today', 'Two days ago']);
    expect(found(jobs, { posted: 'month' })).toEqual(['Today', 'Two days ago', 'Last month']);
    expect(found(jobs, {})).toEqual(['Today', 'Two days ago', 'Last month', 'Unsaid']);
  });

  it('finds what every part asks for together', () => {
    const jobs = [
      job({ title: 'Senior Designer', workplace: 'remote', postedAt: NOW - DAY }),
      job({ title: 'Designer', workplace: 'remote', postedAt: NOW - DAY }),
      job({ title: 'Senior Designer, on site', workplace: 'onsite', postedAt: NOW - DAY }),
    ];
    expect(
      found(jobs, { role: 'designer', work: 'remote', levels: ['senior'], posted: 'week' }),
    ).toEqual(['Senior Designer']);
  });

  it('lists the currencies jobs are paid in, the commonest first', () => {
    const pay = (currency: string) => ({ currency, min: 1, per: 'year' }) as const;
    expect(
      currenciesAmong([
        job({ pay: pay('SEK') }),
        job({ pay: pay('USD') }),
        job({ pay: pay('USD') }),
        job(),
      ]),
    ).toEqual(['USD', 'SEK']);
  });
});

describe('the level of a job on the New Grad list', () => {
  it('is a new graduate’s, whatever its title says, but for an internship or a rank', () => {
    const titled = (title: string, source = 'new-grad') => job({ title, source });
    const jobs = [
      titled('Software Engineer'),
      titled('Junior Developer'),
      titled('Software Engineer II, New Grad'),
      titled('Software Engineer Intern'),
      titled('Senior Harbour Engineer'),
      titled('Platform Engineer', 'lever'),
    ];
    expect(found(jobs, { levels: ['graduate'] })).toEqual([
      'Software Engineer',
      'Junior Developer',
      'Software Engineer II, New Grad',
    ]);
    expect(found(jobs, { levels: ['intern', 'senior'] })).toHaveLength(2);
    // Kept from an employer's own board first, and on the list too.
    const on = { source: 'new-grad', sourceId: 'x/4k2', listing: 'https://go.vansh.nyc/4k2' };
    const both = job({ title: 'Platform Engineer', source: 'lever', alsoOn: [on] });
    expect(found([both], { levels: ['graduate'] })).toEqual(['Platform Engineer']);
  });
});

describe('the languages a job asks for', () => {
  const asking = (title: string, ...languages: string[]): ListedJob => ({
    ...job({ title }),
    said: { countries: ['SE'], regions: [], remote: false, ...(languages[0] && { languages }) },
  });
  const jobs = [
    asking('None'),
    asking('Swedish', 'Swedish'),
    asking('Both', 'Swedish', 'Mandarin'),
    asking('German', 'German'),
    // One that isn't on the board, of which nothing is known.
    job({ title: 'Kept' }),
  ];

  it('are English alone, or those they speak too, and one that doesn’t say asks for none', () => {
    expect(found(jobs, { languages: ['English'] })).toEqual(['None', 'Kept']);
    expect(found(jobs, { languages: ['English', 'Swedish'] })).toEqual(['None', 'Swedish', 'Kept']);
    // By any of its names.
    expect(found(jobs, { languages: ['English', 'Chinese', 'Swedish'] })).toContain('Both');
    // Where it's known of one that isn't on the board, by its posting, that counts.
    const known = ({ title, said }: ListedJob) => (title === 'Kept' ? ['German'] : said?.languages);
    const fits = finder({ languages: ['English'] }, NOW, known);
    expect(jobs.filter(fits).map(({ title }) => title)).toEqual(['None']);
  });

  it('are counted over jobs that ask for the same ones, and not where none asks for any', () => {
    const jobs = [
      ...[{ count: 40 }, { asked: ['Swedish'], count: 5 }],
      ...[
        { asked: ['Swedish', 'Mandarin'], count: 3 },
        { asked: ['German'], count: 2 },
      ],
    ];
    expect(askingOnlyFor(jobs, ['English'])).toBe(40);
    expect(askingOnlyFor(jobs, ['English', 'Chinese', 'Swedish'])).toBe(48);
    expect(askingOnlyFor([{ count: 40 }], ['English'])).toBeUndefined();
  });

  it('are kept in the address, English first and with it, and only those there are', () => {
    const read = (address: string) => searchFrom(new URLSearchParams(address)).languages;
    expect(read('language=Swedish&language=German')).toEqual(['English', 'German', 'Swedish']);
    expect(read('language=English')).toEqual(['English']);
    expect(read('language=Elvish')).toBeUndefined();
    expect(read('role=pilot')).toBeUndefined();
    const languages = ['English', 'German'];
    expect(searchQuery({ languages }).toString()).toBe('language=English&language=German');
    expect(isSet({ languages: ['English'] })).toBe(true);
  });

  it('are said as what’s enough, the first two of theirs by name', () => {
    expect(languageWords(['English'])).toBe('Only English');
    expect(languageWords(['English', 'German'])).toBe('English or German');
    expect(languageWords(['English', 'Danish', 'German'])).toBe('English, Danish or German');
    expect(languageWords(['English', 'Danish', 'German', 'Polish'])).toBe('English or 3 others');
  });
});

describe('sponsoring a visa, and help with moving', () => {
  const on = (title: string, said: Pick<Said, 'visa' | 'relocation' | 'licensed'>): ListedJob => ({
    ...job({ title }),
    said: { countries: ['SE'], regions: [], remote: false, ...said },
  });
  const jobs = [
    on('Sponsors', { visa: 'yes' }),
    on('Helps', { relocation: true }),
    on('Both', { visa: 'yes', relocation: true }),
    on('Helps, no visa', { visa: 'no', relocation: true }),
    on('No visa', { visa: 'no' }),
    on('Neither', {}),
    on('Licensed', { licensed: { GB: 'Northwind Freight UK Ltd' } }),
    on('Licensed, no visa', { visa: 'no', licensed: { GB: 'Northwind Freight UK Ltd' } }),
    on('Licensed, helps', { relocation: true, licensed: { NL: 'Northwind Freight B.V.' } }),
    job({ title: 'Not on the board' }),
  ];

  it('is found by what its posting says, or its employer’s licence, counted as it’s found', () => {
    const helps = ['Helps', 'Both', 'Helps, no visa', 'Licensed, helps'];
    const finds = {
      sponsors: ['Sponsors', 'Both'],
      could: ['Sponsors', 'Both', 'Licensed', 'Licensed, helps'],
      helps,
      either: ['Sponsors', ...helps],
      'not-ruled-out': [
        'Sponsors',
        'Helps',
        'Both',
        'Neither',
        'Licensed',
        'Licensed, helps',
        'Not on the board',
      ],
    } satisfies Record<Moving, string[]>;
    for (const moving of MOVING) expect(found(jobs, { moving })).toEqual(finds[moving]);
    expect(movingAmong(jobs)).toEqual({
      sponsors: 2,
      could: 4,
      helps: 4,
      either: 5,
      'not-ruled-out': 7,
    });
  });

  it('is counted only where the board says anything of it', () => {
    expect(movingAmong([job(), on('Neither', {})])).toBeUndefined();
    expect(movingAmong([on('No visa', { visa: 'no' })])).toBeDefined();
    expect(movingAmong([on('Helps', { relocation: true })])).toBeDefined();
    expect(movingAmong([on('Licensed', { licensed: { GB: 'Pellworm Ltd' } })])).toBeDefined();
  });
});

describe('a search’s pay, in words', () => {
  it('says the least a year in its currency, or that it shows pay, as the pill does', () => {
    expect(payWords({ pay: { atLeast: 50_000, currency: 'GBP' } })).toBe('£50,000+ a year');
    expect(payWords({ pay: { atLeast: 120_000, currency: 'USD' }, showsPay: true })).toBe(
      '$120,000+ a year',
    );
    expect(payWords({ showsPay: true })).toBe('Shows pay');
    expect(payWords({})).toBeUndefined();
  });
});

describe('a search in the page’s address', () => {
  it('is written in a fixed order and read back the same', () => {
    const search: JobSearch = {
      role: 'fleet planner',
      title: 'Fleet Planner (Night)',
      where: 'Ystad',
      work: 'hybrid',
      levels: ['junior', 'senior'],
      moving: 'not-ruled-out',
      pay: { atLeast: 520_000, currency: 'SEK' },
      showsPay: true,
      foundOn: 'Remote OK',
      posted: 'week',
    };
    const query = searchQuery(search);
    expect(query.toString()).toBe(
      'role=fleet+planner&title=Fleet+Planner+%28Night%29&where=Ystad&work=hybrid&level=junior&level=senior&moving=not-ruled-out' +
        '&pay=520000&currency=SEK&shows-pay=yes&found-on=Remote+OK&posted=week',
    );
    expect(searchFrom(query)).toEqual(search);
    expect(isSet(search)).toBe(true);
  });

  it('has each level on its own, in one order whatever order they’re in, and any it can’t read left out', () => {
    expect(searchQuery({ levels: ['junior', 'intern', 'graduate'] }).toString()).toBe(
      'level=intern&level=graduate&level=junior',
    );
    const mixed = new URLSearchParams('level=junior&level=boss&level=intern&level=junior');
    expect(searchFrom(mixed)).toEqual({ levels: ['intern', 'junior'] });
    expect(searchQuery({ levels: [] }).toString()).toBe('');
    expect(isSet({ levels: [] })).toBe(false);
    expect(isSet({ levels: ['mid'] })).toBe(true);
  });

  it('has where a remote job is to be done from, only beside remote and by a country’s code', () => {
    const search: JobSearch = { work: 'remote', from: 'SE' };
    expect(searchQuery(search).toString()).toBe('work=remote&from=SE');
    expect(searchFrom(new URLSearchParams('work=remote&from=SE'))).toEqual(search);
    expect(searchFrom(new URLSearchParams('work=hybrid&from=SE'))).toEqual({ work: 'hybrid' });
    expect(searchFrom(new URLSearchParams('from=SE'))).toEqual({});
    expect(searchFrom(new URLSearchParams('work=remote&from=Sweden'))).toEqual({ work: 'remote' });
  });

  it('leaves out what isn’t asked for, or can’t be read', () => {
    expect(searchQuery({ role: ' ', showsPay: false }).toString()).toBe('');
    expect(
      searchFrom(
        new URLSearchParams(
          'role=&work=sideways&level=boss&moving=home&pay=-5&currency=SEK&posted=year&shows-pay=1&x=y',
        ),
      ),
    ).toEqual({});
    // An amount needs its currency, and a currency must be a code.
    expect(searchFrom(new URLSearchParams('pay=50000'))).toEqual({});
    expect(searchFrom(new URLSearchParams('pay=50000&currency=US$'))).toEqual({});
    expect(searchFrom(new URLSearchParams('pay=50000&currency=gbp'))).toEqual({
      pay: { atLeast: 50_000, currency: 'GBP' },
    });
    // Words are kept to 200 characters.
    expect(searchFrom(new URLSearchParams(`role=${'a'.repeat(300)}`)).role).toHaveLength(200);
    expect(searchFrom(new URLSearchParams(`title=${'a'.repeat(300)}`)).title).toHaveLength(200);
    // One with a longer title is still found by it.
    const title = 'Deckhand '.repeat(30);
    const itself = searchFrom(searchQuery({ title }));
    expect(matches(job({ title }), itself, NOW)).toBe(true);
    expect(isSet({})).toBe(false);
    expect(isSet({ role: '', showsPay: false })).toBe(false);
    expect(isSet({ role: '   ', where: ' ' })).toBe(false);
  });
});

describe('what a search that says where can find in any country', () => {
  it('is a town’s, everywhere’s or a remote job’s, whatever’s beside it', () => {
    const any = ['Kiel', 'Kiel or Germany', 'everywhere or Norway', 'Norway or remote', 'anywhere'];
    expect(any.filter((where) => !isInAnyCountry({ where }))).toEqual([]);
    const some = ['Kiel, Germany', 'Norway or Sweden', 'Asia', 'everywhere in Norway', ''];
    expect(some.filter((where) => isInAnyCountry({ where }))).toEqual([]);
  });

  it('is nothing where it’s only for someone in one country', () => {
    expect(isInAnyCountry({ where: 'Kiel', from: 'DE' })).toBe(false);
  });
});
