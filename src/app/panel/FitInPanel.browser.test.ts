import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';

/*
 * The job's fit in the side panel's heading, as the Jobs page gives it: a made-up form at a
 * made-up address, its fit given by the world.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ADDRESS = 'https://jobs.example/harbourline/deck-officer';

/** The agent, ready to apply where the panel offers it: one state, as a store gives it. */
const READY = { state: { is: 'ready' }, title: TITLE } as const;
const agent: AgentPanel = {
  shown: () => READY,
  subscribe: () => () => undefined,
  apply: () => undefined,
  again: () => undefined,
  carryOn: () => undefined,
  stop: () => undefined,
  notAllowed: () => undefined,
  back: () => undefined,
  asked: () => undefined,
  show: () => Promise.resolve(false),
  put: () => undefined,
  tookOut: () => undefined,
};

/** The side panel, 380px wide, beside a made-up form called `title`, its job's fit `fit`. */
async function beside(fit: number | undefined, title = TITLE) {
  const form = [field('e1', 'First name')];
  const made = panel(form);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title,
    fields: form,
    address: ADDRESS,
  };
  if (fit !== undefined) made.world.fits[ADDRESS] = fit;
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, { application: made.app, agent, onAddResume: () => undefined }),
    );
  });
  await settled();
  return { made, host };
}

/** The heading's words: "On this page", the page's title, and its fit where it has one. */
const heading = () =>
  page.getByRole('heading', { level: 1 }).element().closest('header')?.textContent ?? '';

describe('the job’s fit in the side panel', () => {
  it('shows its score at the heading’s end, asked for by the page’s address and title', async () => {
    const { made } = await beside(82);

    await expect.element(page.getByText('82', { exact: true })).toBeVisible();
    expect(heading()).toMatch(/^On this page.*Fit 82 of 100/);
    expect(made.world.fitsAsked).toEqual([[ADDRESS, TITLE]]);
  });

  it('shows none where the job has no fit', async () => {
    await beside(undefined);

    await expect.element(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(heading()).not.toMatch(/Fit/);
  });

  it('keeps the score in the panel beside a long title, which wraps', async () => {
    const long = `Senior ${'Marine Operations Coordinator, Northern Islands '.repeat(3)}`;
    const { host } = await beside(54, long);

    const score = page.getByText('54', { exact: true });
    await expect.element(score).toBeVisible();
    const edge = host.getBoundingClientRect().right;
    expect(score.element().getBoundingClientRect().right).toBeLessThanOrEqual(edge);
    const title = page.getByRole('heading', { level: 1 }).element().getBoundingClientRect();
    expect(title.right).toBeLessThanOrEqual(score.element().getBoundingClientRect().left);
  });
});
