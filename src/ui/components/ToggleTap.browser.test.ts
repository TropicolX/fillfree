import { createElement, Fragment, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { contrast } from '../browser-test-contrast';
import { withMotion } from '../browser-test-motion';
import { ChipCheck } from './ChipCheck';
import tap from './tap-card.module.css';
import { TickPills } from './TickPills';

/*
 * A toggle ticked by a press (DESIGN 5.4): its fill comes in quickly and its check pops in, past
 * its size and back; one shown ticked as it's drawn has them there, still; ticked off, it's plain
 * at once. The chips of a tap card, the why card and a story's themes, and the tick pills.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

function show(element: ReactElement): HTMLElement {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(element);
  });
  return host;
}

/** Chips as the tap card draws them, "Mission" ticked as they're shown. */
const chips = () =>
  createElement(
    ToggleButtonGroup,
    {
      selectionMode: 'multiple',
      defaultSelectedKeys: ['mission'],
      'aria-label': 'What draws you',
      className: tap['chips'],
    },
    ['Mission', 'People', 'Craft'].map((words) =>
      createElement(
        ToggleButton,
        { key: words, id: words.toLowerCase(), className: tap['chip'] },
        createElement(Fragment, null, createElement(ChipCheck), words),
      ),
    ),
  );

/** Each change running on `element` as it's drawn: what changes, how long, and how it eases. */
const described = (animations: Animation[]) => {
  const tokens = getComputedStyle(document.documentElement);
  const token = (easing: string | undefined) =>
    ['--ease-out', '--ease-pop'].find((name) => tokens.getPropertyValue(name).trim() === easing) ??
    easing;
  return animations
    .map((animation) => ({
      what: (animation as CSSTransition).transitionProperty,
      duration: animation.effect?.getTiming().duration,
      easing: token(animation.effect?.getTiming().easing),
    }))
    .sort((one, other) => one.what.localeCompare(other.what));
};

/** The transitions running on `element`. */
const changes = (element: Element | null | undefined) => described(element?.getAnimations() ?? []);

/**
 * The transitions that start in `scope` from now on, each kept as it starts, with those still
 * running: a short one that has ended by the time a test looks has left `getAnimations`. In CI a
 * slow click left the check's 120ms fade over and gone, its 440ms pop still there.
 */
const keepChanges = (scope: Element) => {
  const kept = new Set<Animation>();
  scope.addEventListener('transitionrun', ({ target }) => {
    for (const each of (target as Element).getAnimations()) kept.add(each);
  });
  return (element: Element | null | undefined) =>
    described([
      ...new Set([
        ...[...kept].filter((each) => (each.effect as KeyframeEffect).target === element),
        ...(element?.getAnimations() ?? []),
      ]),
    ]);
};

const POP = [
  { what: 'opacity', duration: 120, easing: '--ease-out' },
  { what: 'transform', duration: 440, easing: '--ease-pop' },
];

describe('a toggle’s tap', () => {
  it('pops a chip’s check in as a press ticks it, its fill coming in quickly', async () => {
    await withMotion();
    show(chips());
    const people = page.getByRole('button', { name: 'People' });

    await userEvent.click(people);

    const chip = people.element();
    expect(changes(chip.querySelector('svg'))).toEqual(POP);
    // Each side's border colour, and its press's own scale may still be settling beside them.
    expect(changes(chip).map(({ what }) => what)).toEqual(
      expect.arrayContaining(['background-color', 'border-top-color', 'color']),
    );
  });

  it('shows a chip ticked as it’s drawn still, and one tapped off plain at once', async () => {
    await withMotion();
    show(chips());
    const mission = page.getByRole('button', { name: 'Mission' }).element();
    expect(mission.getAttribute('aria-pressed')).toBe('true');
    expect(changes(mission.querySelector('svg'))).toEqual([]);
    expect(getComputedStyle(mission.querySelector('svg') ?? mission).opacity).toBe('1');

    await userEvent.click(mission);

    expect(changes(mission.querySelector('svg'))).toEqual([]);
    // Its press's own scale may still be settling (Firefox in CI: 92ms left), but no colour.
    expect(changes(mission).filter(({ what }) => what !== 'transform')).toEqual([]);
    expect(getComputedStyle(mission.querySelector('svg') ?? mission).opacity).toBe('0');
  });

  it('keeps a chip as wide ticked as not, its words in the middle while it’s off', async () => {
    show(chips());
    const people = page.getByRole('button', { name: 'People' }).element();
    const words = () => {
      const range = document.createRange();
      range.selectNodeContents(people.lastChild ?? people);
      return range.getBoundingClientRect();
    };
    const off = people.getBoundingClientRect();
    const middle = words().left + words().width / 2;
    expect(middle).toBeCloseTo(off.left + off.width / 2, 0);

    await userEvent.click(people);

    expect(people.getBoundingClientRect().width).toBeCloseTo(off.width, 1);
  });

  it('pops a tick pill’s check in as it’s ticked, and leaves one drawn so still', async () => {
    await withMotion();
    let ticked = ['white'];
    const pills = () =>
      createElement(TickPills, {
        choices: [
          { id: 'hispanic', words: 'Hispanic or Latino' },
          { id: 'white', words: 'White' },
        ],
        labelledBy: 'nothing',
        ticked,
        onToggle: (id: string) => {
          ticked = ticked.includes(id) ? ticked.filter((each) => each !== id) : [...ticked, id];
          flushSync(() => {
            root?.render(pills());
          });
        },
      });
    const host = show(pills());
    const white = page.getByRole('button', { name: /White/u }).element();
    expect(changes(white.querySelector('svg'))).toEqual([]);
    const startedOn = keepChanges(host);

    await userEvent.click(page.getByRole('button', { name: /Hispanic or Latino/u }));

    const hispanic = page.getByRole('button', { name: /Hispanic or Latino/u }).element();
    expect(startedOn(hispanic.querySelector('svg'))).toEqual(POP);
    expect(startedOn(hispanic).map(({ what }) => what)).toEqual(
      expect.arrayContaining(['background-color', 'color']),
    );
  });

  it('edges a chip and a pill not ticked at 3:1 on the card and the panel, in both themes', () => {
    const pills = createElement(TickPills, {
      choices: [
        { id: 'hispanic', words: 'Hispanic or Latino' },
        { id: 'white', words: 'White' },
      ],
      labelledBy: 'nothing',
      ticked: ['white'],
      onToggle: () => undefined,
    });
    show(createElement(Fragment, null, chips(), pills));
    const host = document.body.firstElementChild;
    if (!(host instanceof HTMLElement)) throw new Error('Nothing is shown.');
    const off = [
      page.getByRole('button', { name: 'People' }).element(),
      page.getByRole('button', { name: /Hispanic or Latino/u }).element(),
    ];

    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset['theme'] = theme;
      for (const ground of ['--attention', '--panel']) {
        host.style.background = `var(${ground})`;
        // The card is marked by its ground, which in dark gives what's on it its edges.
        if (ground === '--attention') host.dataset['ground'] = 'attention';
        else delete host.dataset['ground'];
        const behind = getComputedStyle(host).backgroundColor;
        for (const each of off) {
          const { borderTopColor: edge, backgroundColor: fill } = getComputedStyle(each);
          const where = `${each.textContent}, ${theme}, on ${ground}`;
          expect(contrast(edge, behind), where).toBeGreaterThanOrEqual(3);
          expect(contrast(edge, fill), where).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });
});
