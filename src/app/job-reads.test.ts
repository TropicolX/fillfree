import { describe, expect, it } from 'vitest';
import type { PostingPart } from '../boards/description';
import { jobReads } from './job-reads';

/* What fillfree reads of the job at an application's address, for a made-up employer's posting. */

const AT = 'https://job-boards.greenhouse.io/harbourferries/jobs/4100';
const RULE = 'Please do not use AI tools to write your answers.';

/** The reads, with a posting whose lines are these, and how many times its board was read. */
function reads(
  lines: readonly string[] | undefined,
  { jobId, company }: { jobId?: string; company?: string } = {},
) {
  let read = 0;
  const given = jobReads({
    recordAt: () => Promise.resolve(jobId === undefined ? undefined : { jobId }),
    jobAt: (id) => Promise.resolve(id === jobId && company !== undefined ? { company } : undefined),
    read: () => {
      read += 1;
      const parts: PostingPart[] | undefined =
        lines === undefined ? undefined : [{ headings: ['How to apply'], lines }];
      return Promise.resolve(parts);
    },
  });
  return { ...given, read: () => read };
}

describe('what fillfree reads of the job at an application’s address', () => {
  it('finds the posting’s sentence asking for no AI, reading its board once', async () => {
    const at = reads(['Harbour Ferries keeps 12 islands connected.', RULE]);

    expect(await at.noAiAskedAt(AT)).toBe(RULE);
    await at.postingFor(AT);
    expect(at.read()).toBe(1);
  });

  it('finds none where the posting doesn’t ask, can’t be read, or isn’t on a board it knows', async () => {
    expect(await reads(['Harbour Ferries keeps 12 islands connected.']).noAiAskedAt(AT)).toBe(
      undefined,
    );
    expect(await reads(undefined).noAiAskedAt(AT)).toBeUndefined();
    expect(await reads([RULE]).noAiAskedAt('https://harbourferries.example/careers')).toBe(
      undefined,
    );
  });

  it('names the company from the job the tracker knows it by, else from the posting', async () => {
    const posted = reads(['Harbour Ferries keeps 12 islands connected.']);
    expect((await posted.companyAt(AT))?.name).toBe('Harbour Ferries');

    const known = reads(['Harbour Ferries keeps 12 islands connected.'], {
      jobId: 'job-7',
      company: 'Harbour Ferries Ltd',
    });
    expect((await known.companyAt(AT))?.name).toBe('Harbour Ferries Ltd');
    // The job named it, so the posting wasn't read for it.
    expect(known.read()).toBe(0);
  });
});
