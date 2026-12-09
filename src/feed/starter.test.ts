import { describe, expect, it } from 'vitest';
import { Employer } from './employer-board';
import { feedSources } from './feed';
import { STARTER_EMPLOYERS } from './starter';

/* The employers the feed reads until the person changes them. */

describe('the feed’s starter employers', () => {
  it('are employers on each of the four boards fillfree reads, each once, as the person would keep them', () => {
    for (const employer of STARTER_EMPLOYERS) expect(Employer.parse(employer)).toEqual(employer);
    expect(new Set(STARTER_EMPLOYERS.map(({ board }) => board))).toEqual(
      new Set(['greenhouse', 'lever', 'ashby', 'workable']),
    );
    const keys = feedSources(STARTER_EMPLOYERS).map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
