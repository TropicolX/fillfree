import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { panel, settled, TITLE } from './application-world';

/*
 * "Your details" in the side panel (DESIGN 7, "What goes in, folded once they've filled a form"),
 * beside a made-up form, once they've had fillfree fill one: opened, it stays open on this form,
 * and folds again at the next.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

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

/** The side panel beside the world's form, once they've had one filled. */
async function beside() {
  const made = panel();
  made.world.filledBefore = true;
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
  return made;
}

const showThem = () => page.getByRole('button', { name: 'Show them' });
const email = () => page.getByText('linnea.h@example.com');

describe('“Your details” in the side panel', () => {
  it('stays open as the panel looks again, and folds again at another application', async () => {
    const made = await beside();
    await expect.element(page.getByText('Your details')).toBeVisible();
    await showThem().click();
    await expect.element(email()).toBeVisible();

    made.world.changed();
    await settled();
    await expect.element(email()).toBeVisible();
    await expect.element(showThem()).not.toBeInTheDocument();

    if (made.world.beside.is === 'application') {
      made.world.beside = { ...made.world.beside, title: 'Deck Officer at Harbour Ferries' };
    }
    made.world.changed();
    await settled();
    await expect.element(showThem()).toBeVisible();
    await expect.element(email()).not.toBeInTheDocument();
  });
});
