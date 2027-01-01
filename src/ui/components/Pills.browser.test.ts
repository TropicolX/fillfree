import { createElement, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cdp, page, server, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { Pills } from './Pills';
import { TickPills } from './TickPills';

/*
 * Pill answers keep the check's room while it's away, so picking or ticking one never rewraps its
 * words and moves what's under it. Each pill here is just wide enough for its words at rest, as a
 * queue's narrower card makes "Hispanic or Latino".
 */

const CHOICES = [
  { id: 'hispanic', words: 'Hispanic or Latino' },
  { id: 'white', words: 'White' },
];

let root: Root | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  host = undefined;
  document.body.replaceChildren();
});

function show(element: ReactElement) {
  if (host === undefined) {
    host = document.createElement('div');
    host.style.width = '2000px';
    document.body.append(host);
    root = createRoot(host);
  }
  flushSync(() => {
    root?.render(element);
  });
}

/** The first pill and its words. */
function first() {
  const pill = host?.querySelector('button');
  const words = pill?.querySelector('span > span:last-of-type');
  if (!(pill instanceof HTMLElement) || !(words instanceof HTMLElement)) throw new Error('No pill');
  return { pill, words };
}

/** Narrows the pills till the first is just wide enough for its words, as they're laid out now. */
async function fitFirst() {
  await document.fonts.ready;
  const { pill, words } = first();
  const px = (value: string) => Number.parseFloat(value);
  const edge = getComputedStyle(pill);
  const box = getComputedStyle(words.parentElement ?? pill);
  const number = words.previousElementSibling;
  const around =
    px(edge.borderLeftWidth) +
    px(box.paddingLeft) +
    (number?.getBoundingClientRect().width ?? 0) +
    px(box.columnGap) +
    px(getComputedStyle(words).marginRight) +
    px(box.paddingRight) +
    px(edge.borderRightWidth);
  const width = Math.ceil(around + words.getBoundingClientRect().width) + 8;
  // Two to a row, or one in a narrow window.
  const grid = getComputedStyle(pill.parentElement ?? pill);
  const columns = grid.gridTemplateColumns.split(' ').length;
  if (host !== undefined) {
    host.style.width = `${String(width * columns + px(grid.columnGap) * (columns - 1))}px`;
  }
  if (Math.round(pill.getBoundingClientRect().width) !== width) throw new Error('Not narrowed');
}

/** How the first pill stands: its height, and its words' lines by their height. */
function shape() {
  const { pill, words } = first();
  return { pill: pill.getBoundingClientRect().height, words: words.getBoundingClientRect().height };
}

describe('pill answers, picked or ticked', () => {
  it('keep a picked answer’s words where they were', async () => {
    const pills = (picked?: string) =>
      createElement(Pills, { choices: CHOICES, labelledBy: 'q', picked, onPick: () => undefined });
    show(pills());
    await fitFirst();
    const before = shape();

    show(pills('hispanic'));

    expect(first().pill.querySelector('svg')).not.toBeNull();
    expect(shape()).toEqual(before);
  });

  it('are one a row with no number and no key of their own, where they’re sentences', async () => {
    // Wide enough for two of these a row, as they'd be if they were names.
    await page.viewport(800, 896);
    const onPick = vi.fn();
    const choices = [...CHOICES, { id: 'else', words: 'Something else', isQuiet: true }];
    const asked = { choices, labelledBy: 'asked', onPick };
    const press = (key: string) => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    };
    const pills = () => [...(host?.querySelectorAll('button') ?? [])];
    show(createElement(Pills, asked));
    expect(pills().map(({ textContent }) => textContent)).toEqual([
      '1Hispanic or Latino',
      '2White',
      '3Something else',
    ]);
    const across = () => new Set(pills().map((pill) => pill.getBoundingClientRect().left)).size;
    const weight = () => getComputedStyle(pills()[0] ?? document.body).fontWeight;
    expect(across()).toBe(2);
    const named = weight();
    press('2');
    expect(onPick.mock.calls).toEqual([['white']]);
    root?.unmount();
    host = undefined;

    show(createElement(Pills, { ...asked, sentences: true }));
    expect(pills().map(({ textContent }) => textContent)).toEqual([
      'Hispanic or Latino',
      'White',
      'Something else',
    ]);
    expect(pills().some((pill) => pill.hasAttribute('aria-keyshortcuts'))).toBe(false);
    expect(across()).toBe(1);
    // In the text's own weight, as they're to be read.
    expect(Number(weight())).toBeLessThan(Number(named));
    press('2');
    expect(onPick).toHaveBeenCalledTimes(1);
    // The way to others sits back from those that answer.
    const [answer, , others] = pills().map((pill) => getComputedStyle(pill).color);
    expect(others).not.toBe(answer);
    await page.viewport(414, 896);
  });

  it('say what each is about under its name, where that’s all its words are', async () => {
    const scene =
      'The list on the wall was a day old, so I rang the skipper and moved one of them.';
    const choices = [
      { id: 'list', words: 'Old list', more: scene },
      { id: 'none', words: 'None of these', isQuiet: true },
    ];
    const pills = (picked?: string) =>
      createElement(Pills, {
        choices,
        labelledBy: 'q',
        sentences: true,
        picked,
        onPick: () => undefined,
      });
    show(pills());
    // Read whole, and named by both, a space between them.
    const pill = page.getByRole('button', { name: `Old list ${scene}`, exact: true });
    await expect.element(pill).toBeVisible();
    const name = page.getByText('Old list', { exact: true }).element();
    const more = page.getByText(scene, { exact: true }).element();
    expect(more.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      name.getBoundingClientRect().bottom,
    );
    const weight = (of: Element) => Number(getComputedStyle(of).fontWeight);
    expect(weight(name)).toBeGreaterThan(weight(more));
    const colour = (of: Element) => getComputedStyle(of).color;
    expect(colour(more)).not.toBe(colour(name));

    show(pills('list'));
    // On a picked one's fill, both are in the colour that's read on it.
    expect(colour(more)).toBe(colour(name));
  });

  it('are one a row to tick where they’re sentences, each with a box, and no number or key', async () => {
    await page.viewport(800, 896);
    const onToggle = vi.fn();
    const pills = (ticked: string[], sentences = true) =>
      createElement(TickPills, { choices: CHOICES, labelledBy: 'q', ticked, sentences, onToggle });
    const all = () => [...(host?.querySelectorAll('button') ?? [])];
    const across = () => new Set(all().map((pill) => pill.getBoundingClientRect().left)).size;
    const press = (key: string) => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    };
    show(pills([], false));
    expect(all().map(({ textContent }) => textContent)).toEqual(['1Hispanic or Latino', '2White']);
    expect(across()).toBe(2);
    press('2');
    expect(onToggle.mock.calls).toEqual([['white']]);
    root?.unmount();
    host = undefined;

    show(pills([]));
    expect(all().map(({ textContent }) => textContent)).toEqual(['Hispanic or Latino', 'White']);
    expect(all().some((pill) => pill.hasAttribute('aria-keyshortcuts'))).toBe(false);
    expect(across()).toBe(1);
    press('2');
    expect(onToggle).toHaveBeenCalledTimes(1);

    const [pill] = all();
    const box = pill?.querySelector('span > span:first-of-type');
    if (pill === undefined || !(box instanceof HTMLElement)) throw new Error('No box');
    const ground = (of: Element) => getComputedStyle(of).backgroundColor;
    const [plain, unticked] = [ground(pill), ground(box)];
    const check = () => getComputedStyle(pill.querySelector('svg') ?? pill).opacity;
    expect(check()).toBe('0');
    expect(pill.querySelectorAll('svg')).toHaveLength(1);
    // The box is at the start of its first line.
    expect(box.getBoundingClientRect().right).toBeLessThan(
      page.getByText('Hispanic or Latino').element().getBoundingClientRect().left,
    );

    // Level with its words, on one line and where they wrap, and a target tall.
    const middle = (of: Element) => {
      const { top, height } = of.getBoundingClientRect();
      return top + height / 2;
    };
    const words = pill.querySelector(':scope > span > span:last-of-type');
    if (words === null) throw new Error('No words');
    expect(Math.abs(middle(words) - middle(box))).toBeLessThan(0.6);
    expect(pill.getBoundingClientRect().height).toBe(44);
    const list = pill.parentElement;
    if (list !== null) list.style.width = '140px';
    const line = parseFloat(getComputedStyle(words).lineHeight);
    const { top, height } = words.getBoundingClientRect();
    expect(height).toBeGreaterThan(line * 1.5);
    expect(Math.abs(top + line / 2 - middle(box))).toBeLessThan(0.6);
    if (list !== null) list.style.width = '';

    show(pills(['hispanic']));
    // The box is filled, and the pill keeps its own ground.
    expect(pill.getAttribute('aria-pressed')).toBe('true');
    await expect.poll(() => ground(box)).not.toBe(unticked);
    await expect.poll(check).toBe('1');
    expect(ground(pill)).toBe(plain);
    await userEvent.click(pill);
    expect(onToggle).toHaveBeenLastCalledWith('hispanic');
    await page.viewport(414, 896);
  });

  it.runIf(server.browser === 'chromium')(
    'have a check seen in a ticked sentence’s box where the system forces its colours',
    async () => {
      const ticks = { choices: CHOICES, labelledBy: 'q', onToggle: () => undefined };
      show(createElement(TickPills, { ...ticks, ticked: ['hispanic'], sentences: true }));
      const check = host?.querySelector('svg');
      const box = check?.parentElement;
      if (!check || !box) throw new Error('No check');
      const colours = () => [getComputedStyle(check).stroke, getComputedStyle(box).backgroundColor];
      // White on the box's fill, as the system's own checkbox is.
      const [drawn, filled] = colours();
      expect(drawn).toBe('rgb(255, 255, 255)');
      expect(filled).not.toBe(drawn);
      // Set all together, so what the other tests run with is kept.
      const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const isDark = matchMedia('(prefers-color-scheme: dark)').matches;
      const forced = async (value: 'active' | 'none') => {
        const features = [
          { name: 'forced-colors', value },
          { name: 'prefers-reduced-motion', value: isStill ? 'reduce' : 'no-preference' },
          { name: 'prefers-color-scheme', value: isDark ? 'dark' : 'light' },
        ];
        await cdp().send('Emulation.setEmulatedMedia', { features });
      };
      await forced('active');
      try {
        const [line, ground] = colours();
        expect(line).not.toBe(ground);
      } finally {
        await forced('none');
      }
    },
  );

  it('keep a ticked answer’s words where they were', async () => {
    const pills = (ticked: string[]) =>
      createElement(TickPills, {
        choices: CHOICES,
        labelledBy: 'q',
        ticked,
        onToggle: () => undefined,
      });
    show(pills([]));
    await fitFirst();
    const before = shape();

    show(pills(['hispanic']));

    expect(first().pill.querySelector('svg')).not.toBeNull();
    expect(shape()).toEqual(before);
  });
});

describe('pills that hold a pick till it’s seen', () => {
  /** Three pills that hold, the picks handed on, and each one's marks. */
  function held() {
    const picks: string[] = [];
    show(
      createElement(Pills, {
        choices: ['Shipped on time', 'Late but better', 'Not sure'].map((words) => ({
          id: words,
          words,
        })),
        labelledBy: 'nothing',
        holds: true,
        onPick: (id) => picks.push(id),
      }),
    );
    /** Pressed at once, with none of the pointer's own time taken from the hold. */
    const press = (words: string) => {
      (page.getByRole('button', { name: words }).element() as HTMLElement).click();
    };
    /** A number key, at once too: one sent through the browser took as long as the hold on CI. */
    const pressKey = (key: string) => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    };
    const taken = () =>
      [...(host?.querySelectorAll('button[data-picked][data-landing]') ?? [])].map(
        (each) => each.querySelector('span > span:last-of-type')?.textContent,
      );
    return { picks, press, pressKey, taken };
  }

  it('fill the one pressed before handing it on, once, whatever’s pressed meanwhile', async () => {
    await withMotion();
    const { picks, press, pressKey, taken } = held();

    press('Late but better');
    await expect.poll(taken).toEqual(['Late but better']);
    // Filling, and not handed on yet: its sweep is running.
    const sweep = host?.querySelector('[data-landing]')?.getAnimations({ subtree: true }) ?? [];
    expect(sweep.some(({ playState }) => playState === 'running')).toBe(true);
    expect(picks).toEqual([]);

    press('Shipped on time');
    pressKey('3');
    // Drawn since, so a second pick taken would show.
    await new Promise(requestAnimationFrame);
    expect(taken()).toEqual(['Late but better']);

    await expect.poll(() => picks).toEqual(['Late but better']);
    // Handed on, it's no longer held, so the next pick is its own.
    await expect.poll(taken).toEqual([]);
  });

  it('hand on nothing once they’re gone, as where the step was skipped', async () => {
    await withMotion();
    const { picks, press, taken } = held();
    press('Not sure');
    await expect.poll(taken).toEqual(['Not sure']);

    show(createElement('p', null, 'The next step'));
    await new Promise((done) => setTimeout(done, 500));

    expect(picks).toEqual([]);
  });

  it('hand it on at once with reduced motion', () => {
    const { picks, press } = held();

    press('Not sure');

    expect(picks).toEqual(['Not sure']);
  });
});
