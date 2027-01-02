import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/fonts.css';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { StepBar } from './StepBar';
import { Acts, StepPage } from './StepPage';

/*
 * A step of setup on its own: every step's title starts at the same place whatever is on it, its
 * news comes in without moving what's there, and the keyboard is never left on a button that went.
 */

let root: Root | undefined;

afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  await page.viewport(414, 896);
});

type Props = Parameters<typeof StepPage>[0];

const BAR = createElement(StepBar, {
  step: 'profile',
  done: ['resume'],
  onBack: () => undefined,
  onSkip: () => undefined,
});
const block = (height: number, name = 'block'): ReactNode =>
  createElement('div', { 'data-name': name, style: { height: `${String(height)}px` } });

function show(props: Partial<Props>) {
  root ??= createRoot(document.body.appendChild(document.createElement('div')));
  const now = root;
  flushSync(() => {
    now.render(createElement(StepPage, { bar: BAR, title: 'a title', ...props }));
  });
}

const box = (selector: string) => {
  const found = document.querySelector(selector);
  if (found === null) throw new Error(`No ${selector}.`);
  return found.getBoundingClientRect();
};

describe('where things are', () => {
  it('starts every step’s title in one place, whatever its bar says and however tall it is', async () => {
    await page.viewport(1_440, 900);
    show({ children: block(80) });
    await document.fonts.ready;
    const { left, top } = box('h1');
    show({ children: block(1_400), desk: block(300), footer: 'A line under it.' });
    expect(box('h1')).toMatchObject({ left, top });
    show({
      bar: createElement(StepBar, { step: 'pin', done: [] }),
      lead: 'What it’s for.',
      desk: block(300),
    });
    expect(box('h1')).toMatchObject({ left, top });
  });

  it('gives a desk no more height than the window has, so a picture never makes a step scroll', async () => {
    await page.viewport(1_280, 720);
    show({ children: block(80), desk: block(400) });
    await document.fonts.ready;
    expect(document.documentElement.scrollHeight).toBe(window.innerHeight);
  });

  it('leaves a picture out of a narrow window, and has a part of the step under its words', async () => {
    await page.viewport(900, 900);
    show({ children: block(80, 'words'), desk: block(200, 'desk') });
    expect(document.querySelector('[data-name="desk"]')?.checkVisibility()).toBe(false);
    show({ children: block(80, 'words'), desk: block(200, 'desk'), deskAs: 'part' });
    expect(box('[data-name="desk"]').top).toBeGreaterThanOrEqual(box('[data-name="words"]').bottom);
    expect(box('[data-name="desk"]').left).toBe(box('[data-name="words"]').left);
  });

  it('says a picture to no one, and a part of the step to everyone', () => {
    const hasDesk = () => document.querySelector('[data-as]')?.ariaHidden;
    show({ desk: block(200) });
    expect(hasDesk()).toBe('true');
    show({ desk: block(200), deskAs: 'part' });
    expect(hasDesk()).toBeNull();
  });

  /** A page of someone else's, so tall, with a panel beside it, so tall. */
  const showPage = (panel: number, tall = 2_400) => {
    show({ deskAs: 'page', desk: block(tall, 'page'), children: block(panel, 'panel') });
  };
  const panel = () => box('[data-name="panel"]');

  it('has someone else’s page under its title, and what it presses at the right, level with it', async () => {
    await page.viewport(1_440, 900);
    showPage(300);
    const [title, under] = [box('h1'), box('[data-name="page"]')];
    expect(under.left).toBe(title.left);
    expect(under.top).toBeGreaterThanOrEqual(title.bottom);
    expect(panel().left).toBeGreaterThan(under.right);
    expect(panel().top).toBe(title.top);
    // The page is a page's width and the panel a panel's, in a wide window too.
    expect(under.width).toBeGreaterThan(panel().width);
    await page.viewport(2_560, 900);
    expect(panel().width).toBe(460);
    expect(panel().left - box('[data-name="page"]').right).toBeLessThanOrEqual(84);
  });

  it('has them one over another in a narrow window, what it presses first', async () => {
    await page.viewport(900, 900);
    showPage(300);
    expect(panel().top).toBeGreaterThanOrEqual(box('h1').bottom);
    expect(box('[data-name="page"]').top).toBeGreaterThanOrEqual(panel().bottom);
    window.scrollTo(0, 900);
    await expect.poll(() => window.scrollY).toBe(900);
    // It goes by with the page: held, it would lie over it.
    expect(panel().bottom).toBeLessThan(0);
  });

  it('keeps what’s beside a page in view from its top as the page scrolls by', async () => {
    await page.viewport(1_280, 720);
    showPage(300);
    await document.fonts.ready;
    window.scrollTo(0, 900);
    await expect.poll(() => window.scrollY).toBe(900);
    expect(panel().top).toBe(20);
    expect(panel().bottom).toBeLessThan(window.innerHeight);
  });

  it('keeps it in view by its foot where it’s taller than the window, with nothing of it cut', async () => {
    await page.viewport(1_280, 720);
    showPage(300);
    // It grows once it's there, as the practice panel does as its card comes.
    showPage(900);
    await document.fonts.ready;
    expect(panel().height).toBe(900);
    expect(panel().bottom).toBeGreaterThan(window.innerHeight);
    window.scrollTo(0, 900);
    await expect.poll(() => window.scrollY).toBe(900);
    await expect.poll(() => Math.round(panel().bottom)).toBe(window.innerHeight - 20);
    expect(panel().top).toBeLessThan(0);
  });

  it('never runs wider than the window, down to the narrowest', async () => {
    for (const width of [1_024, 700, 512, 320]) {
      await page.viewport(width, 800);
      show({ title: 'answer once, never again.', desk: block(300), children: block(80) });
      expect([width, document.documentElement.scrollWidth]).toEqual([width, width]);
    }
  });
});

describe('the keyboard', () => {
  const button = (name: string) =>
    createElement(Acts, null, createElement('button', { type: 'button' }, name));
  const title = () => page.getByRole('heading', { level: 1 });

  it('starts on the title, and goes back to it where the step moves on under a press whose button went', async () => {
    show({ state: 'ready', children: button('Start') });
    await expect.element(title()).toHaveFocus();
    page.getByRole('button', { name: 'Start' }).element().focus();
    show({ state: 'done', title: 'done.' });
    await expect.element(title()).toHaveFocus();
  });

  it('goes back to the title where a press hid its own button, not took it away', async () => {
    const hides = (hidden: boolean) =>
      createElement('div', { hidden }, createElement('button', { type: 'button' }, 'Other ways'));
    show({ state: 'two cards', children: hides(false) });
    page.getByRole('button', { name: 'Other ways' }).element().focus();
    // Hidden, it keeps the keyboard until the browser next draws.
    show({ state: 'every way', title: 'or your own.', children: hides(true) });
    await expect.element(title()).toHaveFocus();
  });

  it('stays on what still has it as the step moves on', async () => {
    show({ state: 'ready', children: button('Start') });
    const start = page.getByRole('button', { name: 'Start' });
    start.element().focus();
    show({ state: 'done', title: 'done.', children: button('Start') });
    await expect.element(start).toHaveFocus();
  });
});

it('brings new words in as the step moves on, and only then', async () => {
  await withMotion();
  show({ state: 'ready' });
  const comes = () =>
    document
      .querySelector('h1 > span')
      ?.getAnimations()
      .filter(({ playState }) => playState === 'running').length;
  expect(comes()).toBe(1);
  document.querySelector('h1 > span')?.getAnimations()[0]?.finish();
  show({ state: 'ready', title: 'the same step.' });
  expect(comes()).toBe(0);
  show({ state: 'done', title: 'done.' });
  expect(comes()).toBe(1);
});

it('takes the keyboard as it opens, from whatever had it', () => {
  const before = document.body.appendChild(document.createElement('button'));
  before.focus();
  show({ state: 'one' });
  expect(document.activeElement?.tagName).toBe('H1');
});

describe('the way out', () => {
  it('says it’s saving once that has taken a while, and takes one press', async () => {
    let over: () => void = () => undefined;
    const onSkip = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          over = resolve;
        }),
    );
    show({ bar: createElement(StepBar, { step: 'ai', done: [], onSkip }) });
    const skip = page.getByRole('button', { name: 'Skip setup' });
    await skip.click();
    const saving = page.getByRole('button', { name: 'Saving where you got to' });
    await expect.element(saving).toBeVisible();
    await saving.click({ force: true });
    expect(onSkip).toHaveBeenCalledTimes(1);
    over();
    await expect.element(skip).toBeVisible();
  });

  it('says so on the same line, moving nothing, in the narrowest window of two columns', async () => {
    await page.viewport(1_001, 720);
    const over = Promise.withResolvers<undefined>();
    show({
      bar: createElement(StepBar, {
        step: 'ai',
        done: [],
        onBack: () => undefined,
        onSkip: () => over.promise,
      }),
    });
    await document.fonts.ready;
    const before = box('header').height;
    await page.getByRole('button', { name: 'Skip setup' }).click();
    const saving = page.getByRole('button', { name: 'Saving where you got to' });
    // Its words take their place once it has taken a while.
    await expect.poll(() => saving.element().getBoundingClientRect().width).toBeGreaterThan(150);
    expect(box('header').height).toBe(before);
    const back = page.getByRole('button', { name: 'Back' }).element().getBoundingClientRect();
    const where = page.getByText('2 of 6 · Your AI').element().parentElement;
    expect(back.top).toBeCloseTo(saving.element().getBoundingClientRect().top, 0);
    expect(back.left - (where?.getBoundingClientRect().right ?? 1_001)).toBeGreaterThan(5);
    over.resolve(undefined);
    await expect.element(page.getByRole('button', { name: 'Skip setup' })).toBeVisible();
  });

  it('says how far they are in words, its fields a picture of it', async () => {
    await page.viewport(1_280, 800);
    show({ bar: createElement(StepBar, { step: 'answers', done: ['resume', 'profile'] }) });
    await expect.element(page.getByText('4 of 6 · Your answers')).toBeVisible();
    const fields = [...document.querySelectorAll('header [data-state]')];
    expect(fields.map((field) => field.getAttribute('data-state'))).toEqual([
      'done',
      'upcoming',
      'done',
      'current',
      'upcoming',
      'upcoming',
    ]);
    expect(fields[0]?.parentElement?.ariaHidden).toBe('true');
  });
});
