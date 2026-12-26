import { describe, expect, it } from 'vitest';
import { listAt, listedOn, readList } from './lookup';
import { feed, feedAnswer, item } from './teamtailor.fixture';

/* Made-up jobs, in the shape Teamtailor's feed gives an employer's. */

/** The one job of a feed, with these parts of it otherwise. */
const read = (over: Parameters<typeof item>[0] = {}) => {
  const jobs = readList('teamtailor', feed([item(over)]));
  expect(jobs).toHaveLength(1);
  return jobs?.[0];
};

describe('an employer’s jobs on Teamtailor', () => {
  it('are at its own address there, more than the hundred it gives unasked', () => {
    expect(listAt('teamtailor', 'northwind-freight')).toBe(
      'https://northwind-freight.teamtailor.com/jobs.rss?per_page=1000',
    );
    expect(listAt('teamtailor', 'northwind.na')).toBe(
      'https://northwind.na.teamtailor.com/jobs.rss?per_page=1000',
    );
  });

  it('are read from its answer, which is XML', async () => {
    const send = () => Promise.resolve(feedAnswer(feed([item()])));
    expect(await listedOn('teamtailor', 'northwind-freight', send)).toHaveLength(1);
  });

  it('have where each is, when it was posted, how it’s worked and its posting', () => {
    expect(read()).toEqual({
      job: '4417702',
      title: 'Fleet Planner',
      place: 'Ystad, Sweden',
      countries: ['SE'],
      postedAt: Date.UTC(2026, 10, 25, 10, 30),
      workplace: 'hybrid',
      posting: [{ markup: '<p>Plan the routes.</p>' }],
    });
  });

  it('have every place, in English, and each country once', () => {
    const places = [
      ['Paris', 'FRANCE'],
      ['Cork', 'IE'],
      ['Lyon', 'France'],
    ] as const;
    expect(read({ places })).toMatchObject({
      place: 'Paris, France',
      places: ['Paris, France', 'Cork, Ireland', 'Lyon, France'],
      countries: ['FR', 'IE'],
    });
    expect(read({ places: [['', 'Georgia']] })).toMatchObject({
      place: 'Georgia',
      countries: ['GE'],
    });
  });

  it('leave their countries to their words where any place’s isn’t known', () => {
    const job = read({
      places: [
        ['Ystad', 'Sweden'],
        ['Anywhere', 'Europe'],
      ],
    });
    expect(job?.places).toEqual(['Ystad, Sweden', 'Anywhere, Europe']);
    expect(job).not.toHaveProperty('countries');
    expect(read({ places: [] })).toMatchObject({ place: '' });
    expect(read({ places: [] })).not.toHaveProperty('countries');
  });

  it.each([
    ['fully', 'remote'],
    ['hybrid', 'hybrid'],
    ['onsite', 'onsite'],
    ['none', undefined],
    ['temporary', undefined],
  ])('are worked as its word for it says: %s', (remote, workplace) => {
    expect(read({ remote })?.workplace).toBe(workplace);
  });

  it('are still listed where one says little', () => {
    expect(read({ date: 'soon', remote: '', places: [], description: '' })).toEqual({
      job: '4417702',
      title: 'Fleet Planner',
      place: '',
    });
  });

  it('are its own alone, in any language, where its site lists its brands’ too', () => {
    const at = (link: string) => item({ link });
    const jobs = [
      at('https://northwind-freight.teamtailor.com/sv/jobs/12-skeppare'),
      at('https://tidewater.teamtailor.com/jobs/13-skipper'),
      at('https://jobs.brightwater.example/jobs/14-skipper'),
      at('https://northwind-freight.teamtailor.com/jobs/15-skipper'),
      at(''),
    ];
    expect(readList('teamtailor', feed(jobs))?.map(({ job }) => job)).toEqual(['12', '15']);
  });

  it('are its own on a domain of its own too, by the IDs that lead there', () => {
    const at = (link: string) => item({ link });
    const jobs = [
      at('https://careers.northwind.example/jobs/12-fleet-planner'),
      at('https://careers.northwind.example/sv/jobs/15-skeppare'),
    ];
    const list = readList('teamtailor', feed(jobs));
    expect(list?.map(({ job }) => job)).toEqual(['12', '15']);
    expect(list?.[0]).toMatchObject({ title: 'Fleet Planner', countries: ['SE'] });
  });

  it('can’t be told where it lists only its brands’, each on a site of its own', () => {
    const at = (link: string) => item({ link });
    const tidewater = at('https://tidewater.teamtailor.com/jobs/13-skipper');
    const brightwater = at('https://jobs.brightwater.example/jobs/14-skipper');
    expect(readList('teamtailor', feed([brightwater, tidewater]))).toBeUndefined();
    expect(readList('teamtailor', feed([tidewater]))).toBeUndefined();
  });

  it('are none that can be read where the answer is another', () => {
    expect(readList('teamtailor', feed([]))).toEqual([]);
    expect(readList('teamtailor', '<html><head></head></html>')).toBeUndefined();
    expect(readList('teamtailor', feed([item()]).slice(0, -10))).toBeUndefined();
    expect(readList('teamtailor', { jobs: [] })).toBeUndefined();
  });
});
