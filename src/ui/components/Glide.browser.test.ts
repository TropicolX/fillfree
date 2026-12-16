import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { GlideScope, useGlide } from './Glide';

/* What a press changes moves from where it was (DESIGN.md section 5.4). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** A list of rows in a scope, each 40px tall, and a way to show it with other rows. */
function list() {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  /** Shows `rows`, then lets the showing's glide run, as it does before the page is drawn. */
  const show = async (rows: readonly string[], ready = true) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready,
          children: createElement(
            Fragment,
            null,
            rows.map((row) =>
              createElement(
                'p',
                { key: row, 'data-glide': true, style: { height: '40px', margin: 0 } },
                row,
              ),
            ),
            createElement('p', { key: 'after', 'data-glide': true, 'data-after': true }, 'After'),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  const row = (name: string) =>
    [...host.querySelectorAll('p')].find((each) => each.textContent === name);
  return { host, show, row };
}

const press = () => {
  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
};

/** The first frame of each animation running on `element`, as the browser gives it: words. */
const starts = (element: Element | undefined) =>
  (element?.getAnimations() ?? []).map((animation) => {
    const [first] = (animation.effect as KeyframeEffect).getKeyframes();
    return { transform: first?.['transform'], opacity: first?.['opacity'] };
  });

it('glides what a press moved from where it was, and fades up what it added', async () => {
  await withMotion();
  const { show, row } = list();
  await show(['One', 'Two']);

  press();
  await show(['New', 'One', 'Two']);

  expect(starts(row('One'))).toEqual([{ transform: 'translate(0px, -40px)', opacity: undefined }]);
  expect(starts(row('After'))).toEqual([
    { transform: 'translate(0px, -40px)', opacity: undefined },
  ]);
  expect(starts(row('New'))).toEqual([{ transform: 'translateY(4px)', opacity: '0' }]);
});

/** Rows that glide after their own changes, as a part of a page does. */
function Rows({ rows }: { rows: readonly string[] }) {
  useGlide();
  return createElement(
    Fragment,
    null,
    rows.map((row) =>
      createElement(
        'p',
        { key: row, 'data-glide': true, style: { height: '40px', margin: 0 } },
        row,
      ),
    ),
  );
}

/** Rows alone in a scope, gliding after their own changes. */
function rowsAlone() {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const show = async (rows: readonly string[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, { ready: true, children: createElement(Rows, { rows }) }),
      );
    });
    await Promise.resolve();
  };
  const row = (name: string) =>
    [...host.querySelectorAll('p')].find((each) => each.textContent === name);
  return { show, row };
}

it('glides once where a part and its scope both show the change', async () => {
  await withMotion();
  const { show, row } = rowsAlone();
  await show(['One']);

  press();
  await show(['New', 'One']);

  expect(starts(row('One'))).toEqual([{ transform: 'translate(0px, -40px)', opacity: undefined }]);
});

/** How long each animation running on `element` waits before it starts. */
const delays = (element: Element | undefined) =>
  (element?.getAnimations() ?? []).map((animation) => animation.effect?.getTiming().delay);

it('fades up what it added once what moved has made its room', async () => {
  await withMotion();
  const { show, row } = list();
  await show(['One']);

  press();
  await show(['New', 'One']);

  expect(delays(row('New'))).toEqual([120]);
  expect(delays(row('One'))).toEqual([0]);
});

it('fades up at once what it added where nothing had to move', async () => {
  await withMotion();
  const { show, row } = rowsAlone();
  await show(['One']);

  press();
  await show(['One', 'New']);

  expect(delays(row('New'))).toEqual([0]);
});

/** Waits for the browser to draw twice, as it does when a scope that grew is read again. */
const twoFrames = () =>
  new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(done));
  });

it('keeps its glides going as the page shows again with nothing moved', async () => {
  await withMotion();
  const { show, row } = list();
  await show(['One']);
  press();
  await show(['New', 'One']);
  const [moving] = row('One')?.getAnimations() ?? [];
  const [fading] = row('New')?.getAnimations() ?? [];

  await twoFrames();
  await show(['New', 'One']);

  expect(row('One')?.getAnimations()).toHaveLength(1);
  expect(row('One')?.getAnimations()[0]).toBe(moving);
  expect(row('New')?.getAnimations()).toHaveLength(1);
  expect(row('New')?.getAnimations()[0]).toBe(fading);
});

/** How far down the first frame of the animation running on `element` has it. */
const down = (element: Element | undefined) =>
  Number(
    /translate(?:Y)?\((?:0px, )?(-?[\d.]+)px\)/u.exec(String(starts(element)[0]?.transform))?.[1],
  );

it('glides a part moved again from where it’s drawn, faded in as far as it is', async () => {
  await withMotion();
  const { show, row } = list();
  await show(['One']);
  press();
  await show(['New', 'One']);
  const hold = (element: Element | undefined, time: number) => {
    for (const animation of element?.getAnimations() ?? []) {
      animation.pause();
      animation.currentTime = time;
    }
  };
  // One halfway from 40px up; New 30ms into its fade, after its 120ms wait.
  hold(row('One'), 100);
  hold(row('New'), 150);

  await show(['Newer', 'New', 'One']);

  expect(down(row('One'))).toBeCloseTo(-60, 0);
  expect(down(row('New'))).toBeGreaterThan(-40);
  expect(down(row('New'))).toBeLessThan(-36);
  const opacity = Number(starts(row('New'))[0]?.opacity);
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThan(1);
});

it('takes what shows in a part’s place under its name as that part, waiting for room it needs', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  /** A row named "one", or in its place a taller form with its name, as a step and its edit. */
  const show = async (editing: boolean) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: createElement(
            Fragment,
            null,
            editing
              ? createElement('form', {
                  key: 'edit',
                  'data-glide': 'one',
                  style: { height: '80px' },
                })
              : createElement(
                  'p',
                  { key: 'row', 'data-glide': 'one', style: { height: '40px', margin: 0 } },
                  'One',
                ),
            createElement('p', { key: 'after', 'data-glide': true }, 'After'),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  await show(false);

  const after = () => [...host.querySelectorAll('p')].find((each) => each.textContent === 'After');

  press();
  await show(true);

  // Taller, it fades in where it is once what's under it has moved out of its way.
  const form = host.querySelector('form') ?? undefined;
  expect(starts(form)).toEqual([{ transform: undefined, opacity: '0' }]);
  expect(delays(form)).toEqual([120]);
  expect(starts(after())).toEqual([{ transform: 'translate(0px, -40px)', opacity: undefined }]);

  for (const animation of document.getAnimations()) animation.finish();
  await show(false);

  // Shorter, it's there at once: nothing has to move out of its way.
  const row = [...host.querySelectorAll('p')].find((each) => each.textContent === 'One');
  expect(starts(row)).toEqual([]);
  expect(starts(after())).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
});

it('closes up behind a row that leaves', async () => {
  await withMotion();
  const { show, row } = list();
  await show(['One', 'Two', 'Three']);

  press();
  await show(['One', 'Three']);

  expect(starts(row('One'))).toEqual([]);
  expect(starts(row('Three'))).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
});

it('moves nothing with reduced motion, and fades in what was added', async () => {
  const { show, row } = list();
  await show(['One']);

  press();
  await show(['New', 'One']);

  expect(starts(row('One'))).toEqual([]);
  expect(starts(row('New'))).toEqual([{ transform: undefined, opacity: '0' }]);
  expect(delays(row('New'))).toEqual([0]);
});

it('moves nothing as the page reads what it shows', async () => {
  await withMotion();
  const { show, row } = list();
  await show([], false);

  press();
  await show(['One', 'Two']);

  expect(starts(row('One'))).toEqual([]);
  expect(starts(row('After'))).toEqual([]);
});

it('moves nothing that changes long after a press', async () => {
  await withMotion();
  const { show, row } = list();
  await show(['One']);

  press();
  await new Promise((done) => setTimeout(done, 2100));
  await show(['New', 'One']);

  expect(starts(row('One'))).toEqual([]);
  expect(starts(row('New'))).toEqual([]);
});
