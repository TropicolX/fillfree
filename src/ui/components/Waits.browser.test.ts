import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { ERRORS } from '../../errors/errors';
import { Trouble } from '../../errors/Trouble';
import { Button } from './Button';
import { AiIsHere, NeedsInternet, Offline } from './Offline';
import { Loading, Skeleton } from './Skeleton';
import { Told } from './Told';
import { Waiting } from './Waiting';

/* Waits that aren't a button's (DESIGN.md section 6): a line's, a page's, and the browser's own. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(what: ReactNode) {
  const host = document.createElement('div');
  host.style.width = '480px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(what);
  });
  return host;
}

const wait = (ms: number) =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

it('says a wait in a line once it’s gone on a while, its room kept from the start', async () => {
  const host = show(createElement(Waiting, null, 'Reading the next question'));
  const line = page.getByRole('status');
  const { height } = host.getBoundingClientRect();
  expect(height).toBeGreaterThan(10);
  expect(line.element().textContent).toBe('');
  await wait(350);
  expect(line.element().textContent).toBe('Reading the next question');
  expect(host.getBoundingClientRect().height).toBe(height);
});

describe('a page’s lines', () => {
  const lines = [
    createElement(Skeleton, { key: 'one', width: 'long' }),
    createElement(Skeleton, { key: 'two', type: 'small' }),
    createElement(Skeleton, { key: 'three', type: 'badge' }),
  ];
  const all = () => [...document.querySelectorAll<HTMLElement>('[data-line]')];

  it('fill in turn down the page, and are heard once', () => {
    show(createElement(Loading, { label: 'Loading your jobs', children: lines }));
    expect(all().map((line) => line.style.getPropertyValue('--turn'))).toEqual(['0', '1', '2']);
    expect(page.getByRole('status').element().textContent).toBe('Loading your jobs');
    for (const line of all()) expect(line.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('stand still under what went wrong', () => {
    show(createElement(Trouble, { error: ERRORS.jobsUnread, page: true, lines, step: 'jobs' }));
    expect(all()).toHaveLength(3);
    const moving = all().flatMap((line) => line.getAnimations({ subtree: true }));
    expect(moving).toEqual([]);
  });
});

describe('what couldn’t be read', () => {
  const again = () => page.getByRole('button', { name: 'Try again' });

  it('leaves loading the page again to its button, and says of a page that nothing’s gone', async () => {
    show(createElement(Trouble, { error: ERRORS.jobsUnread, page: true, step: 'jobs' }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read your jobs.fillfree hasn’t deleted anything.');
    await expect.element(again()).toBeVisible();
  });

  it('says only what happened, of a part of one', async () => {
    show(createElement(Trouble, { error: ERRORS.settingsRead, step: 'settings' }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read these settings.');
  });

  it('keeps what else to do, and tries again as it’s told to', async () => {
    let tries = 0;
    show(
      createElement(Trouble, {
        error: ERRORS.boardUnreached,
        step: 'jobs',
        onAgain: () => {
          tries += 1;
        },
      }),
    );
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'The job board couldn’t be reached. Check your connection, then try again.',
      );
    await again().click();
    expect(tries).toBe(1);
  });
});

it('says a thing aloud once: an empty line first, then its words, then empty again', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    show(createElement(Told, null, 'You didn’t allow it.'));
    const said = () => page.getByRole('status').element().textContent;
    const after = (ms: number) => {
      flushSync(() => {
        vi.advanceTimersByTime(ms);
      });
      return said();
    };
    expect(said()).toBe('');
    expect(after(100)).toBe('You didn’t allow it.');
    expect(after(6_000)).toBe('You didn’t allow it.');
    expect(after(900)).toBe('');
  } finally {
    vi.useRealTimers();
  }
});

it('says the browser’s offline while it is, and no longer', async () => {
  let online = false;
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  try {
    show(createElement(Offline, null, 'Forms still fill.'));
    const line = page.getByText('You’re offline.', { exact: false });
    await expect.element(line).toBeVisible();
    online = true;
    dispatchEvent(new Event('online'));
    await expect.element(line).not.toBeInTheDocument();
    online = false;
    dispatchEvent(new Event('offline'));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('You’re offline. Forms still fill.');
    const forgets = vi.spyOn(globalThis, 'removeEventListener');
    root?.unmount();
    expect(forgets.mock.calls.map(([event]) => event)).toEqual(
      expect.arrayContaining(['online', 'offline']),
    );
    forgets.mockRestore();
  } finally {
    Reflect.deleteProperty(navigator, 'onLine');
  }
});

describe('a press that needs a connection', () => {
  let online = true;
  beforeEach(() => {
    online = true;
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'onLine');
  });
  const turn = (on: boolean) => {
    online = on;
    dispatchEvent(new Event(on ? 'online' : 'offline'));
  };
  const button = () => page.getByRole('button', { name: 'Write it' });
  const press = (props: { ai?: boolean; where?: boolean; alone?: boolean }) =>
    createElement(NeedsInternet, {
      ...props,
      children: createElement(Button, { variant: 'primary', children: 'Write it' }),
    });

  it('says so before it’s pressed, and only while there’s none, keeping the keyboard’s place', async () => {
    show(press({}));
    const line = page.getByText('This works once you’re back online.');
    expect(line.elements()).toEqual([]);
    button().element().focus();

    turn(false);
    await expect.element(line).toBeVisible();
    await expect
      .element(button())
      .toHaveAccessibleDescription('This works once you’re back online.');
    await expect.element(button()).toHaveFocus();

    turn(true);
    await expect.element(line).not.toBeInTheDocument();
    await expect.element(button()).toHaveFocus();
  });

  it('says it beside what the press is described by already', async () => {
    online = false;
    show(
      createElement('div', null, [
        createElement('p', { key: 'why', id: 'why' }, 'Your account pays for it.'),
        createElement(NeedsInternet, {
          key: 'press',
          children: createElement(Button, {
            variant: 'primary',
            'aria-describedby': 'why',
            children: 'Write it',
          }),
        }),
      ]),
    );
    await expect
      .element(button())
      .toHaveAccessibleDescription('Your account pays for it. This works once you’re back online.');
    turn(true);
    await expect.element(button()).toHaveAccessibleDescription('Your account pays for it.');
  });

  it('keeps the line off the press where nothing round them does', async () => {
    online = false;
    const host = show(press({ alone: true }));
    await expect.element(button()).toBeVisible();
    const line = host.querySelector('p');
    if (line === null) throw new Error('no line');
    const gap =
      button().element().getBoundingClientRect().top - line.getBoundingClientRect().bottom;
    expect(gap).toBe(8);
  });

  it('says it of their AI, unless it runs on this computer', async () => {
    online = false;
    show(press({ ai: true }));
    await expect.element(page.getByText('Your AI answers once you’re back online.')).toBeVisible();
    root?.unmount();

    const here = { subscribe: () => () => undefined, value: () => true };
    show(createElement(AiIsHere.Provider, { value: here }, press({ ai: true })));
    await expect.element(button()).toBeVisible();
    expect(page.getByText('back online', { exact: false }).elements()).toEqual([]);
    root?.unmount();

    // What their AI is on says nothing of a press that looks on the web.
    show(createElement(AiIsHere.Provider, { value: here }, press({})));
    await expect.element(page.getByText('This works once you’re back online.')).toBeVisible();
  });

  it('says nothing where what the press does now needs none', async () => {
    online = false;
    show(press({ ai: true, where: false }));
    await expect.element(button()).toBeVisible();
    expect(page.getByText('back online', { exact: false }).elements()).toEqual([]);
  });
});
