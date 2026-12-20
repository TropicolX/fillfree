import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { DashboardAddress } from '../../errors/Failure';
import { DOT } from '../../lib/text';
import type { Card } from '../applications/board';
import type { Live } from '../live';
import type { Kept, NewJob } from './new-jobs';
import { NewJobs } from './NewJobs';
import type { Search } from './search-glance';

/* New jobs from made-up boards, under the side panel's search with no job beside it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DASHBOARD = 'chrome-extension://fillfree/dashboard.html';

const job = (id: string, title: string, company = 'Island Lines', place = 'Ystad, Sweden') =>
  ({ id, title, company, place }) satisfies NewJob;

const KEPT = [
  job('j5', 'Dock Scheduler'),
  job('j4', 'Fleet Planner', 'Northwind Freight', ''),
  job('j3', 'Route Analyst'),
  job('j2', 'Deck Officer'),
  job('j1', 'Port Clerk'),
];

const card = (id: string, jobId: string): Card => ({
  id,
  stage: 'saved',
  title: 'Fleet Planner',
  company: 'Northwind Freight',
  jobId,
  day: { sent: false, at: 0 },
  came: 0,
  due: [],
});

/** No application yet. */
const NONE: Search = { cards: [], goal: null };

/** A value as it's kept read, which doesn't change here. */
const still = <T>(value: T): Live<T> => ({ subscribe: () => () => undefined, value: () => value });

/** The block, as wide as the panel's body at its narrowest. */
function shown(kept: Kept | 'unread' | undefined, search: Search | 'unread' | undefined) {
  const host = document.createElement('div');
  host.style.width = '288px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: DASHBOARD },
        createElement(NewJobs, { kept: still(kept), search: still(search) }),
      ),
    );
  });
  return host;
}

const region = () => page.getByRole('region', { name: 'New jobs' });
const rows = () => region().getByRole('listitem');

describe('new jobs in the panel, away from a job', () => {
  it('lists the three last kept, each opening its job in the dashboard, then how many more', async () => {
    shown({ since: KEPT, any: true }, NONE);
    await expect.element(region()).toBeVisible();
    const links = region().getByRole('link');
    // Its words are its name: the job, then where it is; no place, the company alone.
    expect(links.elements().map((link) => link.textContent)).toEqual([
      `Dock Scheduler Island Lines${DOT}Ystad, Sweden`,
      'Fleet Planner Northwind Freight',
      `Route Analyst Island Lines${DOT}Ystad, Sweden`,
      '2 more on the Jobs page',
    ]);
    const first = links.first().element();
    expect(first.getAttribute('href')).toBe(`${DASHBOARD}#/jobs/j5`);
    expect(first.getAttribute('target')).toBe('_blank');
    expect(links.last().element().getAttribute('href')).toBe(`${DASHBOARD}#/jobs`);
    expect(rows().elements()).toHaveLength(3);
  });

  it('draws each row as a target of its own, the chevron by both its lines', async () => {
    shown({ since: KEPT, any: true }, NONE);
    const row = region().getByRole('link').first();
    await expect.element(row).toBeVisible();
    const box = row.element().getBoundingClientRect();
    expect(box.height).toBeGreaterThanOrEqual(44);
    const chevron = row.element().querySelector('svg')?.getBoundingClientRect();
    if (chevron === undefined) throw new Error('No chevron.');
    // Centred on the row, give or take a pixel.
    expect(Math.abs(chevron.top + chevron.height / 2 - (box.top + box.height / 2))).toBeLessThan(1);
  });

  it('wraps a long title inside its row, never cut', async () => {
    const long = 'Senior Harbour Operations and Vessel Traffic Coordination Lead';
    shown({ since: [job('j9', long)], any: true }, NONE);
    const what = region().getByText(long);
    await expect.element(what).toBeVisible();
    const element = what.element();
    expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
    // Its lines, from the words themselves: the span is a box of its own in the row's grid.
    const words = document.createRange();
    words.selectNodeContents(element);
    const lines = new Set([...words.getClientRects()].map(({ top }) => Math.round(top)));
    expect(lines.size).toBeGreaterThan(1);
    const row = region().getByRole('link').element().getBoundingClientRect();
    expect(element.getBoundingClientRect().right).toBeLessThanOrEqual(row.right);
  });

  it('leaves out a job already in the applications, and says no more where none is left', async () => {
    shown({ since: KEPT.slice(0, 4), any: true }, { cards: [card('a1', 'j4')], goal: null });
    await expect.element(region()).toBeVisible();
    expect(
      region()
        .getByRole('link')
        .elements()
        .map((link) => link.textContent),
    ).toEqual([
      `Dock Scheduler Island Lines${DOT}Ystad, Sweden`,
      `Route Analyst Island Lines${DOT}Ystad, Sweden`,
      `Deck Officer Island Lines${DOT}Ystad, Sweden`,
    ]);
  });

  it('says there are no jobs yet on a first run, the way to the boards a link', async () => {
    shown({ since: [], any: false }, NONE);
    await expect
      .element(region().getByRole('paragraph'))
      .toHaveTextContent('No jobs yet. Pick the boards they come from');
    const link = region().getByRole('link', { name: 'Pick the boards they come from' });
    expect(link.element().getAttribute('href')).toBe(`${DASHBOARD}#/settings?focus=feed`);
    expect(rows().elements()).toHaveLength(0);
  });

  it('isn’t there with none new, or while either is read, or where the jobs can’t be', () => {
    for (const [kept, search] of [
      [
        { since: [], any: true },
        { cards: [], goal: null },
      ],
      [undefined, { cards: [], goal: null }],
      [{ since: KEPT, any: true }, undefined],
      ['unread', { cards: [], goal: null }],
    ] as const) {
      const host = shown(kept, search);
      expect(host.textContent).toBe('');
      root?.unmount();
      root = undefined;
      host.remove();
    }
  });

  it('shows them all where the applications can’t be read', async () => {
    shown({ since: KEPT.slice(0, 2), any: true }, 'unread');
    await expect.element(region()).toBeVisible();
    expect(rows().elements()).toHaveLength(2);
  });
});
