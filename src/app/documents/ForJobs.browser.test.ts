import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { KeptTailoring } from '../../tailoring/kept-tailorings';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { ForJobs, NEWEST } from './ForJobs';
import type { ForAJob } from './tailorings';

/*
 * The Documents page's list of the jobs a resume is tailored to, as someone coming back to the
 * page sees it, with made-up jobs.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** A tailoring kept with these switches: the list reads only how many there are and are on. */
const kept = (...on: boolean[]) =>
  ({ changes: on.map(() => ({ kind: 'order' })), on }) as unknown as KeptTailoring;

function show(jobs: readonly ForAJob[]) {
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
const planners = (count: number): ForAJob[] =>
  Array.from({ length: count }, (_, at) => ({
    jobId: `job-${String(at + 1)}`,
    title: `Planner ${String(at + 1)}`,
    company: 'Practice Studio',
    kept: kept(true),
  }));

describe('the jobs a resume is tailored to', () => {
  it('leads to each job’s own resume, saying how it stands', async () => {
    show([
      {
        jobId: 'job-2',
        title: 'Fleet Coordinator',
        company: 'Northwind Freight',
        kept: kept(true, false, true),
      },
      { jobId: 'job-1', title: 'Transport Planner', company: 'Practice Studio', kept: kept() },
      { jobId: 'job-3', title: 'Harbour Pilot', company: 'Harbour Ferries' },
      { jobId: 'job-4', title: 'Relief Skipper', company: '' },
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

  it('isn’t there where no job is tailored to', () => {
    show([]);
    expect(page.getByRole('heading', { name: 'For a job' }).elements()).toHaveLength(0);
  });

  it('shows the newest few, and the rest at a press, taking the keyboard to them', async () => {
    show(planners(8));
    await expect.element(rows().nth(NEWEST - 1)).toMatchTextContent('Planner 5, Practice Studio');
    expect(rows().elements()).toHaveLength(NEWEST);

    await userEvent.click(page.getByRole('button', { name: 'Show all 8' }));
    await expect
      .element(list().getByRole('link', { name: 'Planner 6, Practice Studio' }))
      .toHaveFocus();
    expect(rows().elements()).toHaveLength(8);
    expect(page.getByRole('button', { name: /^Show all/u }).elements()).toHaveLength(0);
  });

  it('asks for no press where the newest are all there are', async () => {
    show(planners(NEWEST));
    await expect.element(rows().nth(NEWEST - 1)).toBeVisible();
    expect(page.getByRole('button', { name: /^Show all/u }).elements()).toHaveLength(0);
  });
});
