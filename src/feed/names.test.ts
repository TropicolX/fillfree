import { describe, expect, it } from 'vitest';
import { feedSources } from './feed';
import { sourceName } from './names';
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
