import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Job } from '../../jobs/job';
import { backOnline, goOnline } from '../../ui/components/offline.fixture';
import '../../ui/base.css';
import '../../ui/tokens.css';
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

const ON_HIMALAYAS = 'https://himalayas.app/companies/practice/jobs/harbour-pilot?utm_source=api';
it.each<[string, Pick<Job, 'source' | 'listing' | 'application'>]>([
  ['Himalayas', { source: 'himalayas', listing: ON_HIMALAYAS, application: { state: 'unknown' } }],
  [
    'Himalayas',
    { source: 'himalayas', listing: ON_HIMALAYAS, application: { state: 'missing', at: 1 } },
  ],
  [
    'Work at a Startup',
    {
      ...{ source: 'work-at-a-startup', listing: 'https://www.workatastartup.com/jobs/1' },
      application: { state: 'unknown' },
    },
  ],
])(
  'one on %s is applied to there by its own link, never looked for elsewhere: %o',
  async (board, job) => {
    const { listing } = job;
    show(job);
    const apply = page.getByRole('link', { name: `Apply on ${board}: Harbour Pilot` });
    await expect.element(apply).toHaveTextContent(`Apply on ${board}`);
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

it('says under the button that the look needs the internet, the button where it was', async () => {
  show({});
  const button = page.getByRole('button', { name: 'Find where to apply: Harbour Pilot' });
  await expect.element(button).toBeVisible();
  const box = () => button.element().getBoundingClientRect();
  const before = box();
  try {
    goOnline(false);
    const line = page.getByText('This works once you’re back online.');
    await expect.element(line).toBeVisible();
    expect(box().top).toBe(before.top);
    expect(box().right).toBe(before.right);
    expect(line.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(before.bottom);
  } finally {
    backOnline();
  }
});
