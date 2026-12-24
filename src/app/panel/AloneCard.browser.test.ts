import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { AloneCard } from './AloneCard';
import { field, panel, settled, TITLE } from './application-world';
import type { Use } from './linkedin-use';
import type { Kept } from './new-jobs';
import { DashboardAddress } from '../../errors/Failure';

/*
 * The panel's opening card beside no job (DESIGN 7, "The panel's opening card, once used"): the way
 * to a job, and what the panel does until a form has been filled or a job saved from it.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The agent at rest, one snapshot, as `useSyncExternalStore` needs. */
const READY = { state: { is: 'ready' }, title: TITLE } as const;

const SENTENCE = 'On a job page, fillfree reads the form when you ask, and fills it in with you.';

/** A use kept as `used`, or one whose read never ends. */
const kept = (used: boolean | 'reading'): Use => ({
  used: () => (used === 'reading' ? new Promise(() => undefined) : Promise.resolve(used)),
  use: () => Promise.resolve(),
});

const DASHBOARD = 'chrome-extension://made-up/dashboard.html';

function show(formUse?: Use, jobs?: Kept | 'unread' | 'reading') {
  const host = document.createElement('div');
  host.style.width = '448px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        DashboardAddress,
        { value: DASHBOARD },
        createElement(AloneCard, {
          formUse,
          focus: false,
          ...(jobs === undefined
            ? {}
            : {
                kept: {
                  subscribe: () => () => undefined,
                  value: () => (jobs === 'reading' ? undefined : jobs),
                },
              }),
        }),
      ),
    );
  });
  return host;
}

describe('the panel’s opening card', () => {
  it('explains what the panel does, and the menu’s way to save a job, until a form is used', async () => {
    show(kept(false));
    await expect.element(page.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
    await expect.element(page.getByText(SENTENCE)).toBeVisible();
    await expect
      .element(page.getByText('To save a job from any site,', { exact: false }))
      .toBeVisible();
  });

  it('is its line alone once a form has been filled or a job saved from the panel', async () => {
    const host = show(kept(true));
    await expect.element(page.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
    expect(page.getByText(SENTENCE).elements()).toHaveLength(0);
    expect(host.querySelectorAll('p')).toHaveLength(0);
  });

  it('waits while the use is read, rather than show the sentence and take it away', async () => {
    const host = show(kept('reading'));
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(host.childElementCount).toBe(0);
  });

  it('has the way to a job as its button: the Jobs page, or the boards where none is kept yet', async () => {
    const job = { id: 'j1', title: 'Deck Officer', company: 'Island Lines', place: '' };
    for (const [jobs, words, address] of [
      [{ since: [job], any: true }, 'Find a job', '#/jobs'],
      [{ since: [], any: true }, 'Find a job', '#/jobs'],
      // Why they can't be read is the Jobs page's to say.
      ['unread', 'Find a job', '#/jobs'],
      [{ since: [], any: false }, 'Pick your job boards', '#/settings/jobs?focus=feed'],
    ] as const) {
      for (const used of [false, true]) {
        const host = show(kept(used), jobs);
        const card = page.getByRole('region', { name: 'open a job to start.' });
        await expect.element(card.getByRole('link')).toBeVisible();
        const way = card.getByRole('link').element();
        expect([way.textContent, way.getAttribute('href'), way.getAttribute('target')]).toEqual([
          words,
          `${DASHBOARD}${address}`,
          '_blank',
        ]);
        root?.unmount();
        host.remove();
      }
    }
  });

  it('waits while the jobs are read, so its button never changes its words', async () => {
    const host = show(kept(false), 'reading');
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(host.childElementCount).toBe(0);
  });

  it('explains itself where there’s nowhere to keep a use', async () => {
    show();
    await expect.element(page.getByText(SENTENCE)).toBeVisible();
  });

  it('keeps that a form was used as Fill it or Fill and answer with my AI is pressed beside one', async () => {
    const uses: string[] = [];
    const formUse: Use = {
      used: () => Promise.resolve(false),
      use: () => {
        uses.push('used');
        return Promise.resolve();
      },
    };
    const form = [field('e1', 'First name'), field('e2', 'Email')];
    const made = panel(form);
    made.world.beside = {
      is: 'application',
      tabId: 7,
      frame: 'board',
      title: TITLE,
      fields: form,
      address: 'https://job-boards.greenhouse.io/harbourferries/jobs/4417702',
    };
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
    const host = document.createElement('div');
    host.style.width = '448px';
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(SidePanel, {
          application: made.app,
          agent,
          formUse,
          onAddResume: () => undefined,
        }),
      );
    });
    await settled();
    const apply = page.getByRole('button', { name: 'Fill and answer with my AI' });
    await expect.element(apply).toBeVisible();
    await apply.click();
    expect(uses).toEqual(['used']);
    await page.getByRole('button', { name: 'Fill it' }).click();
    expect(uses).toEqual(['used', 'used']);
  });
});
