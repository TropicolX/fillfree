import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../ui/tokens.css';
import '../ui/base.css';
import { ERRORS } from './errors';
import { Failure } from './Failure';
import { NotSaved } from './NotSaved';

/* What didn't save is said under its button, which may be the last thing in the window. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  scrollTo(0, 0);
});

/** A page with a field at its head, and a button `down` pixels into it, where the failure shows. */
function pageWith(down: number) {
  const field = document.createElement('input');
  const button = document.createElement('button');
  const under = document.createElement('div');
  const gap = document.createElement('div');
  gap.style.height = `${String(down - field.offsetHeight)}px`;
  button.textContent = 'Keep it';
  document.body.append(field, gap, button, under);
  const fail = (what: Parameters<Root['render']>[0]) => {
    const shown = (root = createRoot(under));
    flushSync(() => {
      shown.render(what);
    });
  };
  const isSeen = () => under.getBoundingClientRect().bottom <= innerHeight;
  return { field, button, fail, isSeen };
}

const failure = () => createElement(Failure, { error: ERRORS.settingSaved, step: 'settings' });
const notSaved = () =>
  createElement(NotSaved, { again: () => Promise.resolve(), step: 'onboarding' });

describe('what a press came to', () => {
  it.each([
    ['what didn’t happen', failure],
    ['“Not saved.”', notSaved],
  ])('comes into the window where it’s under its foot: %s', (_, what) => {
    const { button, fail, isSeen } = pageWith(innerHeight - 40);
    button.focus();
    fail(what());
    expect(isSeen()).toBe(true);
    expect(button.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
  });

  it('moves nothing where it’s in the window already', () => {
    const { button, fail } = pageWith(100);
    button.focus();
    fail(failure());
    expect(scrollY).toBe(0);
  });

  it('never takes them from what they’ve gone on to, further up than both fit', () => {
    const { field, fail, isSeen } = pageWith(innerHeight + 200);
    field.focus();
    scrollTo(0, 0);
    fail(failure());
    expect(scrollY).toBe(0);
    expect(isSeen()).toBe(false);
  });

  it('leaves the page where it is with nothing pressed, as where a part fails as it opens', () => {
    const { fail } = pageWith(innerHeight - 40);
    fail(failure());
    expect(scrollY).toBe(0);
  });
});
