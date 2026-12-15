import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { Button } from './Button';
import { Menu, MenuTrigger } from './Menu';

/*
 * A pending button is said aloud by React Aria pointing its live region at the button. One that
 * goes once its work is done, as "Save this job" does, leaves nothing there pointing at it.
 */

let root: Root | undefined;
let host: HTMLElement | undefined;

// Only the host goes: the live region stays in the page, as it does in fillfree's.
afterEach(() => {
  root?.unmount();
  root = undefined;
  host?.remove();
  host = undefined;
});

/** For each message in the live region that names something by ids, whether any is there. */
const pointing = () =>
  Array.from(document.querySelectorAll('[data-live-announcer] [aria-labelledby]'), (said) =>
    (said.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .some((id) => document.getElementById(id) !== null)
      ? 'at the button'
      : 'at nothing',
  );

/** Shows "Save this job", pending or not, or in its place what saving it shows. */
function saving(props: { 'aria-label'?: string } = {}) {
  host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  return (state: 'ready' | 'pending' | 'saved') => {
    flushSync(() => {
      shown.render(
        state === 'saved'
          ? createElement('p', null, 'Saved to your applications.')
          : createElement(Button, {
              ...props,
              variant: 'primary',
              isPending: state === 'pending',
              children: 'Save this job',
            }),
      );
    });
    if (state === 'ready') document.querySelector('button')?.focus();
  };
}

const wait = (ms: number) =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

it('takes what the live region says of a pending button away with the button', async () => {
  // Saved before the live region's first message is put there, 100 ms after it's said: it's
  // taken away as it comes, so at no time is it there to read.
  const quick = saving();
  quick('ready');
  quick('pending');
  quick('saved');
  const seen: string[] = [];
  const region = document.querySelector('[data-live-announcer]');
  expect(region).not.toBeNull();
  const reader = new MutationObserver(() => seen.push(...pointing()));
  if (region !== null) reader.observe(region, { childList: true, subtree: true });
  await wait(400);
  reader.disconnect();
  expect(seen).toEqual([]);
  expect(pointing()).toEqual([]);
  root?.unmount();
  host?.remove();

  // Saved once it's been said: it goes as the button does.
  const slow = saving();
  slow('ready');
  slow('pending');
  await expect.poll(pointing).toEqual(['at the button']);
  slow('saved');
  expect(pointing()).toEqual([]);
  root?.unmount();
  host?.remove();

  // Named by an aria-label, it's said by its id and its progress bar's: that goes too.
  const labelled = saving({ 'aria-label': 'Save this job' });
  labelled('ready');
  labelled('pending');
  await expect.poll(pointing).toEqual(['at the button']);
  expect(
    document
      .querySelector('[data-live-announcer] [aria-labelledby]')
      ?.getAttribute('aria-labelledby'),
  ).toContain(' ');
  labelled('saved');
  expect(pointing()).toEqual([]);
});

// After the live region's test, which presses nothing: the browser's own :focus-visible, once a
// script moves focus, follows what was pressed in the page before, and a page with nothing pressed
// yet is where the ring after a pointer's pick shows.
it('rings a menu’s button when focus comes back to it from the keyboard, not after a pointer’s pick', async () => {
  host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(
        MenuTrigger,
        null,
        createElement(Button, { variant: 'secondary', children: 'Move' }),
        createElement(Menu, {
          label: 'Move to',
          items: [
            { id: 'applied', label: 'To applied' },
            { id: 'interview', label: 'To interview' },
          ],
          onAction: () => undefined,
        }),
      ),
    );
  });
  const move = page.getByRole('button', { name: 'Move' });
  const ring = () => {
    const { outlineStyle, outlineColor } = getComputedStyle(move.element());
    return outlineStyle === 'none' || outlineColor === 'rgba(0, 0, 0, 0)' ? 'none' : outlineColor;
  };
  const focus = getComputedStyle(document.documentElement).getPropertyValue('--focus').trim();
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(focus.slice(at, at + 2), 16));

  // The menu's items take focus as the pointer passes over them, and give it back on the pick.
  await userEvent.click(move);
  await userEvent.click(page.getByRole('menuitem', { name: 'To interview' }));
  await expect.element(move).toHaveFocus();
  expect(ring()).toBe('none');

  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByRole('menu')).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.element(move).toHaveFocus();
  expect(ring()).toBe(`rgb(${String(r)}, ${String(g)}, ${String(b)})`);
});
