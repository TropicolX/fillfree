import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Job } from '../../jobs/job';
import { PanelBeside } from '../panel-beside';
import { ApplyAction } from './ApplyAction';

/* A press that leads to a job's form opens the side panel, once, as it's made. */

const JOB: Job = {
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'hn',
  sourceId: '1',
  title: 'Harbour Pilot',
  company: 'Practice Studio',
  place: 'Ystad, Sweden',
  listing: 'https://news.ycombinator.com/item?id=1',
  application: { state: 'unknown' },
  alsoOn: [],
  listed: [],
  match: '',
};
const KNOWN: Partial<Job> = { source: 'lever', listing: 'https://jobs.lever.co/practice/1' };

let root: Root;
const openPanel = vi.fn();
/** The links lead to other sites, which a test never opens. */
const stay = (event: Event) => {
  event.preventDefault();
};
const show = (job: Partial<Job>, find = () => Promise.resolve()) => {
  const action = createElement(ApplyAction, { job: { ...JOB, ...job }, find });
  root.render(createElement(PanelBeside.Provider, { value: openPanel }, action));
};
beforeEach(() => {
  openPanel.mockReset();
  document.addEventListener('click', stay);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  root.unmount();
  document.removeEventListener('click', stay);
  document.body.innerHTML = '';
});

it('“Apply” opens the panel once, by mouse or by keyboard', async () => {
  show(KNOWN);
  await page.getByRole('link', { name: 'Apply: Harbour Pilot' }).click();
  expect(openPanel).toHaveBeenCalledTimes(1);
  await userEvent.keyboard('{Enter}');
  expect(openPanel).toHaveBeenCalledTimes(2);
  // Told the job each time, and where the link goes.
  const job = {
    title: 'Harbour Pilot',
    company: 'Practice Studio',
    address: 'https://jobs.lever.co/practice/1/apply',
  };
  expect(openPanel.mock.calls).toEqual([[job], [job]]);
});

it('“Open the listing” opens no panel, as there’s no form there to fill', async () => {
  show({ application: { state: 'missing', at: 1 } });
  await page.getByRole('link', { name: 'Open the listing: Harbour Pilot' }).click();
  await userEvent.keyboard('{Enter}');
  expect(openPanel).not.toHaveBeenCalled();
});

it.each<Job['application']>([{ state: 'unknown' }, { state: 'missing', at: 1 }])(
  'one on Himalayas is applied to there by its own link, never looked for elsewhere, where it’s $state',
  async (application) => {
    const listing = 'https://himalayas.app/companies/practice/jobs/harbour-pilot?utm_source=api';
    show({ source: 'himalayas', listing, application });
    const apply = page.getByRole('link', { name: 'Apply on Himalayas: Harbour Pilot' });
    await expect.element(apply).toHaveTextContent('Apply on Himalayas');
    await expect.element(apply).toHaveAttribute('href', listing);
    await expect.element(page.getByRole('button')).not.toBeInTheDocument();
    await apply.click();
    // A page with no form to fill.
    expect(openPanel).not.toHaveBeenCalled();
  },
);

it('opens no panel while it’s only looking for where to apply', async () => {
  const find = vi.fn(() => Promise.resolve());
  show({}, find);
  await page.getByRole('button', { name: 'Find where to apply: Harbour Pilot' }).click();
  await expect.poll(() => find.mock.calls.length).toBe(1);
  expect(openPanel).not.toHaveBeenCalled();
});
