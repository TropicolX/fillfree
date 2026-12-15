import { Dexie } from 'dexie';
import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../ui/tokens.css';
import '../ui/base.css';
import { PageHead } from '../app/PageHead';
import { ROUTES, type Route } from '../app/router';
import { Shell } from '../app/Shell';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { RecordsRepository } from '../tracker/records-repository';
import { railAsk } from './rail-ask';

/* The rail's rating ask (SPEC 4.16; DESIGN 7, "The two asks"), in each browser's build. */

const LISTING = 'https://store.example.test/fillfree/reviews';
const BROWSERS = ['chrome', 'edge', 'firefox'] as const;
const STORES = {
  chrome: 'the Chrome Web Store',
  edge: 'Microsoft Edge Add-ons',
  firefox: 'Firefox Add-ons',
};

let root: Root | undefined;
const opened: AppDb[] = [];

afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  location.hash = '';
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

/** A database with `count` applications gone out. */
async function withSent(count: number) {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  const records = new RecordsRepository(db);
  for (let each = 0; each < count; each += 1) {
    await records.addByHand({ title: `Deck Officer ${String(each)}`, stage: 'applied', sentAt: 1 });
  }
  return { settings: new SettingsRepository(db), records };
}

function show(ask: ReturnType<typeof railAsk>) {
  location.hash = '#/applications';
  const pages = Object.fromEntries(ROUTES.map((each) => [each, null])) as Record<Route, ReactNode>;
  // Applications draws its own head, and with it the page's heading.
  pages.applications = createElement(PageHead, { title: 'Applications', counting: true });
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(Shell, { pages, ask }));
  });
}

const card = () => page.getByRole('region', { name: 'From fillfree' });

/** Lets the ask's read land, for a test that nothing shows. */
const aMoment = () => new Promise((done) => setTimeout(done, 300));

describe('the rating ask', () => {
  it.each(BROWSERS)(
    'shows in %s’s build once three have gone out, naming its store and leading to its listing',
    async (browser) => {
      const { settings, records } = await withSent(3);
      show(railAsk({ settings, records, browser, listings: { [browser]: LISTING } }));

      await expect
        .element(
          card().getByText(
            `If fillfree has been useful, a rating on ${STORES[browser]} helps other people find it.`,
            { exact: true },
          ),
        )
        .toBeVisible();
      const rate = card().getByRole('link', { name: 'Rate fillfree' });
      await expect.element(rate).toHaveAttribute('href', LISTING);
      await expect.element(rate).toHaveAttribute('target', '_blank');
      await expect.element(card().getByRole('button', { name: 'No thanks' })).toBeVisible();
      // Under the rail's pages, not among them.
      expect(page.getByRole('navigation').element().contains(card().element())).toBe(false);
      expect(await settings.get('asksShown')).toEqual(['rating']);
    },
  );

  it.each(BROWSERS)('shows nothing in %s’s build without its listing', async (browser) => {
    const { settings, records } = await withSent(3);
    const other = browser === 'chrome' ? 'firefox' : 'chrome';
    // The listings as they are, with none, then another browser's only.
    for (const listings of [undefined, { [other]: LISTING }]) {
      root?.unmount();
      document.body.replaceChildren();
      show(
        railAsk({ settings, records, browser, ...(listings === undefined ? {} : { listings }) }),
      );
      await aMoment();
      await expect.element(card()).not.toBeInTheDocument();
    }
    expect(await settings.get('asksShown')).toEqual([]);
  });

  it('shows nothing before three have gone out', async () => {
    const { settings, records } = await withSent(2);
    show(railAsk({ settings, records, browser: 'chrome', listings: { chrome: LISTING } }));

    await aMoment();
    await expect.element(card()).not.toBeInTheDocument();
  });

  it('closes for good at one press of “No thanks”, and focus goes to the page’s heading', async () => {
    const { settings, records } = await withSent(3);
    const listings = { chrome: LISTING };
    show(railAsk({ settings, records, browser: 'chrome', listings }));

    await card().getByRole('button', { name: 'No thanks' }).click();
    await expect.element(card()).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading', { level: 1 })).toHaveFocus();

    // The dashboard opened again: it's been asked.
    root?.unmount();
    document.body.replaceChildren();
    show(railAsk({ settings, records, browser: 'chrome', listings }));
    await aMoment();
    await expect.element(card()).not.toBeInTheDocument();
  });

  it('closes for good from the keyboard', async () => {
    const { settings, records } = await withSent(3);
    show(railAsk({ settings, records, browser: 'chrome', listings: { chrome: LISTING } }));
    await expect.element(card()).toBeVisible();

    (card().getByRole('link', { name: 'Rate fillfree' }).element() as HTMLElement).focus();
    await userEvent.tab();
    await expect.element(card().getByRole('button', { name: 'No thanks' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect.element(card()).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('closes as “Rate fillfree” opens the listing', async () => {
    const { settings, records } = await withSent(3);
    show(railAsk({ settings, records, browser: 'chrome', listings: { chrome: LISTING } }));
    // The listing isn't opened in the test's browser.
    const listening = new AbortController();
    document.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
      },
      { capture: true, signal: listening.signal },
    );

    await card().getByRole('link', { name: 'Rate fillfree' }).click();
    await expect.element(card()).not.toBeInTheDocument();
    listening.abort();
  });
});
