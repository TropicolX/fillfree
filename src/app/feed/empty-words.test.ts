import { describe, expect, it } from 'vitest';
import { feedFromWords } from './empty-words';

/* What the empty Jobs page says the feed reads. */

describe('the empty Jobs page’s line', () => {
  it('counts the employers in the feed, then the two every feed reads', () => {
    expect(feedFromWords(16)).toBe('From 16 employers’ job boards, Hacker News and Remote OK.');
    expect(feedFromWords(1200, 'en-GB')).toBe(
      'From 1,200 employers’ job boards, Hacker News and Remote OK.',
    );
  });

  it('says one employer’s board as one, and none as nothing but the two', () => {
    expect(feedFromWords(1)).toBe('From 1 employer’s job board, Hacker News and Remote OK.');
    expect(feedFromWords(0)).toBe('From Hacker News and Remote OK.');
  });

  it('names the employers without a count where they can’t be read', () => {
    expect(feedFromWords(undefined)).toBe(
      'From the employers’ job boards in your feed, Hacker News and Remote OK.',
    );
  });
});
