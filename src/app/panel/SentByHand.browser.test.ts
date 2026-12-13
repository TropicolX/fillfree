import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { DashboardAddress } from '../../errors/Failure';
import { SidePanel } from '../SidePanel';
import { field, panel, settled, TITLE } from './application-world';
import type { HandSent, HandSentsBeside } from './hand-sent';
import type { Field } from '../../page/snapshot/fields';
import type { Saving } from './saving';

/*
 * An application the person just sent by hand on a board's page, as the side panel beside its tab
 * says it: what the background keeps, through a stand-in.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DASHBOARD = 'chrome-extension://fillfree/dashboard.html';
const NO_FORM = 'No form on this page yet.';

/** A stand-in for what's kept: each tab's send, changed by `send`, gone by `forget`. */
function sentsOf(first: Record<number, HandSent> = {}) {
  const kept = new Map(Object.entries(first).map(([tab, sent]) => [Number(tab), sent]));
  const watchers = new Map<number, Set<() => void>>();
  const tell = (tabId: number) => {
    for (const heard of watchers.get(tabId) ?? []) heard();
  };
  const sents: HandSentsBeside = {
    shown: (tabId) => Promise.resolve(kept.get(tabId)),
    watch: (tabId, heard) => {
      const all = watchers.get(tabId) ?? new Set();
      all.add(heard);
      watchers.set(tabId, all);
      return () => all.delete(heard);
    },
  };
  return {
    sents,
    send: (tabId: number, sent: HandSent) => {
      kept.set(tabId, sent);
      tell(tabId);
    },
    forget: (tabId: number) => {
      kept.delete(tabId);
      tell(tabId);
    },
  };
}

/** A stand-in for saving the job on the page: none is kept at its address. */
const saving: Saving = {
  keptAt: () => Promise.resolve(undefined),
  keepWhy: () => Promise.resolve(true),
  whyAt: () => Promise.resolve(undefined),
  save: () => Promise.reject(new Error('Not pressed in these tests.')),
};

/**
 * The side panel, 380px wide, beside tab 7 showing `fields` at a job's page: none, as a page
 * after a send.
 */
async function besideOf(handSent: HandSentsBeside, fields: Field[] = []) {
  const made = panel(fields);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields,
    address: 'https://jobs.example/harbourline/deck-officer/thanks',
  };
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress.Provider,
        { value: DASHBOARD },
        createElement(SidePanel, {
          application: made.app,
          saving,
          handSent,
          onAddResume: () => undefined,
        }),
      ),
    );
  });
  await settled();
  return made;
}

const line = (words: string) => page.getByRole('status').filter({ hasText: words });
const saveButton = () => page.getByRole('button', { name: 'Save this job' });

describe('an application sent by hand, as the panel beside its tab says it', () => {
  it('says it was added at Applied in the place of the line that there’s no form, with the way to it', async () => {
    const { sents } = sentsOf({ 7: { id: 'r1', was: 'none' } });
    await besideOf(sents);

    await expect.element(line('Added to your applications, at Applied.')).toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/r1`);
    expect(line(NO_FORM).elements()).toHaveLength(0);
    expect(page.getByRole('button', { name: 'Read the page again' }).elements()).toHaveLength(0);
    // It takes no focus: the person is on the page.
    expect(document.activeElement).toBe(document.body);
  });

  it('says one kept before moved to Applied as it comes, in the same line, so it’s read out', async () => {
    const { sents, send } = sentsOf();
    await besideOf(sents);
    await expect.element(line(NO_FORM)).toBeVisible();
    const said = line(NO_FORM).element();

    send(7, { id: 'r1', was: 'unsent' });

    await expect.element(line('Moved to Applied in your applications.')).toBeVisible();
    expect(line('Moved to Applied in your applications.').element()).toBe(said);
    await expect
      .element(page.getByRole('link', { name: 'Open it' }))
      .toHaveAttribute('href', `${DASHBOARD}#/applications/r1`);
  });

  it('says nothing of a send in another tab, and the line goes once the send does', async () => {
    const { sents, send, forget } = sentsOf({ 8: { id: 'r2', was: 'none' } });
    await besideOf(sents);
    await expect.element(line(NO_FORM)).toBeVisible();
    await expect.element(saveButton()).toBeVisible();

    send(7, { id: 'r1', was: 'none' });
    await expect.element(line('Added to your applications, at Applied.')).toBeVisible();
    // Kept, the job isn't offered to save while the line says so.
    expect(saveButton().elements()).toHaveLength(0);
    forget(7);

    await expect.element(line(NO_FORM)).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Read the page again' })).toBeVisible();
    await expect.element(saveButton()).toBeVisible();
    expect(page.getByRole('link', { name: 'Open it' }).elements()).toHaveLength(0);
  });

  it('says nothing over a form on the page, which offers its job to save as ever', async () => {
    const { sents } = sentsOf({ 7: { id: 'r1', was: 'none' } });
    await besideOf(sents, [field('e1', 'First name')]);

    await expect.element(saveButton()).toBeVisible();
    expect(line('Added to your applications').elements()).toHaveLength(0);
    expect(page.getByRole('link', { name: 'Open it' }).elements()).toHaveLength(0);
  });
});
