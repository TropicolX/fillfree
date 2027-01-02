import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { LogEntry } from '../../ui/components/ActivityLog';
import { SidePanel } from '../SidePanel';
import type { AgentPanel, AgentShown } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';

/*
 * The form's rows through the agent's run (DESIGN 7, "The run shows the form's rows from the
 * press"): there from the press, each filling as its fields go in, and still there however the run
 * goes on. A made-up form, whose first two fields code fills.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const FRAME = 'board';
const at = (state: AgentShown['state'], filled?: AgentShown['filled']): AgentShown => ({
  title: TITLE,
  tabId: 7,
  state,
  ...(filled === undefined ? {} : { filled }),
});
const working = (ids: string[], acting?: string, frame = FRAME) =>
  at({ is: 'working', lines: [], ...(acting === undefined ? {} : { acting }) }, { frame, ids });

/** The side panel beside the form, with an agent whose run is put at each point by `go`. */
async function beside() {
  const made = panel([
    field('e1', 'First name'),
    field('e2', 'Email', { kind: 'email' }),
    field('e3', 'Cover letter', { kind: 'file' }),
    field('e4', 'How do you say your name?'),
    field('e5', 'What draws you to working on the water?', { kind: 'longText' }),
  ]);
  let shown: AgentShown = { state: { is: 'ready' }, title: '' };
  const listeners = new Set<() => void>();
  const agent: AgentPanel = {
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
    back: () => undefined,
    asked: () => undefined,
    show: () => Promise.resolve(true),
    put: () => undefined,
    tookOut: () => undefined,
  };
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
  const go = (next: AgentShown) => {
    shown = next;
    flushSync(() => {
      for (const listener of listeners) listener();
    });
  };
  return go;
}

const rows = () => page.getByRole('list', { name: 'The form’s sections' });
/** What each row says, read out: its section, where it stands and how much is left. */
const said = () => [...rows().element().children].map((row) => row.textContent);

describe('the form’s rows through the agent’s run', () => {
  it('stay from the press, what code can’t fill the run’s now, and fill as its fields go in', async () => {
    const go = await beside();
    expect(said()).toEqual([
      'Contact details, to do',
      'Documents, to do, 1 for you',
      'Questions, to do, 2 for you',
    ]);

    go(at({ is: 'starting' }));
    expect(said()).toEqual(['Contact details, now', 'Documents, to do', 'Questions, to do']);

    go(working(['e1']));
    expect(said()[0]).toBe('Contact details, now');
    // Code's fields are in: while its AI thinks, no row is the one it's on.
    go(working(['e1', 'e2']));
    expect(said()).toEqual(['Contact details, done', 'Documents, to do', 'Questions, to do']);
  });

  it('are seen from the top as a run starts, wherever its button was pressed from', async () => {
    const go = await beside();
    const more = document.createElement('div');
    more.style.height = '200vh';
    document.body.append(more);
    window.scrollTo(0, 300);
    expect(window.scrollY).toBe(300);

    go(at({ is: 'starting' }));
    await expect.element(page.getByRole('button', { name: 'Stop' })).toHaveFocus();
    expect(window.scrollY).toBe(0);
  });

  it('scroll under “Stop”, which stays in view, as a long log is followed past the panel’s foot', async () => {
    const go = await beside();
    const lines = (count: number): LogEntry[] =>
      Array.from({ length: count }, (_, at) => ({
        id: String(at),
        icon: 'done',
        text: `Filled field ${String(at)}`,
        time: '14:02',
      }));
    onTestFinished(() => {
      window.scrollTo(0, 0);
    });
    const long = Math.ceil(innerHeight / 20);
    for (let count = 1; count <= long; count += 1) go(at({ is: 'working', lines: lines(count) }));

    expect(window.scrollY).toBeGreaterThan(100);
    const newest = page.getByText(`Filled field ${String(long - 1)}`).element();
    expect(newest.getBoundingClientRect().bottom).toBeLessThanOrEqual(innerHeight);
    const stop = page.getByRole('button', { name: 'Stop' }).element();
    const { left, top, width, height } = stop.getBoundingClientRect();
    expect(top).toBeGreaterThanOrEqual(0);
    // Over the rows that pass under it.
    const there = document.elementFromPoint(left + width / 2, top + height / 2);
    expect(stop.contains(there)).toBe(true);

    // Over: seen from its top, the page's name with focus.
    go(
      at({
        is: 'ended',
        lines: lines(long),
        ending: {
          why: 'paused',
          pause: { why: 'ready-to-submit', action: { action: 'click', id: 'e99' } },
        },
      }),
    );
    await expect.element(page.getByRole('heading', { level: 1 })).toHaveFocus();
    expect(window.scrollY).toBe(0);
  });

  it('mark the section of the field it’s on', async () => {
    const go = await beside();
    go(working(['e1', 'e2'], 'e5'));
    expect(said()).toEqual(['Contact details, done', 'Documents, to do', 'Questions, now']);
    // A button is no field of the form's: none is marked.
    go(working(['e1', 'e2', 'e5'], 'e99'));
    expect(said()).toEqual(['Contact details, done', 'Documents, to do', 'Questions, to do']);
  });

  it('stay as it stops, filled as it left them before the page is read again, a card asking too', async () => {
    const go = await beside();
    const filled = { frame: FRAME, ids: ['e1', 'e2'] };
    go(
      at(
        { is: 'ended', lines: [], ending: { why: 'paused', pause: { why: 'bot-check' } } },
        filled,
      ),
    );

    await expect.element(page.getByText('Done the check on the page?')).toBeVisible();
    expect(said()).toEqual([
      'Contact details, done',
      'Documents, now, 1 left, optional',
      'Questions, to do, 2 left, optional',
    ]);
  });

  it('aren’t shown with no AI to go on with, nor for a form in another frame', async () => {
    const go = await beside();
    await expect.element(rows()).toBeVisible();
    go(at({ is: 'no-ai', why: 'none-connected' }));
    await expect.element(rows()).not.toBeInTheDocument();

    go(working(['e1']));
    await expect.element(rows()).toBeVisible();
    go(working(['e1'], undefined, 'cookies'));
    await expect.element(rows()).not.toBeInTheDocument();
  });
});
