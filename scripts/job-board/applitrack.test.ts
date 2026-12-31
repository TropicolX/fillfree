import { describe, expect, it } from 'vitest';
import { applitrack } from './applitrack';
import { frontOf, LEFT, listOf, OFFLINE, type MadeUp } from './applitrack.fixture';

const SITE = 'www.applitrack.com/kelpwick';
const NOW = Date.parse('2027-03-01T09:00:00Z');

const inList = (job: MadeUp = {}, now = NOW) =>
  applitrack.readList(listOf({ 231: job }), SITE, now)?.[0];
const posted = (job: MadeUp = {}) => applitrack.readPosting(inList(job)?.posting)?.listed;
const words = (job: MadeUp) =>
  posted(job)
    ?.posting?.map(({ markup }) => markup)
    .join('') ?? '';

describe('a list on AppliTrack', () => {
  it('has each job by where its page is, with its posting', () => {
    const list = applitrack.readList(listOf({ 231: {}, 394: { suffix: '0.311' } }), SITE, NOW);
    expect(list?.map(({ page }) => page)).toEqual([
      'kelpwick/onlineapp/default.aspx?AppliTrackJobId=231',
      'kelpwick/onlineapp/default.aspx?AppliTrackJobId=394',
    ]);
    expect(applitrack.readList(listOf({}), SITE, NOW)).toEqual([]);
    expect(applitrack.readList('<h1>Back soon</h1>', SITE, NOW)).toBeUndefined();
  });

  it('says something else of a job once anything in it has changed, and only then', () => {
    expect(inList()?.said).toBe(inList()?.said);
    expect(inList({ words: 'Cooks at night' })?.said).not.toBe(inList()?.said);
  });

  it('leaves out one that’s on its own district’s site, and names that', () => {
    const page = listOf({ 1: { on: 'PellworthSD' }, 2: {}, 3: { on: 'saltmarsh-ps' } });
    expect(applitrack.readList(page, SITE, NOW)?.map(({ page }) => page)).toEqual([
      'kelpwick/onlineapp/default.aspx?AppliTrackJobId=2',
    ]);
    expect(applitrack.names?.sitesIn(page)).toEqual([
      'www.applitrack.com/pellworthsd',
      'www.applitrack.com/saltmarsh-ps',
    ]);
  });

  it('leaves out one whose closing date is over, wherever its district is', () => {
    const closing = (closes: string, now: string) =>
      inList({ closes }, Date.parse(now)) === undefined;
    expect(closing('2/28/2027', '2027-03-01T10:00:00Z')).toBe(false);
    expect(closing('2/28/2027', '2027-03-01T13:00:00Z')).toBe(true);
    expect(closing('12/31/2026', '2027-03-01T09:00:00Z')).toBe(true);
    expect(closing('Until filled', '2027-03-01T09:00:00Z')).toBe(false);
  });

  it('says which district a job is with where the site is several’s', () => {
    expect(inList()?.company).toBeUndefined();
    const district =
      '&nbsp <a href="http://pellworth.example">Pellworth &amp; Kelpton - Schools</a>';
    expect(inList({ district })?.company).toBe('Pellworth & Kelpton - Schools');
  });
});

describe('a posting on AppliTrack', () => {
  it('says what the job is and when it was posted, and not where', () => {
    expect(posted({ title: ' Cook &amp; Baker ' })).toMatchObject({
      title: 'Cook & Baker',
      place: '',
      postedAt: Date.parse('2027-02-10'),
    });
    expect(posted({ title: ' ' })).toBeUndefined();
    expect(posted({ posted: 'Soon' })?.postedAt).toBeUndefined();
    expect(posted({ posted: '13/45/2027' })?.postedAt).toBeUndefined();
  });

  it('has its description, though it’s hidden until it’s asked for', () => {
    const its = words({
      words: '<p>5 years at sea</p>',
      title: 'Night Pilot',
      district: 'Kelpton',
    });
    expect(its).toContain('<span><span class="normal"><p>5 years at sea</p>');
    // Not what the page has around it, nor the kind of work it's filed under
    expect(its).not.toMatch(/Principal|Night Pilot|JobID|Kelpton|Show\/Hide|Additional|Friend/);
  });
});

describe('a district’s front page on AppliTrack', () => {
  const about = (page: string) => applitrack.readAbout?.(page);

  it('says what it’s called, where it is, and its website', () => {
    expect(
      about(frontOf(' Kelpwick - Pellworth School District ', 'KELPWICK HARBOR , UT 84401')),
    ).toEqual({
      company: 'Kelpwick - Pellworth School District',
      website: 'http://www.kelpwick.example/',
      at: { place: 'Kelpwick Harbor, UT', countries: ['US'] },
      around: { place: 'Utah', countries: ['US'] },
    });
    expect(about(frontOf('Kelpwick', 'E. ST. KELP’S QUAY, SK S9Z 9Z9'))).toMatchObject({
      at: { place: 'E. St. Kelp’s Quay, SK', countries: ['CA'] },
      around: { place: 'Saskatchewan', countries: ['CA'] },
    });
    // Western Australia's too, where no district is
    expect(about(frontOf('Kelpwick', "O'KELP, WA 98101"))).toMatchObject({
      at: { place: "O'Kelp, WA", countries: ['US'] },
    });
  });

  it('says no more than it has', () => {
    expect(about(frontOf('Kelpwick', 'Kelpwick, XX 1', 'http://'))).toEqual({
      company: 'Kelpwick',
    });
  });

  it('says nothing where it names nobody', () => {
    expect(about(OFFLINE)).toBeUndefined();
    expect(about(frontOf(' '))).toBeUndefined();
  });

  it('has a website that’s written after another start', () => {
    const page = frontOf('Kelpwick', '', 'http://https://kelpwick.example/jobs');
    expect(about(page)).toMatchObject({ website: 'https://kelpwick.example/jobs' });
  });

  it('says that the district has left, where that’s all it says', () => {
    expect(about(LEFT)).toBe('gone');
    expect(about('This link is no longer active.')).toBeUndefined();
    // A notice of something else, on the page of one that's there
    expect(about(`${frontOf('Kelpwick')}<p>${LEFT}</p>`)).toMatchObject({ company: 'Kelpwick' });
  });

  it('is where its name in any address of its site leads', () => {
    expect(applitrack.nameIn?.('KelpwickSD/OnlineApp/JobPostings/view.asp')).toBe('kelpwicksd');
    expect(applitrack.nameIn?.('kelpwick/onlineapp')).toBe('kelpwick');
    expect(applitrack.nameIn?.('addthis/widget.js')).toBeUndefined();
    expect(applitrack.nameIn?.('kelpwick/onlineapplicant')).toBeUndefined();
    expect(applitrack.aboutAt?.(SITE)).toBe(`https://${SITE}/onlineapp/default.aspx`);
    expect(applitrack.listAt(SITE, 1)).toBe(
      `https://${SITE}/onlineapp/jobpostings/Output.asp?all=1&embed=1`,
    );
  });
});
