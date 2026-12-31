import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsHere } from './description';
import { postingOnSystem } from './job-systems';
import { isRequiredSite } from '../permissions/hosts';

/* Made-up pages and answers, each laid out as its system lays out its own. */

/** What's at each address, and what was asked for. */
let there: Record<string, unknown>;
let asked: string[];
beforeEach(() => {
  there = {};
  asked = [];
});

const send: typeof fetch = (input, init) => {
  const address = input instanceof Request ? input.url : input.toString();
  asked.push(address);
  expect(init?.credentials).toBe('omit');
  const answer = there[address];
  if (answer === undefined) return Promise.resolve(new Response(null, { status: 404 }));
  return Promise.resolve(typeof answer === 'string' ? new Response(answer) : Response.json(answer));
};

afterEach(() => {
  // Each is one it may read, or whose answers any page may.
  const open = /^https:\/\/(api\.gem\.com|[a-z]+\.zohorecruit\.eu)\//;
  const kept = asked.filter((address) => !open.test(address) && !isRequiredSite(new URL(address)));
  expect(kept).toEqual([]);
});

/** The parts of the posting of the job at a page, as fillfree shows them. */
async function partsAt(page: string) {
  const markup = await postingOnSystem(page)?.(send);
  return markup && partsHere(markup);
}
/** Its lines. */
const linesAt = async (page: string) =>
  (await partsAt(page))?.flatMap(({ headings, lines }) => [...headings, ...lines]);

/** A page with a job in its data, and more on it. */
const inData = (description: string, more = '') => {
  const posting = { '@context': 'https://schema.org', '@type': 'JobPosting', title: 'Deckhand' };
  const data = JSON.stringify({ ...posting, description }).replaceAll('</', '<\\/');
  return (
    `<html><head><script type="application/ld+json">${data}</script></head>` +
    `<body><nav>Jobs</nav>${more}</body></html>`
  );
};
const SAILS = '<h2>What you’ll do</h2><ul><li>Sail every night.</li></ul>';
const AS_LINES = ['What you’ll do', 'Sail every night.'];

describe('a posting on a system many employers’ sites are on', () => {
  it.each([
    ['Gupy', 'https://northwind.gupy.io/jobs/4100'],
    ['Trakstar', 'https://northwind.hire.trakstar.com/jobs/fk0hwl4'],
    ['Homerun', 'https://northwind.homerun.co/deckhand/en'],
    ['Pinpoint', 'https://northwind.pinpointhq.com/en/postings/4100'],
    ['softgarden', 'https://northwind.softgarden.io/job/4100/Deckhand/'],
    ['JazzHR', 'https://northwind.applytojob.com/apply/jq0hwl4/Deckhand'],
    ['CareerPlug', 'https://northwind.careerplug.com/jobs/4100'],
  ])('is read from its page’s data on %s', async (_, page) => {
    there[page] = inData(SAILS);
    expect(await linesAt(page)).toEqual(AS_LINES);
    expect(asked).toEqual([page]);
  });

  it.each([
    ['JazzHR', 'https://northwind.applytojob.com/apply/jq0hwl4/Deckhand', 'id="job-description"'],
    [
      'CareerPlug',
      'https://northwind.careerplug.com/jobs/4100',
      'class="job-description-container"',
    ],
  ])('is what its page shows on %s, where the data has less or is gone', async (_, page, part) => {
    there[page] = `<nav>Jobs</nav><div ${part}>${SAILS}</div><footer>Boats</footer>`;
    expect(await linesAt(page)).toEqual(AS_LINES);
    there[page] = inData('<p>Sail.</p>', `<div ${part}>${SAILS}</div>`);
    expect(await linesAt(page)).toEqual(AS_LINES);
    // The part may be there with nothing in it.
    there[page] = inData(SAILS, `<div ${part}> </div>`);
    expect(await linesAt(page)).toEqual(AS_LINES);
  });

  it('is every part its page shows on Paylocity, or what its data has', async () => {
    const page = 'https://recruiting.paylocity.com/recruiting/jobs/Details/4100/x';
    const part = (heading: string, shown: string) =>
      `<div class="job-listing-header">${heading}</div>${shown}`;
    const parts = `<div>${part('Job Type', '<div>Full-time</div>')}</div>${part(
      'Pay &amp; more',
      '<div><p>Sail every night.</p></div>',
    )}`;
    there[page] = inData('<p>Sail.</p>', `${parts}<footer>Boats</footer>`);
    const lines = ['Job Type', 'Full-time', 'Pay & more', 'Sail every night.'];
    expect(await linesAt(page)).toEqual(lines);
    there[page] = inData(SAILS);
    expect(await linesAt(page)).toEqual(AS_LINES);
    expect(asked).toEqual([page, page]);
  });

  it('keeps Paylocity’s own parts apart, whatever headings the employer has in one', async () => {
    const page = 'https://recruiting.paylocity.com/recruiting/jobs/Details/4100/x';
    const part = (heading: string, shown: string) =>
      `<div class="job-listing-header"> ${heading} </div><div>${shown}</div>`;
    there[page] = [
      part('Description', '<h1>The night</h1><p>Sail.</p><h2>The day</h2><p>Sleep.</p>'),
      part('Requirements', '<h3>You</h3><p>Swim.</p>'),
      part('Job Type', ''),
    ].join('');
    const parts = await partsAt(page);
    expect(parts?.map(({ headings, lines }) => [...headings, ...lines])).toEqual([
      ['Description', 'The night', 'Sail.'],
      ['Description', 'The night', 'The day', 'Sleep.'],
      ['Requirements', 'You', 'Swim.'],
    ]);
  });

  it('is in what AppliTrack’s own page asks for, whose script writes it there', async () => {
    const site = 'https://www.applitrack.com/kelpwick/onlineapp';
    const at =
      `${site}/jobpostings/Output.asp?` +
      'AppliTrackJobId=41&AppliTrackLayoutMode=detail&AppliTrackViewPosting=1&embed=1';
    const says = (label: string, said: string) =>
      `<li><span class="label" >${label}:</span><br/>&nbsp;&nbsp;<span class="normal">${said}</span><br/><br/></li>`;
    const job = (words: string) => `
      <div id='AppliTrackListContent'><p id='p41_h'><span>Openings as of 1/2/2027</span></p>
      <ul class='postingsList' id='p41_'>
        <table class='title'><tr><td id='wrapword'>Deckhand</td><td>JobID: 41</td></tr></table>
        <div>
          ${says('Position Type', 'Boats/</span><span class="normal">Deck')}
          ${says('Date Posted', '1/1/2027')}
          ${says('Location', 'Pier 1 &amp; 2')}
          ${says(' Closing Date', '1/9/2027')}
          ${says('District', 'Kelpwick School District')}
          <span>&nbsp&nbsp</span>${words}<br/>
          <div class='label' align='right'><a href='mailto:?subject=Job'>Email To A Friend</a></div>
        </div>
      </ul></div>`;
    const facts = ['Location: Pier 1 & 2', 'Closing Date: 1/9/2027'];
    there[at] = job(`<span class="normal">${SAILS}</span>`);
    const page = `${site}/default.aspx?AppliTrackJobId=41`;
    expect(await linesAt(page)).toEqual([...facts, ...AS_LINES]);
    expect(asked).toEqual([at]);
    // Hidden there until a button's pressed.
    there[at] = job(
      `<span class="label" >Additional Information:</span><span class="normal"><a href="javascript:void(toggle_block('DescriptionText41_'))"><u>Show/Hide</u></a></span><br/>` +
        `<span id='DescriptionText41_' style='display:none;'><span class="normal">${SAILS}</span></span>`,
    );
    expect(await linesAt(page)).toEqual([...facts, ...AS_LINES]);
    // The job has gone.
    there[at] = "<div id='AppliTrackListContent'></div>";
    expect(await linesAt(page)).toBeUndefined();
  });

  it('is asked for at CareerPlug’s own domain, whichever of its others the site is on', async () => {
    const at = 'https://northwind.careerplug.com/jobs/4100';
    there[at] = inData(SAILS);
    expect(await linesAt('https://northwind.otrecruit.com/jobs/4100')).toEqual(AS_LINES);
    expect(asked).toEqual([at]);
  });

  it('is in the answer BambooHR’s own page is drawn from, while the job’s open', async () => {
    const page = 'https://northwind.bamboohr.com/careers/41';
    const job = (jobOpeningStatus: string, description = SAILS) => ({
      result: { jobOpening: { jobOpeningStatus, description } },
    });
    there[`${page}/detail`] = job('Open');
    expect(await linesAt(page)).toEqual(AS_LINES);
    expect(asked).toEqual([`${page}/detail`]);
    there[`${page}/detail`] = job('Closed');
    expect(await linesAt(page)).toBeUndefined();
    there[`${page}/detail`] = job('Open', ' ');
    expect(await linesAt(page)).toBeUndefined();
  });

  it('is found among all of its employer’s on Gem', async () => {
    const job = (id: string, content: string) => ({
      absolute_url: `https://jobs.gem.com/northwind/${id}`,
      content,
    });
    const at = 'https://api.gem.com/job_board/v0/northwind/job_posts/';
    there[at] = [job('am9i-1', '<p>Dive.</p>'), job('am9i-2', SAILS)];
    expect(await linesAt('https://jobs.gem.com/northwind/am9i-2')).toEqual(AS_LINES);
    expect(asked).toEqual([at]);
    expect(await linesAt('https://jobs.gem.com/northwind/am9i-3')).toBeUndefined();
  });

  it('is what Zoho Recruit gives an employer’s own site of the job', async () => {
    const site = 'https://northwind.zohorecruit.eu';
    const at = `${site}/recruit/v2/public/Job_Openings/4100?pagename=Careers&source=CareerSite`;
    there[at] = { code: 'success', data: [{ Posting_Title: 'Deckhand', Job_Description: SAILS }] };
    expect(await linesAt(`${site}/jobs/Careers/4100/Deckhand`)).toEqual(AS_LINES);
    expect(asked).toEqual([at]);
    there[at] = { code: 'success', data: [{ Posting_Title: 'Deckhand', Job_Description: null }] };
    expect(await linesAt(`${site}/jobs/Careers/4100/Deckhand`)).toBeUndefined();
  });

  it.each([
    'https://northwind.gupy.io/jobs/4100',
    'https://northwind.bamboohr.com/careers/41',
    'https://jobs.gem.com/northwind/am9i-2',
    'https://northwind.zohorecruit.eu/jobs/Careers/4100',
  ])('is waited for at %s longer than the panel waits for a board', async (page) => {
    const waits = vi.spyOn(AbortSignal, 'timeout');
    try {
      await linesAt(page);
      expect(waits).toHaveBeenCalledExactlyOnceWith(15_000);
    } finally {
      waits.mockRestore();
    }
  });

  it('is nothing where the page can’t be had, or says nothing of the job', async () => {
    const page = 'https://northwind.gupy.io/jobs/4100';
    expect(await linesAt(page)).toBeUndefined();
    there[page] = '<p>This job has closed.</p>';
    expect(await linesAt(page)).toBeUndefined();
    there[page] = inData(' ');
    expect(await linesAt(page)).toBeUndefined();
  });

  it('is on none of them at any other site', () => {
    for (const page of [
      'https://careers.northwind.example/jobs/1',
      'https://notgupy.io/jobs/1',
      'https://gupy.io.northwind.example/jobs/1',
      'https://northwind.trakstar.com/jobs/1',
    ]) {
      expect(postingOnSystem(page)).toBeUndefined();
    }
  });
});
