import { describe, expect, it } from 'vitest';
import { SAVED_FROM_PAGE } from '../jobs/job';
import { feedSources } from './feed';
import { foundOnName, listedName, sourceName } from './names';
import { STARTER_EMPLOYERS } from './starter';

/* Each source's name, as the feed shows it beside a job. */

describe('a source’s name', () => {
  it('is its terms’ name for every source the feed reads', () => {
    for (const source of feedSources(STARTER_EMPLOYERS)) {
      expect(sourceName(source.id)).toBe(source.terms.name);
    }
  });

  it('is its own name for one the feed no longer reads', () => {
    expect(sourceName('harbour-jobs')).toBe('harbour-jobs');
  });
});

describe('where a listing was found', () => {
  it('is its source’s name for a listing a feed found', () => {
    expect(listedName({ source: 'lever', listing: 'https://jobs.lever.co/practice/1' })).toBe(
      'Lever',
    );
  });

  it.each([
    ['remote-ok', 'Remote OK (job board)'],
    ['himalayas', 'Himalayas (job board)'],
    ['lever', 'Lever'],
    ['new-grad', 'the New Grad list'],
    ['startup-jobs', 'Startup Jobs'],
    ['work-at-a-startup', 'Work at a Startup'],
    // Its employer's own site, by its name.
    ['careers', 'jobs.example'],
  ])('says beside a job what %s is, where its name could be said of the job', (source, name) => {
    expect(foundOnName({ source, listing: 'https://jobs.example/1' })).toBe(name);
  });

  it('is one name for every employer’s own site, as a list to pick from has', () => {
    for (const site of ['careers.northwind.example', 'jobs.brightwater.example']) {
      const listing = `https://${site}/jobs/1`;
      expect(listedName({ source: 'careers', listing })).toBe('Employers’ own sites');
    }
  });

  it('is the site of the page a job was saved from, without its “www.”', () => {
    expect(
      listedName({
        source: SAVED_FROM_PAGE,
        listing: 'https://www.linkedin.com/jobs/view/4100000000/',
      }),
    ).toBe('linkedin.com');
    expect(
      listedName({ source: SAVED_FROM_PAGE, listing: 'https://careers.northwind.example/jobs/12' }),
    ).toBe('careers.northwind.example');
  });
});

describe('where a job says it was found', () => {
  it('says what a board is where its name alone reads as something said of the job', () => {
    expect(
      foundOnName({ source: 'remote-ok', listing: 'https://remoteok.com/remote-jobs/1' }),
    ).toBe('Remote OK (job board)');
  });

  it('is where the listing was found for every other source, and a saved job’s site', () => {
    expect(foundOnName({ source: 'lever', listing: 'https://jobs.lever.co/practice/1' })).toBe(
      'Lever',
    );
    expect(
      foundOnName({ source: 'hacker-news', listing: 'https://news.ycombinator.com/item?id=1' }),
    ).toBe('Hacker News');
    expect(
      foundOnName({
        source: SAVED_FROM_PAGE,
        listing: 'https://careers.northwind.example/jobs/12',
      }),
    ).toBe('careers.northwind.example');
  });
});
