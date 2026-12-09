import { describe, expect, it } from 'vitest';
import { feedSources } from './feed';

/* The feed's sources, for made-up employers. */

describe('the feed’s sources', () => {
  it('are the employers’ boards the person keeps, then every person’s, each with a pace of its own', () => {
    const sources = feedSources([
      { board: 'greenhouse', name: 'northwind-freight', company: 'Northwind Freight' },
      { board: 'greenhouse', name: 'pike-and-harrow', company: 'Pike & Harrow' },
      { board: 'lever', name: 'tidewater', company: 'Tidewater', eu: true },
    ]);

    expect(sources.map(({ key }) => key)).toEqual([
      'greenhouse:northwind-freight',
      'greenhouse:pike-and-harrow',
      'lever:tidewater',
      'hacker-news',
      'hn-who-is-hiring',
      'remote-ok',
    ]);
    expect(feedSources([]).map(({ terms }) => terms.name)).toEqual([
      'Hacker News',
      'Hacker News',
      'Remote OK',
    ]);
  });
});
