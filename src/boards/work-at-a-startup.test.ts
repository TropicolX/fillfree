import { describe, expect, it } from 'vitest';
import { workAtAStartupMarkup, workAtAStartupPage } from './work-at-a-startup';
import { drawnFrom, pageOf } from './work-at-a-startup.fixture';

/* Made-up jobs, in the shape Work at a Startup's pages give one. */

const PAGE = 'https://www.workatastartup.com/jobs/4021';

const JOB = {
  ...{ id: 4021, title: 'Route Planner', location: 'Ystad, Sweden', jobType: 'Full-time' },
  descriptionHtml: '<p>We sail every night.</p>',
  interviewProcessHtml: '<p>A day aboard.</p>',
  skills: ['Sonar', 'Ropes & Knots'],
  ...{ minExperience: '3+ years', sponsorsVisa: 'Will sponsor' },
  ...{ salaryRange: '$90K - $120K', equityRange: '0.5% - 1%' },
};
const COMPANY = {
  ...{ name: 'Northwind Freight', slug: 'northwind-freight', description: 'Ferries < 40 m' },
  hiringDescriptionHtml: '<p>We’re nine people and two boats.</p>',
  techDescriptionHtml: '<p>Tide.js, and paper charts.</p>',
};

/** What's asked for, and the posting read from this answer. */
async function read(answer: Response) {
  const asked: [address: string, accept: string | null, cookies: string | undefined][] = [];
  const markup = await workAtAStartupMarkup(PAGE, (address, init) => {
    const { headers, credentials } = init ?? {};
    asked.push([address as string, new Headers(headers).get('accept'), credentials]);
    return Promise.resolve(answer);
  });
  return { asked, markup };
}
const postingOf = async (job: object, company: object = {}) =>
  (
    await read(
      new Response(drawnFrom({ job: { ...JOB, ...job }, company: { ...COMPANY, ...company } })),
    )
  ).markup;

describe('a job on Work at a Startup', () => {
  it('has its page there by its number', () => {
    expect(workAtAStartupPage('4021')).toBe(PAGE);
    expect(workAtAStartupPage('7/8')).toBe('https://www.workatastartup.com/jobs/7%2F8');
  });

  it('has all its page says of it, and of its company, each under a heading', async () => {
    const { asked, markup } = await read(new Response(drawnFrom({ job: JOB, company: COMPANY })));
    // As anyone's browser asks for it, with no cookie of theirs.
    expect(asked).toEqual([[PAGE, 'text/html', 'omit']]);
    expect(markup).toEqual([
      { markup: '<p>We sail every night.</p>' },
      {
        markup: '<ul><li>Sonar</li><li>Ropes &amp; Knots</li><li>3+ years of experience</li></ul>',
        under: ['Skills and experience'],
        flat: true,
      },
      {
        markup:
          '<ul><li>Salary: $90K - $120K</li><li>Equity: 0.5% - 1%</li><li>Visa: Will sponsor</li><li>Full-time</li></ul>',
        under: ['Pay, visa and hours'],
        flat: true,
      },
      { markup: '<p>A day aboard.</p>', under: ['Interview process'], flat: true },
      {
        markup: '<p>Ferries &lt; 40 m</p><p>We’re nine people and two boats.</p>',
        under: ['About the company'],
        flat: true,
      },
      {
        markup: '<p>Tide.js, and paper charts.</p>',
        under: ['About the company’s technology'],
        flat: true,
      },
    ]);
  });

  it('asks for no years where new graduates are fine, as it says in its own words too', async () => {
    const posting = await postingOf({ skills: ['Sonar'], minExperience: 'Any (new grads ok)' });
    expect(posting?.[1]?.markup).toBe('<ul><li>Sonar</li><li>0+ years of experience</li></ul>');
    expect(posting?.[2]?.markup).toContain('<li>Experience: Any (new grads ok)</li>');
    const not = await postingOf({ skills: ['Sonar'], minExperience: 'Any, no new grads' });
    expect(not?.[1]?.markup).toBe('<ul><li>Sonar</li></ul>');
  });

  it('says how much experience it takes in its own words, where that’s no number of years', async () => {
    const none = { skills: [], salaryRange: null, equityRange: null };
    const posting = await postingOf({ ...none, minExperience: 'Any, at sea' });
    expect(posting?.[1]).toEqual({
      markup:
        '<ul><li>Visa: Will sponsor</li><li>Full-time</li><li>Experience: Any, at sea</li></ul>',
      under: ['Pay, visa and hours'],
      flat: true,
    });
    const said = async (minExperience: string) =>
      (await postingOf({ skills: [], minExperience }))?.[1]?.markup;
    expect(await said('1 year')).toBe('<ul><li>1 year of experience</li></ul>');
    expect(await said('Any, or 3+ years')).toContain('<li>Experience: Any, or 3+ years</li>');
    expect(await said('3+ years at sea')).toContain('<li>Experience: 3+ years at sea</li>');
  });

  it('has its description alone where its page says nothing else', async () => {
    const none = { skills: null, jobType: null, minExperience: null, sponsorsVisa: 7 };
    const pay = { salaryRange: 90, equityRange: ' ' };
    const job = { ...none, ...pay, interviewProcessHtml: '<p> </p>' };
    const company = { description: '', hiringDescriptionHtml: null, techDescriptionHtml: '<br>' };
    expect(await postingOf(job, company)).toEqual([{ markup: '<p>We sail every night.</p>' }]);
  });

  it('has what its company says of itself once, where its own words say it too', async () => {
    const story = `We’re nine people and two boats, and we ${'sail, '.repeat(20)}and mend nets.`;
    const said = { description: 'Ferries', hiringDescriptionHtml: `<p>${story}</p>` };
    const about = async (descriptionHtml: string) =>
      (await postingOf({ descriptionHtml }, said))?.[4]?.markup;
    expect(await about(`<h2>Who we are</h2><p>${story.replace('nets', 'sails')}</p>`)).toBe(
      '<p>Ferries</p>',
    );
    expect(await about('<p>We’re nine people.</p>')).toBe(`<p>Ferries</p><p>${story}</p>`);
  });

  it.each([
    ['it’s closed', new Response(null, { status: 404 })],
    ['it leads to another page', new Response(drawnFrom({ hiringCompanies: [], jobs: [] }))],
    [
      'the page has no words of it',
      new Response(drawnFrom({ job: { ...JOB, descriptionHtml: '' }, company: COMPANY })),
    ],
    ['the page is drawn from nothing', new Response('<!DOCTYPE html><p>Back soon</p>')],
    ['what it’s drawn from is cut short', new Response(pageOf('{"props":'))],
  ])('has none where %s', async (_, answer) => {
    expect((await read(answer)).markup).toBeUndefined();
  });
});
