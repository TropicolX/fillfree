import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { DashboardAddress } from '../../errors/Failure';
import { DOT } from '../../lib/text';
import type { Card } from '../applications/board';
import { FitScores } from '../feed/fit-scores';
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

/** Fits as given, by job, each from a posting whose one line names its job; `hold` keeps them out. */
const fitsOf = (scores: Record<string, number>, hold = () => Promise.resolve<unknown>(undefined)) =>
  new FitScores(
    ({ terms }) => {
      const score = scores[terms[0]?.shown ?? ''];
      return score === undefined ? undefined : { score, fits: [], gaps: [], words: [] };
    },
    async (ids) => {
      await hold();
      return ids.map((jobId) => ({
        jobId,
        from: `lever|${jobId}`,
        stamp: '0'.repeat(64),
        parts: [{ headings: ['What you bring'], lines: [jobId], items: [0] }],
      }));
    },
  );

/** Where `useScores` gets them, one function for the life of the block. */
const from = (scores: FitScores | undefined) => () => Promise.resolve(scores);

/** A value as it's kept read, which `set` changes. */
const changing = <T>(first: T): Live<T> & { set: (value: T) => void } => {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    value: () => value,
    set: (next) => {
      value = next;
      for (const listener of listeners) listener();
    },
  };
};

/** The block, as wide as the panel's body at its narrowest. */
function shown(
  kept: Live<Kept | 'unread' | undefined> | Kept | 'unread' | undefined,
  search: Search | 'unread' | undefined,
  newScores?: () => Promise<FitScores | undefined>,
) {
  const host = document.createElement('div');
  host.style.width = '288px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: DASHBOARD },
        createElement(NewJobs, {
          kept: typeof kept === 'object' && 'subscribe' in kept ? kept : still(kept),
          search: still(search),
          ...(newScores === undefined ? {} : { newScores }),
        }),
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

  it('isn’t there with none new or none kept, or while either is read, or where the jobs can’t be', () => {
    for (const [kept, search] of [
      [
        { since: [], any: true },
        { cards: [], goal: null },
      ],
      [
        { since: [], any: false },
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

  describe('with fits to go by', () => {
    const fitted = () => page.getByRole('region', { name: 'New jobs, best fit first' });
    const links = () => fitted().getByRole('listitem').getByRole('link');
    /** What each row is called, in their order. */
    const called = async (names: readonly string[]) => {
      expect(links().elements()).toHaveLength(names.length);
      for (const [at, name] of names.entries()) {
        await expect.element(links().nth(at)).toHaveAccessibleName(name);
      }
    };

    it('lists the best fits first, each score said after its words and drawn before them', async () => {
      shown({ since: KEPT, any: true }, NONE, from(fitsOf({ j5: 35, j3: 82, j2: 64, j1: 12 })));
      await expect.element(fitted()).toBeVisible();
      await called([
        `Route Analyst Island Lines${DOT}Ystad, Sweden Fit 82 of 100`,
        `Deck Officer Island Lines${DOT}Ystad, Sweden Fit 64 of 100`,
        `Dock Scheduler Island Lines${DOT}Ystad, Sweden Fit 35 of 100`,
      ]);
      await expect.element(fitted().getByText('2 more on the Jobs page')).toBeVisible();
      for (const row of fitted().getByRole('listitem').elements()) {
        const [score, what] = [row.querySelector('div'), row.querySelector('span')];
        if (score === null || what === null) throw new Error('No score or title.');
        expect(score.getBoundingClientRect().right).toBeLessThan(what.getBoundingClientRect().left);
      }
    });

    it('keeps the titles in one column where a job has no score', async () => {
      shown({ since: KEPT.slice(0, 3), any: true }, NONE, from(fitsOf({ j4: 82 })));
      await expect.element(fitted()).toBeVisible();
      await called([
        'Fleet Planner Northwind Freight Fit 82 of 100',
        `Dock Scheduler Island Lines${DOT}Ystad, Sweden`,
        `Route Analyst Island Lines${DOT}Ystad, Sweden`,
      ]);
      const lefts = fitted()
        .getByRole('listitem')
        .elements()
        .map((row) => Math.round(row.querySelector('span')?.getBoundingClientRect().left ?? -1));
      expect(new Set(lefts).size).toBe(1);
    });

    it('waits till the fits are in, so no row changes place in front of the person', async () => {
      const wait = Promise.withResolvers<undefined>();
      const asked = vi.fn(() => wait.promise);
      const host = shown({ since: KEPT, any: true }, NONE, from(fitsOf({ j1: 90 }, asked)));
      await expect.poll(() => asked.mock.calls.length).toBe(1);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(host.textContent).toBe('');
      wait.resolve(undefined);
      await expect.element(fitted()).toBeVisible();
      await called([
        `Port Clerk Island Lines${DOT}Ystad, Sweden Fit 90 of 100`,
        `Dock Scheduler Island Lines${DOT}Ystad, Sweden`,
        'Fleet Planner Northwind Freight',
      ]);
    });

    it('keeps the ones shown while the fit of one come since is worked out', async () => {
      const hold = vi
        .fn(() => Promise.resolve<unknown>(undefined))
        .mockImplementationOnce(() => Promise.resolve(undefined))
        .mockImplementation(() => new Promise(() => undefined));
      const scores = fitsOf({ j9: 99, j3: 50 }, hold);
      const kept = changing<Kept | 'unread' | undefined>({ since: KEPT, any: true });
      shown(kept, NONE, from(scores));
      await expect.element(fitted()).toBeVisible();
      const before = [
        `Route Analyst Island Lines${DOT}Ystad, Sweden Fit 50 of 100`,
        `Dock Scheduler Island Lines${DOT}Ystad, Sweden`,
        'Fleet Planner Northwind Freight',
      ];
      await called(before);
      kept.set({ since: [job('j9', 'Harbour Pilot'), ...KEPT], any: true });
      await expect.poll(() => hold.mock.calls.length).toBe(2);
      await called(before);
    });

    it('lists the last kept with no scores where there’s no profile to measure, or it can’t be read', async () => {
      for (const newScores of [from(undefined), () => Promise.reject(new Error('Closed.'))]) {
        const host = shown({ since: KEPT, any: true }, NONE, newScores);
        await expect.element(page.getByRole('heading', { name: 'New jobs' })).toBeVisible();
        expect(host.querySelector('h2')?.textContent).toBe('New jobs');
        expect(host.querySelector('a')?.textContent).toBe(
          `Dock Scheduler Island Lines${DOT}Ystad, Sweden`,
        );
        expect(host.querySelector('a div')).toBeNull();
        root?.unmount();
        root = undefined;
        host.remove();
      }
    });

    it('reads the profile as the first job comes, so one made meanwhile is measured', async () => {
      const newScores = vi.fn(from(fitsOf({ j3: 82 })));
      const kept = changing<Kept | 'unread' | undefined>({ since: [], any: false });
      const host = shown(kept, NONE, newScores);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(newScores).not.toHaveBeenCalled();
      kept.set({ since: KEPT, any: true });
      await expect.element(fitted()).toBeVisible();
      expect(newScores).toHaveBeenCalledOnce();
      // Looked at on the Jobs page, none is new, and the block goes.
      kept.set({ since: [], any: true });
      await expect.poll(() => host.textContent).toBe('');
    });

    it('wraps a long title beside its score inside the row', async () => {
      const long = 'Senior Harbour Operations and Vessel Traffic Coordination Lead';
      shown({ since: [job('j9', long)], any: true }, NONE, from(fitsOf({ j9: 100 })));
      const what = fitted().getByText(long);
      await expect.element(what).toBeVisible();
      const element = what.element();
      expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
      const row = fitted().getByRole('link').element();
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
      const chevron = row.querySelector('svg')?.getBoundingClientRect();
      expect(element.getBoundingClientRect().right).toBeLessThanOrEqual(chevron?.left ?? 0);
    });
  });
});
