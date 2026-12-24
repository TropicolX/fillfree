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
import type { Beside } from './beside';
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

/**
 * Setup left at a step, with those done, put away from the panel or not, by someone who has used
 * the panel or not; never begun, by default, as it is after installing. What's kept is in `kept`.
 */
function leftAt(
  step: string | null = null,
  done: readonly string[] = [],
  hidden: boolean | 'unreadable' = false,
  used: boolean | 'unreadable' = false,
) {
  const kept: [string, unknown][] = [];
  const read = (key: string) =>
    key === 'onboardingStep'
      ? step
      : key === 'onboardingDone'
        ? done
        : key === 'setupHiddenInPanel'
          ? hidden
          : key === 'formUsed'
            ? used
            : null;
  const settings = {
    get: (key: string) =>
      (key === 'setupHiddenInPanel' && hidden === 'unreadable') ||
      (key === 'formUsed' && used === 'unreadable')
        ? Promise.reject(new Error('The store is closed.'))
        : Promise.resolve(read(key)),
    set: (key: string, value: unknown) => {
      kept.push([key, value]);
      return Promise.resolve();
    },
  } as unknown as Parameters<typeof FinishSetupInPanel>[0]['settings'];
  return Object.assign(settings, { kept });
}

/** The panel, 320px wide (its narrowest), beside a form or nothing, setup left at "Your profile"
 * with the resume and the AI done, or as `settings` has it. */
async function shown(
  form: boolean,
  agent = READY,
  settings = leftAt('profile', ['resume', 'ai']),
  beside: Beside = { is: 'elsewhere' },
) {
  const opened: string[] = [];
  const made = panel([field('e1', 'First name')]);
  if (!form) made.world.beside = beside;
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
        fresh: createElement('p', null, 'The new jobs'),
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

const ROW = 'Finish setting up Check your profile 2 of 6 done';

/** Each segment's state on the row. */
const statesOn = (row: Element) =>
  [...row.querySelectorAll('[data-state]')].map((each) => each.getAttribute('data-state'));

describe('what’s left of setting up, in the side panel', () => {
  it('is one row at the foot of the panel saying the step to do next and how far, that opens it', async () => {
    const { opened } = await shown(false);
    const button = page.getByRole('button', { name: ROW });
    await expect.element(button).toBeVisible();
    const row = button.element();
    const body = row.closest('main');
    if (body === null) throw new Error('No body.');

    // Under what the page beside it shows, the last thing in the body.
    const empty = page.getByRole('heading', { name: 'open a job to start.' }).element();
    expect(row.getBoundingClientRect().top).toBeGreaterThan(empty.getBoundingClientRect().bottom);
    expect(body.lastElementChild?.contains(row)).toBe(true);

    // Across the body inside its gutters: what it is, the step in bold, then the segments and the
    // count, a line each.
    const gutter = Number.parseFloat(getComputedStyle(body).paddingLeft);
    expect(row.getBoundingClientRect().width).toBe(body.clientWidth - 2 * gutter);
    const lines = ['Finish setting up', 'Check your profile', '2 of 6 done'].map((words) =>
      page.getByText(words, { exact: true }).element().getBoundingClientRect(),
    );
    expect(lines.map(({ top }) => top)).toEqual(
      [...lines.map(({ top }) => top)].sort((a, b) => a - b),
    );
    expect(lines[0]?.bottom).toBeLessThanOrEqual(lines[1]?.top ?? 0);
    expect(lines[1]?.bottom).toBeLessThanOrEqual(lines[2]?.top ?? 0);
    expect(getComputedStyle(page.getByText('Check your profile').element()).fontWeight).toBe('700');
    // The bar counts what's done; the step to do next is the line over it, not a segment.
    expect(statesOn(row)).toEqual(['done', 'done', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
    // Its × at its top right, a target of its own, the words kept clear of it.
    const hide = page
      .getByRole('button', { name: 'Hide Finish setting up' })
      .element()
      .getBoundingClientRect();
    const box = row.getBoundingClientRect();
    expect([hide.width, hide.height, hide.top, hide.right]).toEqual([44, 44, box.top, box.right]);
    expect(lines.every(({ right }) => right <= hide.left)).toBe(true);

    await userEvent.click(button);
    expect(opened).toEqual(['#/profile']);
  });

  it('with setup not begun, says how much there is and opens the resume, the first step', async () => {
    const { opened } = await shown(false, READY, leftAt());
    const button = page.getByRole('button', {
      name: 'Finish setting up Add your resume 6 steps, a couple of minutes',
    });
    await expect.element(button).toBeVisible();
    // None done, none filled: "Add your resume" over the bar says where to start.
    expect(statesOn(button.element())).toEqual([
      'upcoming',
      'upcoming',
      'upcoming',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    // At the panel's narrowest, the count goes under the segments whole, never broken.
    const count = page.getByText('6 steps, a couple of minutes').element().firstChild;
    if (count === null) throw new Error('No count.');
    const words = document.createRange();
    words.selectNode(count);
    expect(words.getClientRects()).toHaveLength(1);
    await userEvent.click(button);
    expect(opened).toEqual(['#/resume']);
  });

  it('left at a step since finished, opens the next one not finished', async () => {
    const { opened } = await shown(false, READY, leftAt('ai', ['resume', 'ai', 'profile']));
    const button = page.getByRole('button', {
      name: 'Finish setting up Answer the usual questions 3 of 6 done',
    });
    await expect.element(button).toBeVisible();
    await userEvent.click(button);
    expect(opened).toEqual(['#/answers']);
  });

  it('rings its × inside the row’s box, on the keyboard, not across its border', async () => {
    await shown(false);
    const row = page.getByRole('button', { name: ROW }).element();
    if (!(row instanceof HTMLElement)) throw new Error('No row.');
    row.focus();
    await userEvent.tab();
    const hide = page.getByRole('button', { name: 'Hide Finish setting up' });
    await expect.element(hide).toHaveFocus();
    const style = getComputedStyle(hide.element());
    expect(style.outlineStyle).toBe('solid');
    const out = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
    const ring = hide.element().getBoundingClientRect();
    const box = row.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(row).borderTopWidth);
    expect(ring.top - out).toBeGreaterThanOrEqual(box.top + border);
    expect(ring.right + out).toBeLessThanOrEqual(box.right - border);
  });

  it('is one line once they’ve used the panel, that opens the step to do next, with its ×', async () => {
    const settings = leftAt('profile', ['resume', 'ai'], false, true);
    const { opened } = await shown(false, READY, settings);
    const way = page.getByRole('button', { name: 'Finish setting up', exact: true });
    await expect.element(way).toBeVisible();
    const count = page.getByText('2 of 6 done').element().getBoundingClientRect();
    const hide = page.getByRole('button', { name: 'Hide Finish setting up' });
    const [name, away] = [way, hide].map((each) => each.element().getBoundingClientRect());
    if (name === undefined || away === undefined) throw new Error('No line.');
    // One line at the panel's narrowest: its name, how far, then the ×.
    expect(count.left).toBeGreaterThan(name.right);
    expect(away.left).toBeGreaterThanOrEqual(count.right);
    expect([away.width, away.height]).toEqual([44, 44]);
    // The × level with the words, its mark ending where the panel's content does.
    const middle = (box: DOMRect) => box.top + box.height / 2;
    expect(Math.abs(middle(away) - middle(count))).toBeLessThanOrEqual(2);
    const mark = hide.element().querySelector('svg')?.getBoundingClientRect();
    const search = page.getByText('The new jobs').element().getBoundingClientRect();
    expect(mark?.right).toBe(search.right);
    // No box, no bar, and the step itself is said where it opens.
    expect(document.querySelectorAll('[data-state]')).toHaveLength(0);
    expect(document.body.textContent).not.toContain('Check your profile');

    await userEvent.click(way);
    expect(opened).toEqual(['#/profile']);

    // Put away and back, as the row is.
    await userEvent.click(hide);
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Hidden here.' }))
      .toHaveFocus();
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(hide).toHaveFocus();
    await expect.element(way).toBeVisible();
    expect(settings.kept).toEqual([
      ['setupHiddenInPanel', true],
      ['setupHiddenInPanel', false],
    ]);
  });

  it('puts away: a line with Undo where it was, read out, and kept hidden; Undo brings it back', async () => {
    const settings = leftAt('profile', ['resume', 'ai']);
    await shown(false, READY, settings);
    await userEvent.click(page.getByRole('button', { name: 'Hide Finish setting up' }));
    const line = page.getByRole('status').filter({ hasText: 'Hidden here.' });
    await expect.element(line).toHaveTextContent('Hidden here. It’s still on the Jobs page. Undo');
    await expect.element(line).toHaveFocus();
    expect(page.getByRole('button', { name: ROW }).elements()).toHaveLength(0);
    expect(settings.kept).toEqual([['setupHiddenInPanel', true]]);

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(page.getByRole('button', { name: ROW })).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Hide Finish setting up' }))
      .toHaveFocus();
    expect(settings.kept).toEqual([
      ['setupHiddenInPanel', true],
      ['setupHiddenInPanel', false],
    ]);
  });

  it('isn’t there once put away', async () => {
    await shown(false, READY, leftAt('profile', ['resume', 'ai'], true));
    await expect.element(page.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
    expect(document.body.textContent).not.toContain('Finish setting up');
  });

  it('shows when whether it was put away can’t be read', async () => {
    await shown(false, READY, leftAt('profile', ['resume', 'ai'], 'unreadable'));
    await expect.element(page.getByRole('button', { name: ROW })).toBeVisible();
  });

  it('is the row when whether the panel has been used can’t be read', async () => {
    await shown(false, READY, leftAt('profile', ['resume', 'ai'], false, 'unreadable'));
    await expect.element(page.getByRole('button', { name: ROW })).toBeVisible();
  });

  it('has the new jobs over it away from a job, and not beside a page it asks about', async () => {
    await shown(false);
    await expect.element(page.getByRole('button', { name: ROW })).toBeVisible();
    const fresh = page.getByText('The new jobs').element();
    const row = page.getByRole('button', { name: ROW }).element();
    expect(fresh.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    root?.unmount();
    document.body.replaceChildren();

    await shown(false, READY, leftAt('profile', ['resume', 'ai']), {
      is: 'ask',
      tabId: 1,
      page: 'https://www.linkedin.com/jobs/view/1',
    });
    await expect.element(page.getByRole('button', { name: ROW })).toBeVisible();
    expect(document.body.textContent).not.toContain('The new jobs');
  });

  it('isn’t there with every step finished', async () => {
    await shown(
      false,
      READY,
      leftAt('practice', ['resume', 'ai', 'profile', 'answers', 'pin', 'practice']),
    );
    await expect.element(page.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
    expect(document.body.textContent).not.toContain('Finish setting up');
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
