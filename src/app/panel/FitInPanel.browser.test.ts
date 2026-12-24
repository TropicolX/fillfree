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
import type { FitHere } from './fit-here';
import type { HandSentsBeside } from './hand-sent';

/*
 * The job's fit in the side panel, as the Jobs page gives it: its score in the heading beside a
 * made-up form at a made-up address, and what makes it up where there's no form. The world gives
 * the fit.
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

/** A fit of `score`, with something in each of its lists. */
const fitOf = (score: number, named?: string): FitHere => ({
  score,
  fits: [{ kind: 'terms', terms: ['Tidal modelling'] }],
  gaps: [{ kind: 'years', asked: 7, have: 4 }],
  words: ['bridge simulators'],
  named,
});

/**
 * The side panel, 380px wide, beside a page called `title`, its job's fit `fit`: a form's, or a
 * posting's with none on it (`form: false`), sent by hand already where `sent` says so.
 */
async function beside(
  fit: FitHere | undefined,
  {
    title = TITLE,
    form: hasForm = true,
    sent = false,
  }: { title?: string; form?: boolean; sent?: boolean } = {},
) {
  const form = hasForm ? [field('e1', 'First name')] : [];
  const handSent: HandSentsBeside = {
    shown: () => Promise.resolve(sent ? { id: 'r1', was: 'none' } : undefined),
    watch: () => () => undefined,
  };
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
      createElement(SidePanel, {
        application: made.app,
        agent,
        handSent,
        onAddResume: () => undefined,
      }),
    );
  });
  await settled();
  return { made, host };
}

/** The heading's words: "On this page", the page's title, and its fit where it has one. */
const heading = () =>
  page.getByRole('heading', { level: 1 }).element().closest('header')?.textContent ?? '';

/** What makes the fit up, under the way on. */
const why = () => page.getByRole('region', { name: 'How you fit this job' });

describe('the job’s fit in the side panel', () => {
  it('shows its score at the heading’s end, asked for by the page’s address and title', async () => {
    const { made } = await beside(fitOf(82));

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
    const { host } = await beside(fitOf(54), { title: long });

    const score = page.getByText('54', { exact: true });
    await expect.element(score).toBeVisible();
    const edge = host.getBoundingClientRect().right;
    expect(score.element().getBoundingClientRect().right).toBeLessThanOrEqual(edge);
    const title = page.getByRole('heading', { level: 1 }).element().getBoundingClientRect();
    expect(title.right).toBeLessThanOrEqual(score.element().getBoundingClientRect().left);
  });

  it('says what makes it up under the way on, where there’s no form to fill', async () => {
    await beside(fitOf(82), { form: false });

    await expect.element(why()).toBeVisible();
    const said = [...why().element().querySelectorAll('h2, h3, li, p')].map(
      (line) => line.textContent,
    );
    expect(said).toEqual([
      'How you fit this job',
      'What fits',
      'Tidal modelling, which it asks for.',
      'What it asks for that your profile doesn’t show',
      '7 years; your roles add up to 4.',
      'Words it uses that your profile doesn’t',
      'bridge simulators',
      'Worked out on this device, from your profile and the posting.',
    ]);
    const wayOn = page.getByRole('button', { name: 'Read the page again' }).element();
    expect(wayOn.getBoundingClientRect().bottom).toBeLessThan(
      why().element().getBoundingClientRect().top,
    );
    // The number stays where it is beside a form.
    expect(heading()).toMatch(/Fit 82 of 100/);
  });

  it('names the profile it’s against, where more than one is kept', async () => {
    await beside(fitOf(82, 'Pilotage roles'), { form: false });

    await expect.element(why()).toBeVisible();
    expect(why().element().textContent).toMatch(/from Pilotage roles and the posting\.$/);
  });

  it('gives the panel to the form once there’s one, and to what was said once it’s sent', async () => {
    await beside(fitOf(82));
    await expect.element(page.getByRole('button', { name: 'Fill it' })).toBeVisible();
    expect(why().elements()).toHaveLength(0);

    root?.unmount();
    document.body.replaceChildren();
    await beside(fitOf(82), { form: false, sent: true });
    await expect.element(page.getByText('Added to your applications, at Applied.')).toBeVisible();
    expect(why().elements()).toHaveLength(0);
  });

  it('has nothing under the way on where the job has no fit', async () => {
    await beside(undefined, { form: false });

    await expect.element(page.getByRole('button', { name: 'Read the page again' })).toBeVisible();
    expect(why().elements()).toHaveLength(0);
  });
});
