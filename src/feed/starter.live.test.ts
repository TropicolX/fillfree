import { describe, expect, it } from 'vitest';
import { employerBoard } from './employer-board';
import { STARTER_EMPLOYERS } from './starter';

/**
 * A live check of the starter employers, opt-in: LIVE_CHECKS=1 runs it. Each employer's board
 * still lists jobs, as it did when the set was chosen: one GET request each, with no cookies. One
 * that lists none any more is for the set to drop.
 */
describe.runIf(process.env['LIVE_CHECKS'] === '1')('the starter employers, live', () => {
  it('each still list jobs on their boards', { timeout: 120_000 }, async () => {
    const empty: string[] = [];
    for (const employer of STARTER_EMPLOYERS) {
      const jobs = await employerBoard(employer).jobs();
      if (jobs.length === 0) empty.push(`${employer.company} on ${employer.board}`);
    }
    expect(empty).toEqual([]);
  });
});
