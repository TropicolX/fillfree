import { describe, expect, it } from 'vitest';
import { himalayasMarkup, himalayasPage } from './himalayas';

/* Made-up jobs, in the shape Himalayas' public API gives one. */

const PAGE =
  'https://himalayas.app/companies/northwind-freight/jobs/route_engineer-2?utm_source=api';

/** What's asked for, and the posting read from this answer. */
async function read(answer: Response) {
  const asked: string[] = [];
  const markup = await himalayasMarkup(PAGE, (address) => {
    asked.push(address instanceof Request ? address.url : address.toString());
    return Promise.resolve(answer);
  });
  return { asked, markup };
}

describe('a job on Himalayas', () => {
  it('has its page there as the API links to it, which it’s applied to by', () => {
    expect(himalayasPage('northwind-freight', 'route_engineer-2')).toBe(PAGE);
  });

  it('has its posting from the API, by the names in its page’s address', async () => {
    // Every job's words end by naming it, which is no part of the posting.
    const signed = '<p>Originally posted on <a href="https://himalayas.app">Himalayas</a></p>';
    const job = { title: 'Route Engineer', description: `<p>We sail every night.</p>${signed}` };
    expect(await read(Response.json({ job }))).toEqual({
      asked: ['https://himalayas.app/jobs/api/companies/northwind-freight/jobs/route_engineer-2'],
      markup: [{ markup: '<p>We sail every night.</p>' }],
    });
  });

  it.each([
    ['it’s closed', new Response(null, { status: 410 })],
    ['the answer has no words of it', Response.json({ job: { description: '' } })],
    ['the answer is in another shape', Response.json({ jobs: [] })],
  ])('has none where %s', async (_, answer) => {
    expect((await read(answer)).markup).toBeUndefined();
  });
});
