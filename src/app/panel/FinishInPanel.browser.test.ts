import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Field } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';
import { finishLayout, shownOf, stampOf } from './finish.fixture';

/*
 * The side panel's finish beside a form (DESIGN 7, "The finish"): once a fill leaves nothing for
 * the person, what it filled in bold over what's theirs, with the stamp beside it, and no
 * "Let fillfree apply". A made-up employer's board and form.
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

const WHY = 'What draws you to working on the water?';

/** The side panel beside a form on a board, with the agent there to offer. */
async function beside(form: Field[]) {
  const made = panel(form);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields: form,
    address: 'https://job-boards.greenhouse.io/harbourferries/jobs/4417702',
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
  return made;
}

const status = () => page.getByRole('status').first();
const apply = () => page.getByRole('button', { name: 'Let fillfree apply' });

describe('the side panel’s finish', () => {
  it('once a fill leaves nothing for them: the brand’s card, its line with the word on the highlighter over what’s theirs, the stamp in its corner, and no “Let fillfree apply”', async () => {
    const made = await beside([field('e1', 'First name'), field('e2', 'Email')]);
    await expect.element(apply()).toBeVisible();
    // The same status element before and after, so the change is heard.
    const before = status().element();
    expect(stampOf(before)).toBeUndefined();

    await made.app.fill();
    await settled();

    await expect
      .element(status())
      .toHaveTextContent('Filled all 2 fields. Check it before you go on.');
    expect(status().element()).toBe(before);
    // Heard whole, as before; for the eye, the brand's display line.
    expect(shownOf(status().element())).toEqual({ line: 'all 2 filled.', marked: 'filled.' });
    const stamp = stampOf(status().element());
    if (stamp === undefined) throw new Error('no stamp');
    // At a card's size, with a card's corners, as "answer once" finished has it.
    expect(getComputedStyle(stamp).width).toBe('64px');
    expect(getComputedStyle(stamp).borderRadius).toBe('15px');
    const { brand, fromCorner, room, nextUnder } = await finishLayout(status().element());
    expect(brand).toBe(true);
    expect(fromCorner).toBeLessThanOrEqual(24);
    expect(room).toBeGreaterThan(8);
    expect(nextUnder).toBeGreaterThanOrEqual(0);
    expect(apply().elements()).toHaveLength(0);
    // What it did, and the way to take it back, stay.
    await expect.element(page.getByRole('button', { name: 'Undo the fill' })).toBeVisible();
  });

  it('while anything is left for them: the line as it was, no stamp, and “Let fillfree apply” still offered', async () => {
    const made = await beside([
      field('e1', 'First name'),
      field('e2', 'Email'),
      field('e3', WHY, { kind: 'longText', limits: { maxLength: 600 } }),
    ]);
    await made.app.fill();
    await settled();

    await expect.element(status()).toHaveTextContent('Filled 2 of 3 fields. 1 left for you.');
    expect(shownOf(status().element())).toBeUndefined();
    expect(stampOf(status().element())).toBeUndefined();
    await expect.element(apply()).toBeVisible();
  });
});
