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
import { field, FORM, panel, settled, TITLE } from './application-world';

/*
 * The panel's footer beside a form (DESIGN 7, "The panel's footer"): the view's way on, pinned to
 * the panel's bottom edge while what goes in runs on under it, so it's there without scrolling;
 * in its place at the end while a card asks. A made-up employer's board and form, in a window
 * shorter than the panel's content.
 */

let root: Root | undefined;

afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  window.scrollTo(0, 0);
  await page.viewport(414, 896);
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

/** The side panel beside a form on a board, with the agent there to offer, in a short window. */
async function beside(form: Field[]) {
  await page.viewport(380, 480);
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

const fillIt = () => page.getByRole('button', { name: 'Fill it' });
const apply = () => page.getByRole('button', { name: 'Fill and answer with my AI' });
/** The fade over its divider, as the page has it now: drawn by an element of its own in it. */
const fadeOf = (footer: Element) => {
  const fade = footer.querySelector(':scope > [aria-hidden="true"]');
  if (fade === null) throw new Error('The footer has no fade.');
  return getComputedStyle(fade);
};
/** The footer: what holds the view's way on, in the panel's body after the view. */
const footerOf = (button: Element) => {
  const footer = button.closest('main > *');
  if (!(footer instanceof HTMLElement)) throw new Error('The button is in no footer.');
  return footer;
};

describe('the panel’s footer', () => {
  it('holds “Fill it” and “Fill and answer with my AI” at the panel’s bottom edge from the top of a long form, and lets the list end clear above them', async () => {
    await beside(FORM());
    await expect.element(fillIt()).toBeVisible();
    const footer = footerOf(fillIt().element());
    expect(apply().element().closest('main > *')).toBe(footer);
    // There without scrolling, on the window's bottom edge, over what goes in.
    expect(window.scrollY).toBe(0);
    expect(document.documentElement.scrollHeight).toBeGreaterThan(window.innerHeight);
    expect(Math.round(footer.getBoundingClientRect().bottom)).toBe(window.innerHeight);
    expect(fillIt().element().getBoundingClientRect().top).toBeGreaterThan(0);
    // Its divider over its buttons, on the panel's own colour, as wide as the panel.
    const look = getComputedStyle(footer);
    expect(parseFloat(look.borderTopWidth)).toBeGreaterThan(0);
    expect(look.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(footer.getBoundingClientRect().width).toBe(window.innerWidth);

    // At the end, the last of what goes in sits above it, not under it.
    window.scrollTo(0, document.documentElement.scrollHeight);
    const rows = page
      .getByRole('region', { name: 'What goes in' })
      .getByRole('listitem')
      .elements();
    const last = rows.at(-1);
    if (last === undefined) throw new Error('Nothing goes in.');
    expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      footer.getBoundingClientRect().top,
    );
  });

  it('fades what runs on under it into it, so a cut between two rows still reads as more, and not once the end is in sight', async () => {
    await beside(FORM());
    const footer = footerOf(fillIt().element());
    const fade = () => fadeOf(footer);
    // From the top, the 40px over its divider go from clear to the panel's own colour.
    await expect.poll(() => fade().opacity).toBe('1');
    // An element of its own, so the footer, the ground of what's in it, draws nothing there.
    expect(getComputedStyle(footer, '::before').content).toBe('none');
    expect(fade().height).toBe('40px');
    expect(fade().backgroundImage).toMatch(/^linear-gradient\(/);
    expect(fade().backgroundImage).toContain(getComputedStyle(footer).backgroundColor);
    // It fades what's under it; a press there still reaches it.
    expect(fade().pointerEvents).toBe('none');
    // What takes focus is scrolled clear of the fade as well as the footer: the page keeps both
    // as its scroll padding.
    expect(document.documentElement.style.scrollPaddingBottom).toBe(
      `${String(footer.offsetHeight + 40)}px`,
    );

    // At the end, in its place under the last row: nothing to fade.
    window.scrollTo(0, document.documentElement.scrollHeight);
    await expect.poll(() => fade().opacity).toBe('0');
    window.scrollTo(0, 0);
    await expect.poll(() => fade().opacity).toBe('1');
  });

  it('scrolls what takes focus clear of it, never under it', async () => {
    await beside(FORM());
    const footer = footerOf(fillIt().element());
    // Something to focus in the view, just above the footer in the page's order.
    const other = document.createElement('button');
    other.textContent = 'Something else';
    footer.before(other);
    // Scrolled so it sits under the footer.
    window.scrollTo(0, 0);
    const under = other.getBoundingClientRect().top - (window.innerHeight - 20);
    window.scrollTo(0, under);
    expect(other.getBoundingClientRect().top).toBeGreaterThan(footer.getBoundingClientRect().top);

    other.focus();
    expect(other.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      footer.getBoundingClientRect().top,
    );
  });

  it('doesn’t move the page when one of its own buttons takes focus', async () => {
    await beside(FORM());
    expect(window.scrollY).toBe(0);
    fillIt().element().focus();
    expect(window.scrollY).toBe(0);
    apply().element().focus();
    expect(window.scrollY).toBe(0);
    // Further down too.
    window.scrollTo(0, 120);
    fillIt().element().focus();
    expect(window.scrollY).toBe(120);
  });

  it('while a card asks, sits in its place at the end, as the card has its own way on', async () => {
    const made = await beside([
      field('e1', 'First name'),
      field('e2', 'Email'),
      field('e3', 'What draws you to working on the water?', {
        kind: 'longText',
        limits: { maxLength: 600 },
      }),
    ]);
    await made.app.fill();
    await settled();
    await expect.element(page.getByText('One for you')).toBeVisible();
    const footer = footerOf(apply().element());
    expect(getComputedStyle(footer).position).toBe('static');
    expect(document.documentElement.style.scrollPaddingBottom).toBe('');
  });
});
