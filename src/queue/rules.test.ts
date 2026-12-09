import { describe, expect, it } from 'vitest';
import { queueable } from './rules';

/* What may go in the agent's queue. */

describe('what may be queued', () => {
  it('is any job but LinkedIn’s, which says why', () => {
    expect(queueable('https://job-boards.greenhouse.io/northwind/jobs/4417702')).toEqual({
      ok: true,
    });
    expect(queueable('https://careers.northwind.example/jobs/fleet-planner')).toEqual({ ok: true });
    for (const address of [
      'https://www.linkedin.com/jobs/view/4417702',
      'https://linkedin.com/jobs/view/4417702/apply',
    ]) {
      expect(queueable(address)).toEqual({
        ok: false,
        why: "LinkedIn jobs can't be queued. They stay hands-on: open the job and fill it from the side panel.",
      });
    }
  });
});
