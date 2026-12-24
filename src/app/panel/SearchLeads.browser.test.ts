import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { DashboardAddress } from '../../errors/Failure';
import type { Card } from '../applications/board';
import { SidePanel } from '../SidePanel';
import { field, panel, settled } from './application-world';
import type { Beside } from './beside';
import type { Search } from './search-glance';

/*
 * The panel away from a job, for someone with a search (DESIGN 7, "The panel away from a job has
 * something to do"): once they've used the panel, their search is its opening card, in the
 * Applications head's words; before, it's under the card that explains.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DASHBOARD = 'chrome-extension://fillfree/dashboard.html';
const HOUR = 3_600_000;

/** A made-up deck officer's application, sent a moment ago. */
const card = (id: string, more: Partial<Card> = {}): Card => ({
  id,
  stage: 'applied',
  title: 'Deck Officer',
  company: 'Harbourline',
  day: { sent: true, at: Date.now() },
  came: 1,
  due: [],
  ...more,
});

/** Jobs kept, none new since the Jobs page was looked at: one snapshot, as the store gives. */
const KEPT = { since: [], any: true };
const SAVED = card('s', { stage: 'saved', day: { sent: false, at: Date.now() } });

/** The panel, its search kept read as `first` till it's set to something else. */
async function shown(
  first: Search | 'unread' | undefined,
  { used = true, beside = { is: 'elsewhere' } }: { used?: boolean; beside?: Beside } = {},
) {
  let value = first;
  const listeners = new Set<() => void>();
  const made = panel([field('e1', 'First name')]);
  made.world.beside = beside;
  const host = document.createElement('div');
  host.style.width = '400px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: DASHBOARD },
        createElement(SidePanel, {
          application: made.app,
          onAddResume: () => undefined,
          formUse: { used: () => Promise.resolve(used), use: () => Promise.resolve() },
          kept: { subscribe: () => () => undefined, value: () => KEPT },
          search: {
            subscribe: (listener) => {
              listeners.add(listener);
              return () => {
                listeners.delete(listener);
              };
            },
            value: () => value,
          },
        }),
      ),
    );
  });
  await settled();
  return (next: Search) => {
    value = next;
    flushSync(() => {
      for (const listener of listeners) listener();
    });
  };
}

const search = () => page.getByRole('region', { name: 'Your search' });
const opening = () => page.getByRole('heading', { name: 'open a job to start.' });
/** The ground it's drawn on: the brand's where it leads. */
const brand = () => search().element().querySelector('[data-surface="brand"]');

describe('the search in the panel away from a job', () => {
  it('is the opening card once they’ve used the panel: what’s in play, the week, and the way to a job', async () => {
    await shown({
      cards: [
        card('a', { interviews: [{ start: Date.now() + HOUR, end: Date.now() + 2 * HOUR }] }),
        card('b', { stage: 'interviewing', day: { sent: true, at: 1 } }),
        SAVED,
      ],
      goal: 3,
    });
    await expect.element(search()).toBeVisible();
    expect(opening().elements()).toHaveLength(0);
    // Once, not again under itself.
    expect(search().elements()).toHaveLength(1);
    const words = brand()?.textContent;
    expect(words).toBe('Your search2 in play.1 of 3 sent this weekFind a job');
    expect(brand()?.querySelector('[data-size="title"]')?.textContent).toBe('2');
    expect(
      [...(brand()?.querySelectorAll('[data-state]') ?? [])].map((each) =>
        each.getAttribute('data-state'),
      ),
    ).toEqual(['done', 'upcoming', 'upcoming']);
    const way = search().getByRole('link', { name: 'Find a job' }).element();
    expect([way.getAttribute('href'), way.getAttribute('target')]).toEqual([
      `${DASHBOARD}#/jobs`,
      '_blank',
    ]);
    // What's next comes straight under it.
    const next = search().getByRole('link', { name: /^Interview Deck Officer at Harbourline/u });
    await expect.element(next).toBeVisible();
    expect(brand()?.contains(next.element())).toBe(false);
  });

  it('is led by an offer, as the Applications head is', async () => {
    await shown({
      cards: [card('a', { stage: 'offer', company: 'Island Lines' }), card('b')],
      goal: null,
    });
    await expect.element(search()).toBeVisible();
    expect(brand()?.textContent).toContain('an offer from Island Lines.');
    expect(brand()?.textContent).not.toContain('in play');
  });

  it('with no goal has the week in words alone, and says a week with none sent', async () => {
    const change = await shown({ cards: [SAVED], goal: null });
    await expect.element(search()).toBeVisible();
    expect(brand()?.textContent).toBe('Your search1 saved.None sent yet this weekFind a job');
    expect(brand()?.querySelectorAll('[data-state]')).toHaveLength(0);
    // Sent in another tab, it counts at once.
    change({ cards: [card('s')], goal: null });
    expect(brand()?.textContent).toBe('Your search1 in play.1 sent this weekFind a job');
  });

  it('comes under the card that explains until they’ve used the panel', async () => {
    await shown({ cards: [card('a')], goal: null }, { used: false });
    await expect.element(opening()).toBeVisible();
    await expect.element(search()).toBeVisible();
    expect(brand()).toBeNull();
    expect(
      opening().element().compareDocumentPosition(search().element()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('leaves the opening card where there’s no application, or they can’t be read', async () => {
    for (const none of [{ cards: [], goal: 5 }, 'unread'] as const) {
      await shown(none);
      await expect.element(opening()).toBeVisible();
      expect(search().elements()).toHaveLength(0);
      root?.unmount();
      root = undefined;
      document.body.replaceChildren();
    }
  });

  it('shows neither while the applications are read, so nothing shows only to go', async () => {
    const change = await shown(undefined);
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(opening().elements()).toHaveLength(0);
    change({ cards: [card('a')], goal: null });
    await expect.element(search()).toBeVisible();
    expect(opening().elements()).toHaveLength(0);
  });

  it('stays quiet beside a page with something of its own to do', async () => {
    await shown(
      { cards: [card('a')], goal: null },
      { beside: { is: 'ask', tabId: 1, page: 'https://www.linkedin.com/jobs/view/1' } },
    );
    await expect.element(search()).toBeVisible();
    expect(search().elements()).toHaveLength(1);
    expect(brand()).toBeNull();
  });
});
