import { expect, test } from './fixtures';
import { askPage, GREENHOUSE, LINKEDIN, openStandIn } from './sites';

/*
 * fillfree's script reading the job a page shows, as it's asked to at the person's press to save
 * it, on the LinkedIn and board stand-ins served under their real hostnames.
 */

const JOB = 'https://www.linkedin.com/jobs/view/4100000000/';

test('on LinkedIn, reads the job open there, at its own page’s address, from its page or a search', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, LINKEDIN);

  expect(await askPage(serviceWorker, LINKEDIN, 'readPosting')).toEqual({
    ok: true,
    value: {
      job: {
        title: 'Harbour Pilot',
        company: 'Practice Studio',
        place: 'Bergen, Norway',
        facts: { pay: { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' } },
        parts: [
          { headings: [], lines: ["Bring ships into Bergen's harbour safely, in every weather."] },
        ],
        from: 'page',
      },
      address: JOB,
    },
  });

  await page.goto('https://www.linkedin.com/jobs/search/?currentJobId=4100000000&keywords=pilot');
  const fromSearch = (await askPage(serviceWorker, LINKEDIN, 'readPosting')) as {
    value: { job?: { title: string }; address: string };
  };
  expect(fromSearch.value.job?.title).toBe('Harbour Pilot');
  expect(fromSearch.value.address).toBe(JOB);
});

test('on a board, reads the job its page shows, at its address', async ({
  page,
  serviceWorker,
}) => {
  await openStandIn(page, GREENHOUSE);

  const reply = (await askPage(serviceWorker, GREENHOUSE, 'readPosting')) as {
    value: { job?: { title: string; from: string; parts: { lines: string[] }[] }; address: string };
  };

  expect(reply.value.job).toMatchObject({ title: 'Harbour Pilot', from: 'page' });
  // The form to apply with isn't part of the job.
  expect(reply.value.job?.parts.flatMap(({ lines }) => lines)).toEqual([
    'Practice Studio · Harbourtown',
    'Bring ships in safely, in every weather, with a crew that looks out for each other.',
  ]);
  expect(reply.value.address).toBe(GREENHOUSE.address);
});
