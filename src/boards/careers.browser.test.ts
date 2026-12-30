import { describe, expect, it, vi } from 'vitest';
import { careersMarkup } from './careers';

/* The posting of a job on its employer's own site, by its page there. */

const JOB = { listing: 'https://jobs.northwind.example/jobs/41', title: 'Tide Analyst' };
const SAILS = `<p>${'You’ll say when each ferry can sail. '.repeat(8)}</p>`;

describe('a posting on its employer’s own site', () => {
  it('is what its page says of the job, asked for without cookies and waited for', async () => {
    const waits = vi.spyOn(AbortSignal, 'timeout');
    const asked: [string, RequestCredentials | undefined][] = [];
    try {
      const markup = await careersMarkup(JOB, (input, init) => {
        asked.push([input instanceof Request ? input.url : input.toString(), init?.credentials]);
        return Promise.resolve(new Response(`<nav>Jobs</nav><h1>Tide Analyst</h1>${SAILS}`));
      });
      expect(markup).toEqual([{ markup: SAILS }]);
      expect(asked).toEqual([[JOB.listing, 'omit']]);
      expect(waits).toHaveBeenCalledExactlyOnceWith(15_000);
    } finally {
      waits.mockRestore();
    }
  });

  it('is none where its page is gone, can’t be reached or doesn’t say', async () => {
    const answers: (() => Promise<Response>)[] = [
      () => Promise.resolve(new Response(SAILS, { status: 404 })),
      () => Promise.reject(new TypeError('Failed to fetch')),
      () => Promise.resolve(new Response('<h1>Work with us</h1>')),
    ];
    for (const answer of answers) expect(await careersMarkup(JOB, answer)).toBeUndefined();
  });
});
