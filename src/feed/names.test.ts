import { describe, expect, it } from 'vitest';
import { SAVED_FROM_PAGE } from '../jobs/job';
import { feedSources } from './feed';
import { listedName, sourceName } from './names';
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
