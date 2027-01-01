import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { DashboardAddress } from '../../errors/Failure';
import type { Card } from '../applications/board';
import type { Search } from './search-glance';
import { YourSearch } from './YourSearch';

/* A made-up deck officer's search, under the side panel's head card on its quiet pages. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** Tuesday 15 December 2026, 10:00, in the browser's own time. */
const NOW = new Date(2026, 11, 15, 10).getTime();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const DASHBOARD = 'chrome-extension://fillfree/dashboard.html';

const card = (id: string, more: Partial<Card> = {}): Card => ({
  id,
  stage: 'applied',
  title: 'Deck Officer',
  company: 'Harbourline',
  day: { sent: true, at: NOW - HOUR },
  came: NOW,
  due: [],
  ...more,
});

/** The search as it's kept read, changed when the test says. */
function kept(first: Search | 'unread' | undefined) {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    view: {
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      value: () => value,
    },
    set: (next: Search) => {
      value = next;
      for (const listener of listeners) listener();
    },
  };
}

/** The block, as wide as the panel's body at its narrowest. */
function shown(search: ReturnType<typeof kept>, width = 288) {
  const host = document.createElement('div');
  host.style.width = `${String(width)}px`;
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: DASHBOARD },
        createElement(YourSearch, { view: search.view, now: () => NOW }),
      ),
    );
  });
  return host;
}

const region = () => page.getByRole('region', { name: 'Your search' });

describe('the search on the panel’s quiet pages', () => {
  it('says where it can’t be read, with the way to try again', async () => {
    shown(kept('unread'));
    await expect.element(page.getByText('fillfree couldn’t read your applications.')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  it('holds no room while it’s read, or with no application', () => {
    for (const first of [undefined, { cards: [], goal: 5 }]) {
      const host = shown(kept(first));
      expect(host.childElementCount).toBe(0);
      root?.unmount();
      host.remove();
    }
  });

  it('says what’s in play and the week, a segment of the goal for each this week', async () => {
    shown(kept({ cards: [card('a'), card('b', { stage: 'interviewing' })], goal: 5 }));

    await expect.element(region()).toBeVisible();
    await expect
      .element(region().getByText('2 in play\u00a0· 2 of 5 sent this week'))
      .toBeVisible();
    const segments = [...region().element().querySelectorAll('[data-state]')];
    expect(segments.map((segment) => segment.getAttribute('data-state'))).toEqual([
      'done',
      'done',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    // Nothing more to open: no interview, no step due.
    expect(region().element().querySelectorAll('a')).toHaveLength(0);
  });

  it('opens each row’s application in a tab of its own', async () => {
    shown(
      kept({
        cards: [
          card('met', {
            title: 'Harbour Pilot',
            company: 'Practice Studio',
            interviews: [{ start: NOW + DAY, end: NOW + DAY + HOUR }],
          }),
          card('due', { due: [{ id: 's1', words: 'Send references', due: '2026-12-18', at: 1 }] }),
        ],
        goal: null,
      }),
    );

    const interview = region().getByRole('link', { name: /^Interview Harbour Pilot at/u });
    await expect.element(interview).toBeVisible();
    expect(interview.element().textContent).toMatch(/Tomorrow\s·\s/u);
    expect(interview.element().getAttribute('href')).toBe(`${DASHBOARD}#/applications/met`);
    expect(interview.element().getAttribute('target')).toBe('_blank');
    const step = region().getByRole('link', { name: /^Next step Send references/u });
    expect(step.element().textContent).toMatch(/Due .*18.*Deck Officer\s·\sHarbourline$/u);
    expect(step.element().getAttribute('href')).toBe(`${DASHBOARD}#/applications/due`);
    // Not due yet: its day plain.
    expect(step.element().querySelector('[data-size="label"]')).toBeNull();
  });

  it('marks a step due by today on the highlighter, as the dashboard’s steps do', async () => {
    shown(
      kept({
        cards: [card('due', { due: [{ id: 's1', words: 'Call', due: '2026-12-14', at: 1 }] })],
        goal: null,
      }),
    );

    const step = region().getByRole('link', { name: /^Next step Call /u });
    await expect.element(step).toBeVisible();
    expect(step.element().querySelector('[data-size="label"]')?.textContent).toMatch(
      /^Overdue since /u,
    );
  });

  it('wraps long words in rows of 44px or more at the narrowest panel, never cut', async () => {
    const long = 'Send the signed sea-service testimonials to the harbour master’s office';
    shown(
      kept({
        cards: [
          card('due', {
            title: 'Senior Second Officer, Dynamic Positioning (Offshore Construction Vessels)',
            company: 'Northwind Freight & Ferries International',
            due: [{ id: 's1', words: long, due: '2026-12-18', at: 1 }],
            interviews: [{ start: NOW + 2 * DAY, end: NOW + 2 * DAY + HOUR }],
          }),
        ],
        goal: 30,
      }),
    );

    await expect.element(region().getByText(long)).toBeVisible();
    for (const link of region().element().querySelectorAll('a')) {
      expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
    }
    // A goal past 15: one bar, filled to its share.
    expect(region().element().querySelector('[style*="--share"]')).not.toBeNull();
  });

  it('counts again as what it’s read from changes', async () => {
    const search = kept({ cards: [card('a')], goal: 5 });
    shown(search);
    await expect
      .element(region().getByText('1 in play\u00a0· 1 of 5 sent this week'))
      .toBeVisible();

    flushSync(() => {
      search.set({ cards: [card('a'), card('b')], goal: 5 });
    });

    await expect
      .element(region().getByText('2 in play\u00a0· 2 of 5 sent this week'))
      .toBeVisible();
  });
});
