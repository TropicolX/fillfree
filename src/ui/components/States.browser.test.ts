import { createElement, useEffect, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { ErrorCode } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { ErrorState, Refused } from './States';
import { splitAtHyphens } from './whole.fixture';

/*
 * What's said in the place of what didn't come (DESIGN.md section 6, "Trouble", "A no", "Nothing
 * found"). Its code is last, and kept out of what's announced, so the words are said alone.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(withButton: boolean, { width = 480, isPage = false } = {}) {
  const host = document.createElement('div');
  host.style.width = `${String(width)}px`;
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(ErrorState, {
        title: 'fillfree couldn’t reach Harbour AI',
        children: 'Check your internet connection, then try again.',
        page: isPage,
        code: createElement(ErrorCode, { error: { code: 'E210' }, step: 'ai' }),
        ...(withButton ? { action: { label: 'Try again', onPress: () => undefined } } : {}),
      }),
    );
  });
}

const box = (text: string) =>
  page.getByText(text, { exact: false }).element().getBoundingClientRect();

it('says what happened and what to do, and only that, with its way on and its code after', async () => {
  show(true);

  const said = page.getByRole('alert');
  await expect
    .element(said)
    .toHaveTextContent(
      'fillfree couldn’t reach Harbour AI Check your internet connection, then try again.',
    );
  await expectReportIt('E210', 'ai');
  // What happened stands out from what to do.
  const first = page.getByText('fillfree couldn’t reach Harbour AI').element();
  expect(Number(getComputedStyle(first).fontWeight)).toBe(700);
  // The button under the words, and the code level with it at the far end.
  const button = page.getByRole('button', { name: 'Try again' }).element().getBoundingClientRect();
  expect(button.top).toBeGreaterThanOrEqual(said.element().getBoundingClientRect().bottom);
  expect(box('E210').left).toBeGreaterThan(button.right);
  expect(box('E210').top).toBeGreaterThan(button.top);
  expect(box('E210').bottom).toBeLessThan(button.bottom);
});

it('keeps its code where there’s no way on', async () => {
  show(false);

  await expect.element(page.getByText('E210', { exact: false })).toBeVisible();
  expect(page.getByRole('button').elements()).toEqual([]);
  expect(box('E210').top).toBeGreaterThan(box('Check your internet connection').bottom);
});

it('is a page’s heading with the page’s one primary button, where it’s all the page has', async () => {
  show(true, { width: 800, isPage: true });

  const title = page.getByRole('heading', { name: 'fillfree couldn’t reach Harbour AI' });
  await expect.element(title).toBeVisible();
  expect(Number.parseFloat(getComputedStyle(title.element()).fontSize)).toBe(34);
  // In a narrow place, such as beside an open job, it's no bigger than a card's.
  root?.unmount();
  document.body.replaceChildren();
  show(true, { width: 320, isPage: true });
  await expect.element(title).toBeVisible();
  expect(Number.parseFloat(getComputedStyle(title.element()).fontSize)).toBeLessThan(30);
});

it('says a no when the reader’s free, on a ground of its own, with no code', async () => {
  show(true);
  const fault = page.getByRole('alert').element().parentElement;
  const red = getComputedStyle(fault ?? document.body).backgroundColor;
  root?.unmount();
  document.body.replaceChildren();

  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(Refused, {
        title: 'You didn’t allow kelpline.example.',
        children: 'fillfree hasn’t read it.',
      }),
    );
  });
  const said = page.getByRole('status');
  await expect
    .element(said)
    .toHaveTextContent('You didn’t allow kelpline.example. fillfree hasn’t read it.');
  expect(page.getByRole('alert').elements()).toEqual([]);
  const words = page.getByText('You didn’t allow kelpline.example.', { exact: true });
  const ground = getComputedStyle(
    words.element().closest('[data-calm]') ?? document.body,
  ).backgroundColor;
  expect(ground).not.toBe(red);
  expect(ground).not.toBe('rgba(0, 0, 0, 0)');
});

it('keeps a hyphen-joined word on one line, at every width', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(ErrorState, {
        title: 'Your sign-in to Harbour AI has ended',
        children: 'Sign in again from Settings, or switch to the browser’s built-in AI.',
      }),
    );
  });
  await expect.element(page.getByRole('alert')).toBeVisible();

  const split: string[] = [];
  for (let width = 140; width <= 480; width += 1) {
    host.style.width = `${String(width)}px`;
    split.push(...splitAtHyphens(host).map((word) => `${word} at ${String(width)}px`));
  }
  expect(split).toEqual([]);
});

/** A trouble under two headings, and what comes in its place at “Try again”. */
function triedAgain(
  instead: ReactNode,
  nearest: ReactNode = createElement('h3', null, 'Its posting'),
) {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const draw = (what: ReactNode) => {
    flushSync(() => {
      shown.render(
        createElement(
          'main',
          null,
          createElement('h2', null, 'Dock Scheduler'),
          what,
          createElement('h3', null, 'What’s under it'),
        ),
      );
    });
  };
  const trouble = createElement(ErrorState, {
    title: 'fillfree couldn’t get this job’s posting.',
    action: {
      label: 'Try again',
      onPress: () => {
        draw(instead);
      },
    },
  });
  draw(createElement('section', null, nearest, trouble));
}

const heading = (name: string) => page.getByRole('heading', { name });

it('gives the keyboard to the heading it was under once “Try again” has taken its button away', async () => {
  triedAgain(createElement('section', null, createElement('h3', null, 'Its posting'), 'We sail.'));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.element(heading('Its posting')).toHaveFocus();
  // It's no stop of the Tab key's, and is left as it was.
  const posting = heading('Its posting').element();
  (posting as HTMLElement).blur();
  expect(posting.hasAttribute('tabindex')).toBe(false);
});

it('gives it to the one before where that went too, or can’t be seen', async () => {
  triedAgain('We sail every night.');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.element(heading('Dock Scheduler')).toHaveFocus();
  root?.unmount();
  const hidden = createElement('h3', { style: { display: 'none' } }, 'Its posting');
  triedAgain(createElement('section', null, hidden, 'We sail.'), hidden);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.element(heading('Dock Scheduler')).toHaveFocus();
});

it('leaves it with what came in its place, where that took it', async () => {
  const Takes = () => {
    const words = useRef<HTMLParagraphElement>(null);
    useEffect(() => {
      // As the app's own do: only where nothing has it.
      if (document.activeElement === document.body) words.current?.focus();
    }, []);
    return createElement('p', { ref: words, tabIndex: -1 }, 'We sail every night.');
  };
  triedAgain(createElement(Takes));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.element(page.getByText('We sail every night.')).toHaveFocus();
});

it('takes nobody’s keyboard where it goes by itself', async () => {
  show(true);
  await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  const over = document.createElement('h2');
  over.textContent = 'Dock Scheduler';
  document.body.prepend(over);
  flushSync(() => {
    root?.render('We sail every night.');
  });
  await new Promise((done) => setTimeout(done, 50));
  expect(document.activeElement).toBe(document.body);
});
