import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { cdp, page, server } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { Checkbox, Radio, RadioGroup, Switch } from './Choice';

/*
 * A box ticked by the person draws its tick (DESIGN.md section 6, "Checkboxes, radios and
 * switches"): the check goes along its stroke from its short arm to its long one as the fill
 * lands, a box ticked as it opens is drawn whole, and an untick clears at once.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function draw(ticked: boolean) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(Checkbox, { defaultSelected: ticked, children: 'Send references' }));
  });
  // The check's stroke is drawn on the svg, and its path takes it from there.
  const check = host.querySelector('svg');
  if (check === null) throw new Error('no check');
  return check;
}

/** How much of the check is still to draw, 1 for none of it, 0 for all. */
const toDraw = (check: Element) => Number.parseFloat(getComputedStyle(check).strokeDashoffset);
const box = () => page.getByRole('checkbox', { name: 'Send references' });
/** A press on the row's words, as the input itself is hidden under them. */
const press = () => page.getByText('Send references', { exact: true }).click();

describe('a checkbox’s tick', () => {
  it('ticked by the person, draws from its short arm to its long one as the fill lands', async () => {
    await withMotion();
    const check = draw(false);
    expect(toDraw(check)).toBe(1);

    await press();
    await expect.element(box()).toBeChecked();
    // Drawn over a moment, once the fill is in: not there at once, all there after.
    const style = getComputedStyle(check);
    expect(style.transitionProperty).toBe('stroke-dashoffset');
    expect(style.transitionDuration).toBe('0.24s');
    expect(style.transitionDelay).toBe('0.12s');
    expect(toDraw(check)).toBeGreaterThan(0);
    await Promise.all(check.getAnimations().map(({ finished }) => finished));
    expect(toDraw(check)).toBe(0);
  });

  it('ticked as it opens, is drawn whole, and unticked, clears at once', async () => {
    await withMotion();
    const check = draw(true);
    expect(toDraw(check)).toBe(0);
    expect(check.getAnimations()).toHaveLength(0);

    await press();
    await expect.element(box()).not.toBeChecked();
    expect(toDraw(check)).toBe(1);
    expect(check.getAnimations()).toHaveLength(0);
  });

  it('with reduced motion, is whole as it’s ticked, and only fades in', async () => {
    const check = draw(false);
    await press();
    await expect.element(box()).toBeChecked();
    expect(toDraw(check)).toBe(0);
    expect(getComputedStyle(check).transitionProperty).toBe('opacity');
  });
});

describe('a choice where the system forces its colours', () => {
  // Chromium alone can be asked for them.
  it.runIf(server.browser === 'chromium')('still shows what’s on', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const radios = ['ferry', 'barge'].map((value) =>
      createElement(Radio, { key: value, value, children: value }),
    );
    flushSync(() => {
      root?.render(
        createElement('div', null, [
          createElement(Checkbox, { key: 'box', defaultSelected: true, children: 'References' }),
          createElement(RadioGroup, {
            key: 'radio',
            label: 'Which?',
            defaultValue: 'ferry',
            children: radios,
          }),
          createElement(Switch, { key: 'on', defaultSelected: true, children: 'On' }),
          createElement(Switch, { key: 'off', children: 'Off' }),
          createElement(Switch, { key: 'not', isDisabled: true, children: 'Not now' }),
        ]),
      );
    });
    const check = host.querySelector('svg');
    const [ferry, barge] = host.querySelectorAll('[role="radiogroup"] [aria-hidden="true"]');
    const tracks = [...host.querySelectorAll('[aria-hidden="true"]:has(> span)')];
    if (!check?.parentElement || !ferry || !barge || tracks.length !== 3) {
      throw new Error('Not all drawn');
    }
    const box = check.parentElement;
    const ground = (of: Element) => getComputedStyle(of).backgroundColor;
    // A radio's dot is all border, as no background is kept.
    const dot = (of: Element) => getComputedStyle(of, '::after');
    const ink = (of: Element) => dot(of).borderTopColor;
    const thumb = (track: Element) => ground(track.children[0] ?? track);
    const edge = (track: Element) => Number.parseFloat(getComputedStyle(track).borderTopWidth);
    const where = () =>
      tracks.map((track) => {
        const [around, inside] = [track, track.children[0] ?? track].map((each) =>
          each.getBoundingClientRect(),
        );
        return around && inside
          ? [inside.left - around.left, inside.top - around.top, around.width]
          : [];
      });
    // As ours are: white on the fill, and no edge to a switch.
    expect(getComputedStyle(check).stroke).toBe('rgb(255, 255, 255)');
    expect(ink(ferry)).toBe('rgb(255, 255, 255)');
    expect(Number.parseFloat(dot(ferry).borderTopWidth)).toBeGreaterThan(0);
    expect(tracks.map(edge)).toEqual([0, 0, 0]);
    const before = where();

    // Set all together, so what the other tests run with is kept.
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const forced = (value: 'active' | 'none') =>
      cdp().send('Emulation.setEmulatedMedia', {
        features: [
          { name: 'forced-colors', value },
          { name: 'prefers-reduced-motion', value: isStill ? 'reduce' : 'no-preference' },
          { name: 'prefers-color-scheme', value: 'light' },
        ],
      });
    await forced('active');
    try {
      expect(getComputedStyle(check).stroke).not.toBe(ground(box));
      expect(ink(ferry)).not.toBe(ground(ferry));
      for (const track of tracks) {
        expect(edge(track)).toBeGreaterThan(0);
        expect(thumb(track)).not.toBe(ground(track));
      }
      // On is filled, off isn't, and one that can't be used is in the system's own grey.
      const [on, off, not] = tracks;
      if (!on || !off || !not) throw new Error('No switch');
      expect(ground(on)).not.toBe(ground(off));
      expect(thumb(not)).not.toBe(thumb(off));
      expect(getComputedStyle(not).color).toBe(thumb(not));
      // Nothing has moved, but for the half a pixel an edge is rounded by.
      const moved = where().flatMap((now, at) =>
        now.map((each, side) => Math.abs(each - (before[at]?.[side] ?? NaN))),
      );
      expect(Math.max(...moved)).toBeLessThan(0.6);
    } finally {
      await forced('none');
    }
  });
});
