import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { KeptTailoring } from '../../tailoring/kept-tailorings';
import { expectReportIt } from '../../errors/report-it.fixture';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { ForJobs, NEWEST } from './ForJobs';
import type { JobRow } from './job-rows';

/*
 * The Documents page's list of the jobs a resume is tailored to or a letter written for, as
 * someone coming back to the page sees it, with made-up jobs.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  location.hash = '';
});

/** A tailoring kept with these switches: the list reads only how many there are and are on. */
const kept = (...on: boolean[]) =>
  ({ changes: on.map(() => ({ kind: 'order' })), on }) as unknown as KeptTailoring;

/** A job's row, tailored as `resume` says, with a letter where `letter` is true. */
const row = (
  jobId: string,
  title: string,
  company: string,
  { resume, letter = false }: { resume?: JobRow['resume']; letter?: boolean } = {},
): JobRow => ({
  jobId,
  title,
  company,
  at: 0,
  ...(resume === undefined ? {} : { resume }),
  letter,
});

function show(jobs: readonly JobRow[] | 'unread') {
  const host = document.createElement('div');
  host.style.width = '640px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(ForJobs, { jobs }));
  });
}

const list = () => page.getByRole('region', { name: 'For a job' });
const rows = () => list().getByRole('listitem');

/** As many jobs as asked, each tailored with its one change in use. */
const planners = (count: number): JobRow[] =>
  Array.from({ length: count }, (_, at) =>
    row(`job-${String(at + 1)}`, `Planner ${String(at + 1)}`, 'Practice Studio', {
      resume: { kept: kept(true) },
    }),
  );

describe('the jobs a resume is tailored to', () => {
  it('says it couldn’t read them, where it couldn’t, with its code', async () => {
    show('unread');
    await expect
      .element(page.getByText('fillfree couldn’t read the resumes and letters made for a job.'))
      .toBeVisible();
    await expectReportIt('E709', 'documents');
  });

  it('leads to each job’s own resume, saying how it stands', async () => {
    show([
      row('job-2', 'Fleet Coordinator', 'Northwind Freight', {
        resume: { kept: kept(true, false, true) },
      }),
      row('job-1', 'Transport Planner', 'Practice Studio', { resume: { kept: kept() } }),
      row('job-3', 'Harbour Pilot', 'Harbour Ferries', { resume: {} }),
      row('job-4', 'Relief Skipper', '', { resume: {} }),
    ]);
    await expect
      .element(list().getByRole('link', { name: 'Fleet Coordinator, Northwind Freight' }))
      .toHaveAttribute('href', '#/documents/job-2');
    await expect.element(rows().nth(0)).toMatchTextContent('2 of 3 changes in use');
    await expect
      .element(list().getByRole('link', { name: 'Transport Planner, Practice Studio' }))
      .toHaveAttribute('href', '#/documents/job-1');
    await expect.element(rows().nth(1)).toMatchTextContent('Already leads with what it asks');
    await expect.element(rows().nth(2)).toMatchTextContent('Changed since you tailored it');
    // A board that gave no company names the job alone.
    await expect
      .element(list().getByRole('link', { name: 'Relief Skipper', exact: true }))
      .toHaveAttribute('href', '#/documents/job-4');
    expect(rows().elements()).toHaveLength(4);
  });

  it('says “Cover letter” after its resume’s line, a way to the letter', async () => {
    show([
      row('job-2', 'Fleet Coordinator', 'Northwind Freight', {
        resume: { kept: kept(true, false, true) },
        letter: true,
      }),
      row('job-3', 'Harbour Pilot', 'Harbour Ferries', { resume: {}, letter: true }),
    ]);
    await expect.element(rows().nth(0)).toMatchTextContent('2 of 3 changes in use · Cover letter');
    await expect
      .element(rows().nth(1))
      .toMatchTextContent('Changed since you tailored it · Cover letter');
    await expect
      .element(
        list().getByRole('link', { name: 'Cover letter for Harbour Pilot, Harbour Ferries' }),
      )
      .toHaveAttribute('href', '#/documents/job-3/letter');

    // Over the row's own way to the resume, so a press on it opens the letter.
    await userEvent.click(
      list().getByRole('link', { name: 'Cover letter for Fleet Coordinator, Northwind Freight' }),
    );
    expect(location.hash).toBe('#/documents/job-2/letter');
  });

  it('opens the letter of a job with only that', async () => {
    show([row('job-5', 'Pilot Trainee', 'Harbour Ferries', { letter: true })]);
    await expect
      .element(list().getByRole('link', { name: 'Pilot Trainee, Harbour Ferries' }))
      .toHaveAttribute('href', '#/documents/job-5/letter');
    await expect.element(rows().nth(0)).toMatchTextContent(/Harbour Ferries\s*Cover letter$/u);
    expect(list().getByRole('link').elements()).toHaveLength(1);
  });

  it('isn’t there where no job is tailored to', () => {
    show([]);
    expect(page.getByRole('heading', { name: 'For a job' }).elements()).toHaveLength(0);
  });

  it('shows the newest few, and the rest at a press, taking the keyboard to them, and folds them again', async () => {
    show(planners(8));
    await expect.element(rows().nth(NEWEST - 1)).toMatchTextContent('Planner 5, Practice Studio');
    expect(rows().elements()).toHaveLength(NEWEST);

    await userEvent.click(page.getByRole('button', { name: 'Show all 8' }));
    await expect
      .element(list().getByRole('link', { name: 'Planner 6, Practice Studio' }))
      .toHaveFocus();
    expect(rows().elements()).toHaveLength(8);
    expect(page.getByRole('button', { name: /^Show all/u }).elements()).toHaveLength(0);

    // Folded again where it opened, the keyboard staying on the press.
    await userEvent.click(page.getByRole('button', { name: 'Show fewer' }));
    expect(rows().elements()).toHaveLength(NEWEST);
    await expect.element(page.getByRole('button', { name: 'Show all 8' })).toHaveFocus();
  });

  it('asks for no press where the newest are all there are', async () => {
    show(planners(NEWEST));
    await expect.element(rows().nth(NEWEST - 1)).toBeVisible();
    expect(page.getByRole('button', { name: /^Show all/u }).elements()).toHaveLength(0);
  });
});
