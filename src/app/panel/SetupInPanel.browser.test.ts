import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { FinishSetupInPanel } from '../onboarding/FinishSetup';
import { SidePanel } from '../SidePanel';
import type { AgentPanel, AgentShown } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';

/*
 * What's left of setting up, in the side panel: one row at the foot of its body while no form is
 * open, which opens onboarding at the step the person left.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The agent, showing one state, as a store gives it. */
const agentShowing = (shown: AgentShown): AgentPanel => ({
  shown: () => shown,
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
});
const READY = agentShowing({ state: { is: 'ready' }, title: TITLE });

/** Setup left at a step, with those done; never begun, by default, as it is after installing. */
const leftAt = (step: string | null = null, done: readonly string[] = []) =>
  ({
    get: (key: string) =>
      Promise.resolve(key === 'onboardingStep' ? step : key === 'onboardingDone' ? done : null),
  }) as unknown as Parameters<typeof FinishSetupInPanel>[0]['settings'];

/** The panel, 320px wide (its narrowest), beside a form or nothing, setup left at "Your profile"
 * with the resume and the AI done, or as `settings` has it. */
async function shown(form: boolean, agent = READY, settings = leftAt('profile', ['resume', 'ai'])) {
  const opened: string[] = [];
  const made = panel([field('e1', 'First name')]);
  if (!form) made.world.beside = { is: 'elsewhere' };
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, {
        application: made.app,
        agent,
        onAddResume: () => undefined,
        notice: createElement(FinishSetupInPanel, {
          settings,
          open: (address: string) => opened.push(address),
        }),
      }),
    );
  });
  await settled();
  await settled();
  return { opened };
}

const STRIP = 'Finish setting up, Step 3 of 6 · Your profile';

describe('what’s left of setting up, in the side panel', () => {
  it('is one row at the foot of the panel, its step in its name, that opens the step', async () => {
    const { opened } = await shown(false);
    const strip = page.getByRole('button', { name: STRIP });
    await expect.element(strip).toBeVisible();
    const row = strip.element();
    const body = row.closest('main');
    if (body === null) throw new Error('No body.');

    // Under what the page beside it shows, the last thing in the body.
    const empty = page.getByRole('heading', { name: 'open a job to start.' }).element();
    expect(row.getBoundingClientRect().top).toBeGreaterThan(empty.getBoundingClientRect().bottom);
    expect(body.lastElementChild?.contains(row)).toBe(true);

    // One line a target high, across the body inside its gutters, the words and the segments on it.
    const gutter = Number.parseFloat(getComputedStyle(body).paddingLeft);
    expect(row.getBoundingClientRect().height).toBe(44);
    expect(row.getBoundingClientRect().width).toBe(body.clientWidth - 2 * gutter);
    const states = [...row.querySelectorAll('[data-state]')].map((each) =>
      each.getAttribute('data-state'),
    );
    expect(states).toEqual(['done', 'done', 'current', 'upcoming', 'upcoming', 'upcoming']);
    const words = document.createRange();
    const text = row.firstChild;
    if (text === null) throw new Error('No words.');
    words.selectNode(text);
    const segments = row.querySelector('[data-state]')?.parentElement;
    if (segments == null) throw new Error('No segments.');
    expect(words.getBoundingClientRect().right).toBeLessThan(segments.getBoundingClientRect().left);
    expect(words.getClientRects()).toHaveLength(1);

    await userEvent.click(strip);
    expect(opened).toEqual(['#/profile']);
  });

  it('with setup not begun, says how much there is, all six to do, and opens its start', async () => {
    const { opened } = await shown(false, READY, leftAt());
    const strip = page.getByRole('button', {
      name: 'Finish setting up, 6 steps, a couple of minutes',
    });
    await expect.element(strip).toBeVisible();
    const states = [...strip.element().querySelectorAll('[data-state]')].map((each) =>
      each.getAttribute('data-state'),
    );
    expect(states).toEqual(Array.from({ length: 6 }, () => 'upcoming'));
    await userEvent.click(strip);
    expect(opened).toEqual(['#/welcome']);
  });

  it('isn’t there while a form is open', async () => {
    await shown(true);
    await expect.element(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(document.body.textContent).toContain('First name');
    expect(document.body.textContent).not.toContain('Finish setting up');
  });

  it('isn’t there while the agent works', async () => {
    await shown(false, agentShowing({ state: { is: 'working', lines: [] }, title: TITLE }));
    await expect.element(page.getByRole('heading', { name: TITLE })).toBeVisible();
    expect(document.body.textContent).not.toContain('Finish setting up');
  });
});
