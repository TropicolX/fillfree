import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import type { AgentPanel, AgentShown, PutIn } from './agent-panel';
import type { Application } from './application';
import { panel, settled, TITLE } from './application-world';

/*
 * "Undo the fill" once the agent's run is over, in the side panel (DESIGN 7, "The agent's run has
 * a fill's ways back"): beside a made-up form the run put the profile's three answers into.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const PUT: PutIn = {
  tabId: 7,
  frame: 'board',
  address: 'https://jobs.example/harbourline/deck-officer',
  put: [
    ['e1', 'Linnea'],
    ['e2', 'Haverkamp'],
    ['e3', 'linnea.h@example.com'],
  ],
};

/** The agent, its run over at the submit in the form's tab, with what it did kept. */
function agentOver(done: string[]): AgentPanel {
  const listeners = new Set<() => void>();
  let shown: AgentShown = {
    title: TITLE,
    tabId: 7,
    state: {
      is: 'ended',
      ending: {
        why: 'paused',
        pause: { why: 'ready-to-submit', action: { action: 'click', id: 'e9' } },
      },
      lines: [{ id: 'a', icon: 'done', text: 'Filled your name', time: '14:02' }],
    },
  };
  let put: PutIn | undefined = PUT;
  return {
    shown: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    apply: () => undefined,
    again: () => undefined,
    carryOn: () => undefined,
    stop: () => undefined,
    notAllowed: () => undefined,
    back: () => {
      done.push('back');
      shown = { state: { is: 'ready' }, title: '' };
      for (const listener of listeners) listener();
    },
    asked: () => undefined,
    show: () => Promise.resolve(false),
    put: () => put,
    tookOut: () => {
      done.push('took out');
      put = undefined;
    },
  };
}

type Made = ReturnType<typeof panel>;

/** The side panel beside the form the run filled, its run over; `swap` changes the application. */
async function besideRun(swap: (made: Made) => Application = (made) => made.app) {
  const made = panel();
  for (const [at, value] of ['Linnea', 'Haverkamp', 'linnea.h@example.com'].entries()) {
    const each = made.fields[at];
    if (each) each.value = value;
  }
  const done: string[] = [];
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, {
        application: swap(made),
        agent: agentOver(done),
        onAddResume: () => undefined,
      }),
    );
  });
  await settled();
  return { made, done };
}

describe('“Undo the fill” once the agent’s run is over', () => {
  it('takes out what the run put in, and goes back to the form, which says so', async () => {
    const { made, done } = await besideRun();
    await expect
      .element(page.getByRole('list', { name: 'The form’s sections' }))
      .toHaveTextContent('Contact details, doneQuestions, to do, 2 left, optional');

    await page.getByRole('button', { name: 'Undo the fill' }).click();

    await expect.element(page.getByText('Emptied 3 fields.', { exact: false })).toBeVisible();
    expect(made.world.emptied.map(([id]) => id)).toEqual(['e3', 'e2', 'e1']);
    expect(made.fields.map(({ value }) => value)).toEqual(['', '', '', '', '']);
    expect(done).toEqual(['took out', 'back']);
    await expect.element(page.getByRole('button', { name: 'Fill it' })).toBeVisible();
  });

  it('gives way to the form at the press, whose sections are seen running back', async () => {
    const { made, done } = await besideRun();
    made.world.pace = 100;
    const rows = page.getByRole('list', { name: 'The form’s sections' });

    await page.getByRole('button', { name: 'Undo the fill' }).click();

    // Before anything is out: the form's view, at its top, with the section in hand current.
    await expect.element(page.getByText('Emptying what fillfree filled.')).toBeVisible();
    expect(done).toEqual(['took out', 'back']);
    expect(made.world.emptied).toEqual([]);
    await expect.element(page.getByRole('heading', { level: 1 })).toHaveFocus();
    await expect.element(rows).toHaveTextContent('Contact details, nowQuestions, to do');
    await expect.element(page.getByRole('button', { name: 'Fill it' })).not.toBeInTheDocument();

    for (let left = 3; left > 0; left -= 1) {
      made.world.waiting.shift()?.();
      await settled();
    }

    await expect.element(page.getByText('Emptied 3 fields.', { exact: false })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Fill it' })).toBeVisible();
    await expect
      .element(rows)
      .toHaveTextContent('Contact details, to doQuestions, to do, 2 for you');
  });

  it('keeps what the run put in, and its view, where the undo couldn’t be done', async () => {
    // As where the page went from under it while the undo waited its turn.
    const { made, done } = await besideRun((each) => ({
      ...each.app,
      undoRun: () => Promise.resolve(false),
    }));

    await page.getByRole('button', { name: 'Undo the fill' }).click();
    await settled();

    expect(done).toEqual([]);
    expect(made.world.emptied).toEqual([]);
    await expect.element(page.getByRole('button', { name: 'Undo the fill' })).toBeVisible();
  });
});
