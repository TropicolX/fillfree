import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { FinishSetupInPanel } from '../onboarding/FinishSetup';
import { SidePanel } from '../SidePanel';
import type { AgentPanel, AgentShown } from './agent-panel';
import type { Beside } from './beside';
import { field, panel, settled, TITLE } from './application-world';

/*
 * What's left of setting up, in the side panel while no form is open (DESIGN 7, "The panel away
 * from a job has something to do"): away from a job, its six steps, each opening onboarding there;
 * beside a page with something of its own to do, or once they've used the panel, one line.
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
 * the panel or not; never begun, by default, as it is after installing. What's kept is in `kept`,
 * and nothing more is while `full.now`.
 */
function leftAt(
  step: string | null = null,
  done: readonly string[] = [],
  hidden: boolean | 'unreadable' = false,
  used: boolean | 'unreadable' = false,
) {
  const kept: [string, unknown][] = [];
  const full = { now: false };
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
      if (full.now) return Promise.reject(new Error('The disk is full.'));
      kept.push([key, value]);
      return Promise.resolve();
    },
  } as unknown as Parameters<typeof FinishSetupInPanel>[0]['settings'];
  return Object.assign(settings, { kept, full });
}

/** The panel, 320px wide (its narrowest), beside a form or nothing, setup left at "Your details"
 * with the resume and the AI done, or as `settings` has it. */
async function shown(
  form: boolean,
  agent = READY,
  settings: Parameters<typeof FinishSetupInPanel>[0]['settings'] = leftAt('profile', [
    'resume',
    'ai',
  ]),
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
        notice: (alone: boolean) =>
          createElement(FinishSetupInPanel, {
            settings,
            open: (address: string) => opened.push(address),
            alone,
          }),
      }),
    );
  });
  await settled();
  await settled();
  return { opened };
}

const block = () => page.getByRole('region', { name: 'Finish setting up' });

/** Each step as it's listed: its words, the mark by it, and whether it can be pressed. */
const steps = () =>
  block()
    .getByRole('listitem')
    .elements()
    .map((row) => [
      row.textContent,
      row.querySelector('[data-mark]')?.getAttribute('data-mark'),
      row.querySelector('button') !== null,
    ]);

describe('what’s left of setting up, in the side panel', () => {
  it('is its six steps under the opening card, those done ticked, each of the rest opening there', async () => {
    const { opened } = await shown(false);
    await expect.element(block()).toBeVisible();
    await expect.element(block().getByText('2 of 6 done', { exact: true })).toBeVisible();
    expect(steps()).toEqual([
      ['Add your resume, done', 'done', false],
      ['Pick your AI, done', 'done', false],
      ['Check your details, next So what goes in is right.', 'current', true],
      ['Answer the usual questions, to do', 'upcoming', true],
      ['Pin fillfree, to do', 'upcoming', true],
      ['Watch a practice form fill, to do', 'upcoming', true],
    ]);
    // The one to do next stands out by its weight too.
    const weight = (words: string) =>
      getComputedStyle(page.getByText(words, { exact: true }).element()).fontWeight;
    expect(['Check your details', 'Pin fillfree'].map(weight)).toEqual(['700', '400']);

    await userEvent.click(page.getByRole('button', { name: /^Check your details/ }));
    await userEvent.click(page.getByRole('button', { name: /^Pin fillfree/ }));
    expect(opened).toEqual(['#/profile', '#/pin']);
  });

  it('comes straight after what’s over it, across the panel, each step a target of its own', async () => {
    await shown(false);
    await expect.element(block()).toBeVisible();
    const box = block().element().getBoundingClientRect();
    const over = page.getByText('The new jobs').element().getBoundingClientRect();
    expect(box.top - over.bottom).toBeLessThanOrEqual(48);
    const body = block().element().closest('main');
    if (body === null) throw new Error('No body.');
    const gutter = Number.parseFloat(getComputedStyle(body).paddingLeft);
    expect(box.width).toBe(body.clientWidth - 2 * gutter);
    for (const button of block().getByRole('list').getByRole('button').elements()) {
      expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    // Its × a target of its own, over the rows' chevrons, the words kept clear of it.
    const hide = page.getByRole('button', { name: 'Hide Finish setting up' }).element();
    const target = hide.getBoundingClientRect();
    expect([target.width, target.height]).toEqual([44, 44]);
    const words = block().getByText('2 of 6 done').element();
    const range = document.createRange();
    range.selectNodeContents(words);
    expect(range.getBoundingClientRect().right).toBeLessThanOrEqual(target.left);
    expect(target.right).toBe(box.right);
    const middle = (mark: Element | null | undefined) => {
      const { left, width } = mark?.getBoundingClientRect() ?? new DOMRect();
      return left + width / 2;
    };
    const chevron = page.getByRole('button', { name: /^Pin fillfree/ }).element();
    expect(
      Math.abs(middle(hide.querySelector('svg')) - middle(chevron.querySelector(':scope > svg'))),
    ).toBeLessThanOrEqual(1);
  });

  it('with setup not begun, says how much there is, and starts at the resume', async () => {
    const { opened } = await shown(false, READY, leftAt());
    // On one line at the panel's narrowest.
    const line = page.getByText('6 steps, a couple of minutes');
    await expect.element(line).toBeVisible();
    const count = line.element();
    const words = document.createRange();
    words.selectNodeContents(count);
    expect(words.getClientRects()).toHaveLength(1);
    expect(steps().map(([, mark]) => mark)).toEqual([
      'current',
      'upcoming',
      'upcoming',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    await userEvent.click(page.getByRole('button', { name: /^Add your resume/ }));
    expect(opened).toEqual(['#/resume']);
  });

  it('left at a step since finished, has the next one not finished as the one to do', async () => {
    await shown(false, READY, leftAt('ai', ['resume', 'ai', 'profile']));
    await expect
      .element(page.getByRole('button', { name: /^Answer the usual questions ?, next/ }))
      .toBeVisible();
  });

  it('ticks a step as it’s finished in another tab, its check popping in, and moves on', async () => {
    await withMotion();
    const db = new AppDb(crypto.randomUUID());
    onTestFinished(async () => {
      db.close();
      await Dexie.delete(db.name);
    });
    const settings = new SettingsRepository(db);
    await settings.set('onboardingStep', 'ai');
    await settings.set('onboardingDone', ['resume']);
    await shown(false, READY, settings);
    await expect.element(page.getByText('1 of 6 done', { exact: true })).toBeVisible();
    const pops = () =>
      [...block().element().querySelectorAll('[data-mark="done"]')].map(
        (mark) => getComputedStyle(mark).animationName !== 'none',
      );
    // One done before it was shown is simply there.
    expect(pops()).toEqual([false]);

    await settings.set('onboardingDone', ['resume', 'ai']);
    await expect.element(page.getByText('2 of 6 done', { exact: true })).toBeVisible();
    expect(pops()).toEqual([false, true]);
    await expect
      .element(page.getByRole('button', { name: /^Check your details ?, next/ }))
      .toBeVisible();

    await settings.set('onboardingCompletedAt', 1);
    await expect.element(block()).not.toBeInTheDocument();
  });

  it('rings a step inside the group’s edge, on the keyboard, where the group would cut it', async () => {
    await shown(false);
    await expect.element(block()).toBeVisible();
    page.getByRole('button', { name: 'Hide Finish setting up' }).element().focus();
    await userEvent.tab();
    const first = page.getByRole('button', { name: /^Check your details/ });
    await expect.element(first).toHaveFocus();
    const style = getComputedStyle(first.element());
    expect(style.outlineStyle).toBe('solid');
    expect(parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)).toBeLessThanOrEqual(0);
  });

  it('is one line at the foot beside a page with something of its own to do, on a first run too', async () => {
    const { opened } = await shown(false, READY, leftAt('profile', ['resume', 'ai']), {
      is: 'ask',
      tabId: 1,
      page: 'https://www.linkedin.com/jobs/view/1',
    });
    const way = page.getByRole('button', { name: 'Finish setting up', exact: true });
    await expect.element(way).toBeVisible();
    await expect.element(page.getByText('2 of 6 done')).toBeVisible();
    expect(block().elements()).toHaveLength(0);
    // The last thing in the body, and the new jobs are for away from a job.
    const body = way.element().closest('main');
    expect(body?.lastElementChild?.contains(way.element())).toBe(true);
    expect(document.body.textContent).not.toContain('The new jobs');
    await userEvent.click(way);
    expect(opened).toEqual(['#/profile']);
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
    // No steps, and the one to do next is said where it opens.
    expect(document.querySelectorAll('[data-mark]')).toHaveLength(0);
    expect(document.body.textContent).not.toContain('Check your details');

    await userEvent.click(way);
    expect(opened).toEqual(['#/profile']);

    // Put away and back, as the steps are.
    await userEvent.click(hide);
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Setup hidden here.' }))
      .toHaveFocus();
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(hide).toHaveFocus();
    await expect.element(way).toBeVisible();
    expect(settings.kept).toEqual([
      ['setupHiddenInPanel', true],
      ['setupHiddenInPanel', false],
    ]);
  });

  it.each([
    ['as its steps', false],
    ['as its one line', true],
  ])('stays, %s, and says so where putting it away isn’t kept', async (_as, used) => {
    const settings = leftAt('profile', ['resume', 'ai'], false, used);
    await shown(false, READY, settings);
    const hide = page.getByRole('button', { name: 'Hide Finish setting up' });
    settings.full.now = true;

    await userEvent.click(hide);

    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expect.element(hide).toHaveFocus();
    expect(page.getByText('Setup hidden here.', { exact: false }).elements()).toEqual([]);

    // Pressed again once it can be, it goes, and what was said with it.
    settings.full.now = false;
    await userEvent.click(hide);
    await expect.element(page.getByText('Setup hidden here.', { exact: false })).toBeVisible();
    expect(page.getByRole('alert').elements()).toEqual([]);
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(hide).toBeVisible();
    expect(page.getByRole('alert').elements()).toEqual([]);
  });

  it('puts away: a line with Undo where it was, read out, and kept hidden; Undo brings it back', async () => {
    const settings = leftAt('profile', ['resume', 'ai']);
    await shown(false, READY, settings);
    await userEvent.click(page.getByRole('button', { name: 'Hide Finish setting up' }));
    const line = page.getByRole('status').filter({ hasText: 'Setup hidden here.' });
    await expect
      .element(line)
      .toHaveTextContent('Setup hidden here. It’s still on the Jobs page. Undo');
    await expect.element(line).toHaveFocus();
    expect(block().elements()).toHaveLength(0);
    expect(settings.kept).toEqual([['setupHiddenInPanel', true]]);

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(block()).toBeVisible();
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
    await expect.element(block()).toBeVisible();
  });

  it('is its steps when whether the panel has been used can’t be read', async () => {
    await shown(false, READY, leftAt('profile', ['resume', 'ai'], false, 'unreadable'));
    await expect.element(block()).toBeVisible();
  });

  it('has the new jobs over it', async () => {
    await shown(false);
    await expect.element(block()).toBeVisible();
    const fresh = page.getByText('The new jobs').element();
    expect(
      fresh.compareDocumentPosition(block().element()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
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
