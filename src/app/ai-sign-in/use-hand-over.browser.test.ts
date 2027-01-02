import { createElement, createRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { useHandOver } from './use-hand-over';

/* Where the keyboard goes as what was pressed gives way to the next thing. */

let root: Root | undefined;
afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

type Now = Parameters<typeof useHandOver>[0];

const part = createRef<HTMLDivElement>();
const first = createRef<HTMLButtonElement>();

/** A place with a field of its own, what's pressed first, and then whatever there is at each turn. */
function Place({ now }: { now: Now }) {
  useHandOver(now, part, first);
  const going =
    now?.is === 'going' && (now.press ? ['Open it', 'Stop'] : ['Show me the tab', 'Stop']);
  const names = going || (now ? ['Try again', 'Another way'] : []);
  return createElement(
    'main',
    null,
    createElement('input', { 'aria-label': 'Search' }),
    now === undefined && createElement('button', { ref: first }, 'Connect it'),
    createElement(
      'div',
      { ref: part },
      // Each turn's are new ones, as what was pressed goes with it.
      names.map((name) =>
        createElement('button', { key: `${name} ${String(now?.is === 'going' && now.at)}` }, name),
      ),
    ),
  );
}

function show() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  const here = root;
  const to = (now: Now) => {
    flushSync(() => {
      here.render(createElement(Place, { now }));
    });
  };
  to(undefined);
  return to;
}

const on = () => document.activeElement?.textContent;
const press = (name: string) => {
  const all = [...document.querySelectorAll('button')];
  all.find(({ textContent }) => textContent === name)?.focus();
};

describe('the keyboard, as a way in moves on', () => {
  it('isn’t taken as the place opens', () => {
    show();
    expect(document.activeElement).toBe(document.body);
  });

  it('is on “Stop” at each step, on the first way on where it ended, and back where it began', () => {
    const to = show();
    press('Connect it');
    to({ is: 'going', at: 0 });
    expect(on()).toBe('Stop');
    to({ is: 'going', at: 1 });
    expect(on()).toBe('Stop');
    to({ is: 'ended' });
    expect(on()).toBe('Try again');
    to(undefined);
    expect(on()).toBe('Connect it');
  });

  it('goes from “Stop” to what’s theirs to do once there’s something, unless they’ve moved it', () => {
    const to = show();
    press('Connect it');
    to({ is: 'going', at: 0 });
    expect(on()).toBe('Stop');
    const theirs = { is: 'going', at: 0, press: {} } as const;
    to(theirs);
    expect(on()).toBe('Open it');
    // Shown again, as each look at it does: wherever they've taken it, it stays.
    press('Stop');
    to({ ...theirs });
    expect(on()).toBe('Stop');
    to({ ...theirs, at: 1 });
    expect(on()).toBe('Open it');
  });

  it('stays where they’ve gone meanwhile', () => {
    const to = show();
    press('Connect it');
    to({ is: 'going', at: 0 });
    const field = document.querySelector('input');
    field?.focus();
    to({ is: 'ended' });
    expect(document.activeElement).toBe(field);
  });

  it('isn’t taken by more of the same step, where they’ve put it down', () => {
    const to = show();
    press('Connect it');
    to({ is: 'going', at: 0 });
    press('Stop');
    (document.activeElement as HTMLElement).blur();
    to({ is: 'going', at: 0 });
    expect(document.activeElement).toBe(document.body);
  });
});
