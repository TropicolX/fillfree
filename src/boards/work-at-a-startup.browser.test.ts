import { expect, it } from 'vitest';
import { asksOf } from '../jobs/fit/asks';
import { partsHere } from './description';
import { workAtAStartupPosting } from './work-at-a-startup';

/* A made-up job's page, with headings and bold lines of its own in all it says beside the job. */

it('asks only what the job’s own words and its skills do', () => {
  const job = {
    title: 'Route Planner',
    descriptionHtml: '<h2>What you’ll do</h2><p>Plan night crossings with ECDIS.</p>',
    interviewProcessHtml: '<p><strong>Technical screen</strong></p><p>Knots, then Tidewater</p>',
    ...{ skills: ['Sonar'], minExperience: '3+ years', jobType: 'Full-time' },
    ...{ sponsorsVisa: 'Will sponsor', salaryRange: '$90K - $120K', equityRange: '0.5% - 1%' },
  };
  const company = {
    description: 'Ferries',
    hiringDescriptionHtml:
      '<h3 class="big">What we look for</h3><p>10 years of experience with Oakum</p>' +
      // What a page wouldn't show is still left out.
      '<h3 hidden><p>Unseen</p></h3><p>Boats<br>Nets <b hidden>Unseen</p><p>Unseen</p></b>',
    techDescriptionHtml: '<p><b>Requirements:</b></p><p>Tide.js and Kelpline</p>',
  };
  const parts = partsHere(workAtAStartupPosting({ props: { job, company } }) ?? []);
  expect(parts.map(({ headings, lines }) => [headings, lines])).toEqual([
    [['What you’ll do'], ['Plan night crossings with ECDIS.']],
    [['Skills and experience'], ['Sonar', '3+ years of experience']],
    [
      ['Pay, visa and hours'],
      ['Salary: $90K - $120K', 'Equity: 0.5% - 1%', 'Visa: Will sponsor', 'Full-time'],
    ],
    [['Interview process'], ['Technical screen', 'Knots, then Tidewater']],
    [
      ['About the company'],
      ['Ferries', 'What we look for', '10 years of experience with Oakum', 'Boats', 'Nets'],
    ],
    [['About the company’s technology'], ['Requirements:', 'Tide.js and Kelpline']],
  ]);
  const asks = asksOf({ title: job.title, company: 'Northwind Freight', place: 'Ystad' }, parts);
  expect(asks?.terms.map(({ shown }) => shown).toSorted()).toEqual([
    'ECDIS',
    'Plan night crossings',
    'Sonar',
  ]);
  expect(asks?.years).toBe(3);
});
