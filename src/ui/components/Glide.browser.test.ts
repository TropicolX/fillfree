import { createElement, Fragment, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { GlideScope, land, landOnceIn, useGlide } from './Glide';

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

it('fades up from part of the way what it added where a part gone was, so no frame shows neither', async () => {
  await withMotion();
  const { show, row } = list();
  await show(['Gone']);

  press();
  await show(['New']);

  expect(starts(row('New'))).toEqual([{ transform: 'translateY(4px)', opacity: '0.4' }]);
  expect(delays(row('New'))).toEqual([0]);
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
  // One partway from 40px up, well short of its place; New 30ms into its fade, after its wait.
  hold(row('One'), 20);
  hold(row('New'), 150);
  const drawn = new DOMMatrix(getComputedStyle(row('One') ?? document.body).transform).m42;
  expect(drawn).toBeLessThan(-10);

  await show(['Newer', 'New', 'One']);

  // From where it's drawn, 40px further from its new place.
  expect(down(row('One'))).toBeCloseTo(drawn - 40, 0);
  expect(down(row('New'))).toBeGreaterThan(-40);
  expect(down(row('New'))).toBeLessThan(-36);
  const opacity = Number(starts(row('New'))[0]?.opacity);
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThan(1);
});

it('takes what shows in a part’s place under its name as that part, there at once and opening with what makes its room', async () => {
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

  // Taller, it's there at once, neither moved nor faded, over what moves down out of its way until
  // it has: nothing shows where the row was while it waits.
  const form = host.querySelector('form') ?? undefined;
  expect(starts(form)).toEqual([{ transform: undefined, opacity: undefined }]);
  expect(layers(form)).toEqual(['1']);
  expect(delays(form)).toEqual([0]);
  expect(starts(after())).toEqual([{ transform: 'translate(0px, -40px)', opacity: undefined }]);
  expect(layers(after())).toEqual([undefined]);
  // It opens from the row's height to its own as what's under it moves down, at its pace: its
  // foot, cut by the 40px it grew, comes down with them, so it covers none of them on the way.
  const [opening] = form?.getAnimations() ?? [];
  const [moving] = after()?.getAnimations() ?? [];
  const frames = (opening?.effect as KeyframeEffect | undefined)?.getKeyframes() ?? [];
  expect(frames.map((frame) => frame['clipPath'])).toEqual([
    'inset(-4px -4px 40px)',
    'inset(-4px -4px 0px)',
  ]);
  const timing = (animation: Animation | undefined) => {
    const { duration, easing } = animation?.effect?.getTiming() ?? {};
    return { duration, easing };
  };
  expect(timing(opening)).toEqual(timing(moving));
  for (const animation of document.getAnimations()) {
    animation.pause();
    animation.currentTime = Number(timing(moving).duration) / 2;
  }
  const cut = /inset\(-4px -4px ([\d.]+)px\)/u.exec(
    getComputedStyle(form ?? document.body).clipPath,
  );
  const foot = (form?.getBoundingClientRect().bottom ?? 0) - Number(cut?.[1]);
  expect(foot).toBeCloseTo(after()?.getBoundingClientRect().top ?? 0, 0);

  for (const animation of document.getAnimations()) animation.finish();
  await show(false);

  // Shorter, it's there at once: nothing has to move out of its way.
  const row = [...host.querySelectorAll('p')].find((each) => each.textContent === 'One');
  expect(starts(row)).toEqual([]);
  expect(starts(after())).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
});

/** The easing of each animation running on `element`, as a token of the page's (DESIGN 5.4). */
const easings = (element: Element | undefined) => {
  const tokens = getComputedStyle(document.documentElement);
  return (element?.getAnimations() ?? []).map((animation) => {
    const easing = animation.effect?.getTiming().easing;
    return ['--ease-out', '--ease-in-out'].find(
      (token) => tokens.getPropertyValue(token).trim() === easing,
    );
  });
};

/** A list marked to open, in a scope, with a part under it; each row 40px tall. */
function opening() {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const show = async (rows: readonly string[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: createElement(
            Fragment,
            null,
            rows.length > 0 &&
              createElement(
                'ul',
                { 'data-glide': true, 'data-opens': true, style: { margin: 0, padding: 0 } },
                rows.map((row) =>
                  createElement(
                    'li',
                    { key: row, 'data-glide': true, style: { height: '40px', display: 'block' } },
                    row,
                  ),
                ),
              ),
            createElement('p', { 'data-glide': true, style: { margin: 0 } }, 'After'),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  const part = (selector: string, words = '') =>
    [...host.querySelectorAll(selector)].find((each) => each.textContent.startsWith(words));
  return { show, part };
}

/** How much of a part's foot each animation on it cuts off at first, and how long it takes. */
const cuts = (element: Element | undefined) =>
  (element?.getAnimations() ?? []).map((animation) => {
    const [first] = (animation.effect as KeyframeEffect).getKeyframes();
    const foot = String(first?.['clipPath']).split(' ')[2];
    return { foot: foot?.replace(')', ''), takes: animation.effect?.getTiming().duration };
  });

it('opens a list shown whole down to its foot, its new rows there at once, with what’s under it', async () => {
  await withMotion();
  const { show, part } = opening();
  await show(['One', 'Two']);

  press();
  await show(['One', 'Two', 'Three', 'Four', 'Five']);

  expect(cuts(part('ul'))).toEqual([{ foot: '120px', takes: 200 }]);
  for (const row of ['One', 'Two', 'Three', 'Four', 'Five']) {
    expect(starts(part('li', row))).toEqual([]);
  }
  // Its foot goes down at the pace of what's under it, so neither covers the other.
  expect(starts(part('p'))).toEqual([{ transform: 'translate(0px, -120px)', opacity: undefined }]);
  expect(part('p')?.getAnimations()[0]?.effect?.getTiming().easing).toBe(
    part('ul')?.getAnimations()[0]?.effect?.getTiming().easing,
  );
});

it('opens a part that’s new from nothing, where it’s marked to', async () => {
  await withMotion();
  const { show, part } = opening();
  await show([]);

  press();
  await show(['One', 'Two']);

  expect(cuts(part('ul'))).toEqual([{ foot: '80px', takes: 200 }]);
  expect(starts(part('li', 'One'))).toEqual([]);
});

it('fades up a row new over the ones a list had, though the list opens', async () => {
  await withMotion();
  const { show, part } = opening();
  await show(['One', 'Two']);

  press();
  await show(['New', 'One', 'Two']);

  expect(starts(part('li', 'New'))).toEqual([{ transform: 'translateY(4px)', opacity: '0' }]);
  expect(delays(part('li', 'New'))).toEqual([120]);
  expect(starts(part('li', 'One'))).toEqual([
    { transform: 'translate(0px, -40px)', opacity: undefined },
  ]);
});

it('opens on from where a list’s foot is drawn, and shows it whole at once as it’s made shorter', async () => {
  await withMotion();
  const { show, part } = opening();
  await show(['One']);
  press();
  await show(['One', 'Two', 'Three']);
  // Half of the 80px it opens by, by the clock of its own easing.
  const [going] = part('ul')?.getAnimations() ?? [];
  going?.pause();
  if (going) going.currentTime = 60;
  const list = part('ul');
  if (!list) throw new Error('no list');
  const cut = Number.parseFloat(getComputedStyle(list).clipPath.split(' ')[2] ?? '');
  expect(cut).toBeGreaterThan(5);
  expect(cut).toBeLessThan(75);

  press();
  await show(['One', 'Two', 'Three', 'Four']);
  expect(cuts(part('ul'))).toHaveLength(1);
  expect(Number.parseFloat(cuts(part('ul'))[0]?.foot ?? '')).toBeCloseTo(cut + 40, 0);

  press();
  await show(['One']);
  expect(cuts(part('ul'))).toEqual([]);
});

it('gives up the height it kept once a list closed on its way open has moved what’s under it back', async () => {
  await withMotion();
  const { show, part } = opening();
  await show(['One']);
  const scope = part('ul')?.closest('[data-glide-scope]');
  if (!(scope instanceof HTMLElement)) throw new Error('no scope');
  press();
  await show(['One', 'Two', 'Three']);
  press();
  await show(['One']);

  // Shorter now, it's as tall as it was while what's under the list moves up.
  expect(scope.style.minHeight).not.toBe('');
  expect(starts(part('p'))).toHaveLength(1);
  for (const each of scope.getAnimations({ subtree: true })) each.finish();
  await expect.poll(() => scope.style.minHeight).toBe('');
});

it('waits for a part going across a new one’s place, though it’s marked to open', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const show = async (rows: readonly string[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: rows.map((row) =>
            createElement(
              'p',
              {
                key: row,
                'data-glide': true,
                'data-opens': true,
                style: { height: '40px', margin: 0 },
              },
              row,
            ),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  const row = (name: string) =>
    [...host.querySelectorAll('p')].find((each) => each.textContent === name);
  await show(['Words']);

  press();
  await show(['Sentences', 'Spelling', 'Words']);

  // "Words" goes from the first place to the third, over the second.
  expect(cuts(row('Sentences'))).toEqual([{ foot: '40px', takes: 200 }]);
  expect(starts(row('Spelling'))).toEqual([{ transform: 'translateY(4px)', opacity: '0' }]);
  expect(delays(row('Spelling'))).toEqual([120]);
});

it('opens a part in the place of one read a hair off it, as under a glide still going', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  // What's over them grows by less than can be seen, so "Words" was a hair over where the new one is.
  const show = async (over: number, rows: readonly string[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: createElement(
            Fragment,
            null,
            createElement('div', { style: { height: `${String(over)}px` } }),
            rows.map((row) =>
              createElement(
                'p',
                {
                  key: row,
                  'data-glide': true,
                  'data-opens': true,
                  style: { height: '40px', margin: 0 },
                },
                row,
              ),
            ),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  await show(40, ['Words']);

  press();
  await show(40.25, ['Sentences', 'Words']);

  const first = host.querySelector('p') ?? undefined;
  expect(first?.textContent).toBe('Sentences');
  expect(cuts(first)).toEqual([{ foot: '40px', takes: 200 }]);
});

it('doesn’t wait for a part that only comes as far as the new one’s edge, read a hair past it', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  // "Low" moves up, from where its foot was a hair past the head of what's new under it.
  const show = async (space: number, low: number, rows: readonly string[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: createElement(
            'div',
            { style: { position: 'relative', height: '200px' } },
            createElement(
              'p',
              {
                key: 'low',
                'data-glide': true,
                style: {
                  position: 'absolute',
                  top: `${String(space)}px`,
                  height: '40px',
                  margin: 0,
                },
              },
              'Low',
            ),
            rows.map((row) =>
              createElement(
                'p',
                {
                  key: row,
                  'data-glide': true,
                  style: {
                    position: 'absolute',
                    top: `${String(low)}px`,
                    height: '40px',
                    margin: 0,
                  },
                },
                row,
              ),
            ),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  await show(40.25, 80, []);

  press();
  await show(0, 80, ['New']);

  const [low, added] = host.querySelectorAll('p');
  expect(starts(low)).toEqual([{ transform: 'translate(0px, 40.25px)', opacity: undefined }]);
  expect(delays(added)).toEqual([0]);
});

it('opens a part in one that has moved since, by where that one is and not where it was drawn', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const row = (words: string, height = 40) =>
    createElement(
      'p',
      {
        key: words,
        'data-glide': true,
        'data-opens': true,
        style: { height: `${String(height)}px`, margin: 0 },
      },
      words,
    );
  const show = async (first: number, rows: readonly string[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: createElement(
            Fragment,
            null,
            createElement('section', { 'data-glide': true }, row('Over', first)),
            createElement(
              'section',
              { 'data-glide': true },
              rows.map((each) => row(each)),
            ),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  const part = (words: string) =>
    [...host.querySelectorAll('p')].find((each) => each.textContent === words);
  await show(40, ['Two']);

  // Shown again as it's on its way down, and it gets there.
  press();
  await show(140, ['Two']);
  await show(140, ['Two']);
  const second = host.querySelectorAll('section')[1];
  expect(starts(second)).toEqual([{ transform: 'translate(0px, -100px)', opacity: undefined }]);
  for (const each of host.getAnimations({ subtree: true })) each.finish();

  press();
  await show(140, ['One', 'Two']);
  expect(cuts(part('One')).map(({ foot }) => foot)).toEqual(['40px']);
  expect(starts(part('Two'))).toEqual([{ transform: 'translate(0px, -40px)', opacity: undefined }]);
});

it('opens nothing with reduced motion: what’s new only fades in', async () => {
  const { show, part } = opening();
  await show(['One']);

  press();
  await show(['One', 'Two']);

  expect(cuts(part('ul'))).toEqual([]);
  expect(starts(part('li', 'Two'))).toEqual([{ transform: undefined, opacity: '0' }]);
});

it('closes up behind a row that leaves, fast at first, so no room shows empty', async () => {
  await withMotion();
  const { show, row } = list();
  await show(['One', 'Two', 'Three']);

  press();
  await show(['One', 'Three']);

  expect(starts(row('One'))).toEqual([]);
  expect(starts(row('Three'))).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
  expect(easings(row('Three'))).toEqual(['--ease-out']);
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

it('moves nothing as it’s shown again after it was hidden, and glides the next change', async () => {
  await withMotion();
  const { host, show, row } = list();
  await show(['One', 'Two']);
  // Hidden while the page shows something else, and drawn again meanwhile.
  host.hidden = true;
  await show(['One', 'Two']);
  await twoFrames();

  press();
  host.hidden = false;
  await show(['One', 'Two']);

  expect(starts(row('Two'))).toEqual([]);
  expect(starts(row('After'))).toEqual([]);

  press();
  await show(['New', 'One', 'Two']);

  expect(starts(row('Two'))).toEqual([{ transform: 'translate(0px, -40px)', opacity: undefined }]);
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

it('moves what a press asked for as the press’s own, however long after, and marks it once it’s in', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  function Rows() {
    const [rows, setRows] = useState(['One']);
    const arrives = useGlide();
    const comes = () => {
      arrives();
      setRows(['New', ...rows]);
    };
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
      createElement('button', { onClick: comes }),
    );
  }
  flushSync(() => {
    shown.render(createElement(GlideScope, { ready: true, children: createElement(Rows) }));
  });
  await Promise.resolve();
  const row = (name: string) =>
    [...host.querySelectorAll('p')].find((each) => each.textContent === name);

  press();
  await new Promise((done) => setTimeout(done, 2100));
  // Its answer, not a press: a click alone is none.
  host.querySelector('button')?.click();
  await Promise.resolve();
  const added = row('New');
  if (!added) throw new Error('no row');
  void landOnceIn(added);
  await twoFrames();

  expect(starts(row('One'))).toEqual([{ transform: 'translate(0px, -40px)', opacity: undefined }]);
  expect(starts(added)).toEqual([{ transform: 'translateY(4px)', opacity: '0' }]);
  expect(added.hasAttribute('data-landed')).toBe(false);
  for (const each of added.getAnimations()) each.finish();
  await expect.poll(() => added.hasAttribute('data-landed')).toBe(true);
});

/**
 * Rows placed by hand in a list in a scope, as a long list draws them, each fading out where it was
 * as it goes, with a mark inside it that is a part too.
 */
function placed(side: 'top' | 'left' = 'top') {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const show = async (rows: readonly string[], of: readonly unknown[] = [rows]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          of,
          children: createElement(
            'ol',
            { style: { position: 'relative', height: '400px', margin: 0, padding: 0 } },
            rows.map((row, at) =>
              createElement(
                'li',
                {
                  key: row,
                  'data-glide': true,
                  'data-fades-out': true,
                  style: {
                    position: 'absolute',
                    ...(side === 'top' ? { insetInline: 0 } : { top: 0, width: '40px' }),
                    [side]: `${String(at * 40)}px`,
                    height: '40px',
                  },
                },
                createElement('b', { 'data-glide': true }, row),
              ),
            ),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  const row = (name: string) =>
    [...host.querySelectorAll('li')].find((each) => each.textContent === name);
  return { host, show, row };
}

it('fades out a part gone where it was, under the ones coming over it and out of reach', async () => {
  await withMotion();
  const { host, show, row } = placed();
  await show(['One', 'Two', 'Three']);
  const was = row('Two')?.getBoundingClientRect();

  press();
  await show(['One', 'Three']);

  const out = row('Two');
  expect(out?.getAnimations().map((each) => each.effect?.getTiming().duration)).toEqual([120]);
  expect(starts(out)).toEqual([{ transform: undefined, opacity: '1' }]);
  const { left, top, width, height } = out?.getBoundingClientRect() ?? new DOMRect();
  expect([left, top, width, height]).toEqual([was?.left, was?.top, was?.width, was?.height]);
  // Drawn before the rows that stay, so they pass over it.
  expect(host.querySelector('li')).toBe(out);
  expect(out?.inert).toBe(true);
  expect(out?.getAttribute('aria-hidden')).toBe('true');
  // Three has its way at once.
  expect(delays(row('Three'))).toEqual([0]);

  // A change while it's going leaves it going, and it goes for good.
  await show(['One']);
  expect(row('Two')?.getAnimations()).toHaveLength(1);
  await expect.poll(() => row('Two')).toBeUndefined();
  await expect.poll(() => row('Three')).toBeUndefined();
  expect(row('One')?.isConnected).toBe(true);
});

it('leaves a part that’s only hidden to the page, and fades it in as it’s shown again', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const show = async (figures: 'drawn' | 'hidden' | 'gone') => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: [
            createElement('p', { key: 'one', 'data-glide': true }, 'One'),
            figures !== 'gone' &&
              createElement(
                'p',
                {
                  key: 'figures',
                  'data-glide': true,
                  'data-fades-out': true,
                  style: { display: figures === 'hidden' ? 'none' : 'block' },
                },
                'Figures',
              ),
          ],
        }),
      );
    });
    await Promise.resolve();
  };
  await show('drawn');
  const figures = host.querySelectorAll('p')[1];

  // Hidden, as a list too narrow for it does, it's still the page's.
  press();
  await show('hidden');
  expect(figures?.getAnimations()).toEqual([]);
  expect(figures?.inert).toBe(false);
  expect(host.querySelectorAll('p')[1]).toBe(figures);

  press();
  await show('drawn');
  expect(starts(figures)).toEqual([{ transform: 'translateY(4px)', opacity: '0' }]);
  for (const each of document.getAnimations()) each.finish();

  // And it's the page's to take away.
  press();
  await show('gone');
  expect(starts(figures)).toEqual([{ transform: undefined, opacity: '1' }]);
  await expect.poll(() => host.textContent).toBe('One');
});

it('drops a part gone at once where another takes its place, so their words never mix', async () => {
  await withMotion();
  const { show, row } = placed();
  await show(['One', 'Two', 'Three']);

  press();
  await show(['One', 'New']);

  // New where Two was, from part of the way; Three, under them, fades where it was.
  expect(starts(row('New'))).toEqual([{ transform: 'translateY(4px)', opacity: '0.4' }]);
  expect(row('Two')).toBeUndefined();
  expect(starts(row('Three'))).toEqual([{ transform: undefined, opacity: '1' }]);
});

it('fades out a part gone though what comes there is in a part still on its way', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  /** A group over another, and the second with a row of the first's once that has gone. */
  const show = async (carriedOn: boolean) => {
    const row = (name: string) =>
      createElement(
        'p',
        { key: name, 'data-glide': true, style: { height: '40px', margin: 0 } },
        name,
      );
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: createElement(
            'div',
            { style: { position: 'relative' } },
            !carriedOn &&
              createElement(
                'section',
                { key: 'first', 'data-glide': true, 'data-fades-out': true },
                row('Asks'),
              ),
            createElement(
              'section',
              { key: 'second', 'data-glide': true },
              carriedOn && row('Waits'),
              row('Next'),
            ),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  await show(false);

  press();
  await show(true);

  const [first, second] = host.querySelectorAll('section');
  expect(first?.textContent).toBe('Asks');
  expect(starts(first)).toEqual([{ transform: undefined, opacity: '1' }]);
  expect(starts(second)).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
});

it.each(['top', 'left'] as const)(
  'fades out a part gone at its place, though it was last read on its way there, from its %s',
  async (side) => {
    await withMotion();
    const { host, show, row } = placed(side);
    const place = () =>
      (row('Two')?.getBoundingClientRect()[side] ?? NaN) -
      (host.querySelector('ol')?.getBoundingClientRect()[side] ?? NaN);
    await show(['One', 'Two', 'Three']);
    press();
    await show(['Two', 'Three']);
    const [glide] = row('Two')?.getAnimations() ?? [];
    glide?.pause();
    if (glide) glide.currentTime = 40;
    // Another change reads it part of the way from the second row's place to the first's.
    await show(['Two', 'Three', 'Four']);
    expect(place()).toBeGreaterThan(1);

    await show(['Three', 'Four']);

    expect(row('Two')?.inert).toBe(true);
    expect(place()).toBeCloseTo(0, 0);
  },
);

it('fades out a part gone where it was in what it’s in, though that’s still on its way', async () => {
  await withMotion();
  const host = document.createElement('div');
  host.style.marginTop = '100px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const row = (name: string, tag = 'li') =>
    createElement(
      tag,
      {
        key: name,
        'data-glide': true,
        'data-fades-out': true,
        style: { height: '40px', margin: 0 },
      },
      name,
    );
  /** A list under a line, with nothing round it that its rows would be placed by. */
  const show = async (line: boolean, rows: readonly string[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: createElement(
            Fragment,
            null,
            line && row('Line', 'p'),
            createElement(
              'section',
              { key: 'list', 'data-glide': true },
              createElement(
                'ol',
                { style: { margin: 0, padding: '8px 0 0 20px' } },
                rows.map((name) => row(name)),
              ),
            ),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  const called = (name: string) =>
    [...host.querySelectorAll('li')].find((each) => each.textContent === name);
  const list = () => host.querySelector('section');
  /** Where Two is in its list, wherever that's drawn. */
  const inList = () => {
    const two = called('Two')?.getBoundingClientRect() ?? new DOMRect();
    const of = list()?.getBoundingClientRect() ?? new DOMRect();
    return [two.left - of.left, two.top - of.top, two.width, two.height].map(Math.round);
  };
  await show(true, ['One', 'Two', 'Three']);
  const was = inList();
  press();
  await show(false, ['One', 'Two', 'Three']);
  expect(starts(list() ?? undefined)).toEqual([
    { transform: 'translate(0px, 40px)', opacity: undefined },
  ]);

  await show(false, ['One', 'Three']);

  expect(called('Two')?.inert).toBe(true);
  expect(inList()).toEqual(was);
  // And as the list comes to its place.
  for (const each of list()?.getAnimations() ?? []) each.finish();
  expect(called('Two')?.isConnected).toBe(true);
  expect(inList()).toEqual(was);
});

it('drops a part gone at once with reduced motion', async () => {
  const { show, row } = placed();
  await show(['One', 'Two']);

  press();
  await show(['One']);

  expect(row('Two')).toBeUndefined();
});

it('moves only with a change to what its parts are of, where it’s told that', async () => {
  await withMotion();
  const { show, row } = placed();
  const jobs = ['of these'];
  await show(['One', 'Two'], jobs);

  // More rows drawn, one of them away, as the list scrolls after a key press.
  press();
  await show(['Two', 'Three'], jobs);

  expect(starts(row('Two'))).toEqual([]);
  expect(starts(row('Three'))).toEqual([]);
  expect(row('One')).toBeUndefined();

  // And from where they are then with the next change.
  await show(['Three', 'Two'], ['of others']);

  expect(starts(row('Two'))).toEqual([{ transform: 'translate(0px, -40px)', opacity: undefined }]);
  expect(starts(row('Three'))).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
});

it('fades in a part in the place of one gone at once, though what they’re in moves', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  /** A box of one part, under a line that comes with the other. */
  const show = async (found: boolean) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: createElement(
            Fragment,
            null,
            !found && createElement('p', { style: { height: '30px', margin: 0 } }, 'Line'),
            createElement(
              'div',
              { 'data-glide': true },
              createElement(
                'p',
                { key: String(found), 'data-glide': true, style: { height: '40px', margin: 0 } },
                found ? 'Found' : 'Nothing found',
              ),
            ),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  await show(true);

  press();
  await show(false);

  const nothing = [...host.querySelectorAll('p')].find(
    (each) => each.textContent === 'Nothing found',
  );
  expect(starts(nothing?.parentElement ?? undefined)).toEqual([
    { transform: 'translate(0px, -30px)', opacity: undefined },
  ]);
  expect(starts(nothing)).toEqual([{ transform: 'translateY(4px)', opacity: '0.4' }]);
  expect(delays(nothing)).toEqual([0]);
});

it('fades up a part and what’s in it as one', async () => {
  await withMotion();
  const { show, row } = placed();
  await show(['One']);

  press();
  await show(['One', 'New']);

  expect(starts(row('New'))).toEqual([{ transform: 'translateY(4px)', opacity: '0' }]);
  expect(row('New')?.querySelector('b')?.getAnimations()).toEqual([]);
});

/** Two columns side by side in a slow scope, 200px wide, of rows named by their words. */
/** Two columns of rows in a scope. */
function board() {
  const host = document.createElement('div');
  const look = document.createElement('style');
  look.textContent = '.glide-board { display: flex; }';
  document.body.append(look, host);
  const shown = createRoot(host);
  root = shown;
  const column = (rows: readonly string[], key: string) =>
    createElement(
      'div',
      { key, style: { width: '200px', flex: 'none' } },
      rows.map((row) =>
        createElement(
          'p',
          { key: row, 'data-glide': row, style: { height: '40px', margin: 0 } },
          row,
        ),
      ),
    );
  const show = async (first: readonly string[], second: readonly string[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          pace: 'slow',
          className: 'glide-board',
          children: [column(first, 'first'), column(second, 'second')],
        }),
      );
    });
    await Promise.resolve();
  };
  const scope = () => host.querySelector<HTMLElement>('.glide-board');
  const row = (name: string) =>
    [...host.querySelectorAll('p')].find((each) => each.textContent === name);
  return { host, show, row, scope };
}

/** Ends each glide running on `element`, as if it had played to its end. */
const finish = (element: Element | undefined) => {
  for (const animation of element?.getAnimations() ?? []) animation.finish();
};

/** What the first frame of each animation running on `element` puts it over or under: words. */
const layers = (element: Element | undefined) =>
  (element?.getAnimations() ?? []).map(
    (animation) => (animation.effect as KeyframeEffect).getKeyframes()[0]?.['zIndex'],
  );

it('takes a part across to another column as a move, over the rest, slowly', async () => {
  await withMotion();
  const { show, row } = board();
  await show(['One', 'Two'], []);

  press();
  await show(['Two'], ['One']);

  // Firefox writes a translate with no move down as one number.
  const [across = 0, down = 0] = (
    String(starts(row('One'))[0]?.transform).match(/-?[\d.]+(?=px)/gu) ?? []
  ).map(Number);
  expect([across, down]).toEqual([-200, 0]);
  expect(layers(row('One'))).toEqual(['1']);
  expect(row('One')?.getAnimations()[0]?.effect?.getTiming().duration).toBe(320);
  expect(easings(row('One'))).toEqual(['--ease-in-out']);
  // The column it left closes its room as a list does.
  expect(starts(row('Two'))).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
  expect(layers(row('Two'))).toEqual([undefined]);
  expect(easings(row('Two'))).toEqual(['--ease-out']);
});

it('has a part a pointer carried and dropped in its place at once, over the parts making its room', async () => {
  await withMotion();
  const { show, row } = board();
  await show(['One', 'Two'], ['Three']);

  press();
  row('One')?.dispatchEvent(new Event('drop', { bubbles: true }));
  await show(['Two'], ['One', 'Three']);

  // Neither moved nor faded: drawn where it is from the first frame, above "Three" moving down,
  // and marked where it landed.
  expect(starts(row('One'))).toEqual([{ transform: undefined, opacity: undefined }]);
  expect(row('One')?.hasAttribute('data-landed')).toBe(true);
  expect(layers(row('One'))).toEqual(['1']);
  expect(row('One')?.getAnimations()[0]?.effect?.getTiming().duration).toBe(320);
  expect(starts(row('Three'))).toEqual([
    { transform: 'translate(0px, -40px)', opacity: undefined },
  ]);
  expect(layers(row('Three'))).toEqual([undefined]);
  expect(starts(row('Two'))).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
});

it('has a part a pointer dropped there at once with reduced motion, nothing moving', async () => {
  const { show, row } = board();
  await show(['One', 'Two'], ['Three']);

  press();
  row('One')?.dispatchEvent(new Event('drop', { bubbles: true }));
  await show(['Two'], ['One', 'Three']);

  expect(starts(row('One'))).toEqual([]);
  expect(starts(row('Three'))).toEqual([]);
  expect(row('One')?.hasAttribute('data-landed')).toBe(false);
});

it('marks a part taken across to another column where it lands, as its glide ends', async () => {
  await withMotion();
  const { show, row } = board();
  await show(['One', 'Two'], []);

  press();
  await show(['Two'], ['One']);
  expect(row('One')?.hasAttribute('data-landed')).toBe(false);
  finish(row('One'));

  await expect.poll(() => row('One')?.hasAttribute('data-landed')).toBe(true);
});

it('keeps a part’s mark as it lands again while the mark shows, and takes it off as its look ends', async () => {
  await withMotion();
  const look = document.createElement('style');
  look.textContent = `
    @keyframes zz-landed { from { opacity: 1; } to { opacity: 0; } }
    [data-landed]::after { content: ''; animation: zz-landed 300ms both; }`;
  const part = document.createElement('p');
  part.textContent = 'One';
  document.body.append(look, part);

  land(part);
  await twoFrames();
  land(part);
  await twoFrames();
  await twoFrames();
  expect(part.hasAttribute('data-landed')).toBe(true);

  await expect.poll(() => part.hasAttribute('data-landed')).toBe(false);
});

it('keeps its height while its parts glide, where it got shorter, so none is cut off', async () => {
  await withMotion();
  const { show, row, scope } = board();
  await show(['One', 'Two'], ['Three']);
  const tall = scope()?.getBoundingClientRect().height ?? 0;

  press();
  await show(['Two'], ['Three']);

  expect(scope()?.style.minHeight).toBe(`${String(tall)}px`);
  for (const animation of row('Two')?.getAnimations() ?? []) animation.finish();
  await twoFrames();
  expect(scope()?.style.minHeight).toBe('');
  expect(scope()?.getBoundingClientRect().height).toBe(tall / 2);
});

it('keeps the height it has since it was resized, not the one it had before', async () => {
  await withMotion();
  const { show, row, scope } = board();
  await show(['One', 'Two', 'Three'], ['Four']);
  // Its parts change size with no change shown, as when the window narrows.
  const three = row('Three');
  if (three !== undefined) three.style.height = '0px';
  await twoFrames();
  const resized = scope()?.getBoundingClientRect().height ?? 0;

  press();
  await show(['Two', 'Three'], ['Four']);

  expect(scope()?.style.minHeight).toBe(`${String(resized)}px`);
});

/** A scope with a part that holds a scope of its own, as a page's section holds the board. */
function nested() {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const show = async (above: readonly string[], inner: readonly string[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: [
            ...above.map((row) =>
              createElement(
                'p',
                { key: row, 'data-glide': true, style: { height: '40px', margin: 0 } },
                row,
              ),
            ),
            createElement(
              'section',
              { key: 'section', 'data-glide': true },
              createElement(GlideScope, {
                ready: true,
                children: inner.map((row) =>
                  createElement(
                    'p',
                    { key: row, 'data-glide': row, style: { height: '40px', margin: 0 } },
                    row,
                  ),
                ),
              }),
            ),
          ],
        }),
      );
    });
    await Promise.resolve();
  };
  const row = (name: string) =>
    [...host.querySelectorAll('p')].find((each) => each.textContent === name);
  return { show, row, section: () => host.querySelector('section') ?? undefined };
}

/** Two parts side by side in 300px, the first as wide as it's told, each marked to span or not. */
function pair(spans = true) {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const show = async (width: number) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: createElement(
            'div',
            {
              style: { display: 'grid', gridTemplateColumns: `${String(width)}px 1fr`, width: 300 },
            },
            ['a', 'b'].map((name) =>
              createElement(
                'p',
                { key: name, 'data-glide': true, ...(spans && { 'data-spans': true }) },
                name,
              ),
            ),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  const part = (at: number) => host.querySelectorAll('p')[at] ?? document.body;
  /** What takes a part's end to its place, by the margin it starts from. */
  const spansOf = (at: number) =>
    part(at)
      .getAnimations()
      .flatMap((animation) => {
        const [first] = (animation.effect as KeyframeEffect).getKeyframes();
        const margin = first?.['marginInlineEnd'] ?? first?.['marginRight'];
        return margin === undefined ? [] : [{ animation, margin }];
      });
  const margins = () => [0, 1].map((at) => spansOf(at).map(({ margin }) => margin));
  return { show, part, spansOf, margins };
}

it('takes a part’s end from where it was to where it is, where it’s marked to span', async () => {
  await withMotion();
  const { show, part, margins } = pair();
  await show(100);

  press();
  await show(180);

  // Drawn as they were as they set off: the first 100px of its 180, the second past its 120.
  expect(margins()).toEqual([['80px'], ['-80px']]);
  expect(part(0).getBoundingClientRect().width).toBeCloseTo(100, 0);
  expect(part(1).getBoundingClientRect().width).toBeCloseTo(200, 0);
  // Its own way to its place goes with it.
  expect(
    starts(part(1)).some(({ transform }) => String(transform).startsWith('translate(-80px')),
  ).toBe(true);
  await Promise.all(
    part(0)
      .getAnimations()
      .map((each) => each.finished),
  );
  expect(part(0).getBoundingClientRect().width).toBe(180);
});

it('takes a part’s end on from where it’s drawn, changed again on its way', async () => {
  await withMotion();
  const { show, part, spansOf, margins } = pair();
  await show(100);
  press();
  await show(180);
  for (const { animation } of spansOf(0)) {
    animation.pause();
    animation.currentTime = 40;
  }
  const drawn = part(0).getBoundingClientRect().width;
  expect(drawn).toBeGreaterThan(100);
  expect(drawn).toBeLessThan(180);

  press();
  await show(140);

  const [[margin] = []] = margins();
  expect(margins()[0]).toHaveLength(1);
  expect(Number.parseFloat(String(margin))).toBeCloseTo(140 - drawn, 0);
});

it('leaves a part’s end where it is with reduced motion, and where it isn’t marked to span', async () => {
  const still = pair();
  await still.show(100);
  press();
  await still.show(180);
  expect(still.margins()).toEqual([[], []]);
  root?.unmount();

  await withMotion();
  const unmarked = pair(false);
  await unmarked.show(100);
  press();
  await unmarked.show(180);
  expect(unmarked.margins()).toEqual([[], []]);
});

/**
 * Two boxes 100px wide side by side, each scrolling a frame of rows, 40px tall, by name: 200px wide
 * in the first, which they span, and 32px in the second, where "Hidden" isn't drawn.
 */
function frames() {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const show = async (...boxes: readonly (readonly string[])[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          children: createElement(
            'div',
            { style: { display: 'flex' } },
            boxes.map((rows, at) =>
              createElement(
                'section',
                { key: at, style: { width: 100, height: 100, overflow: 'auto' } },
                createElement(
                  'div',
                  { 'data-glide-frame': true, style: { width: 300, height: 400 } },
                  rows.map((row) =>
                    createElement(
                      'p',
                      {
                        key: row,
                        'data-glide': row,
                        ...(at === 0 && { 'data-spans': true }),
                        style: {
                          height: '40px',
                          margin: 0,
                          width: at === 0 ? 200 : 32,
                          ...(at === 1 && row === 'Hidden' && { display: 'none' }),
                        },
                      },
                      row,
                    ),
                  ),
                ),
              ),
            ),
          ),
        }),
      );
    });
    await Promise.resolve();
  };
  const row = (name: string) =>
    [...host.querySelectorAll('p')].find((each) => each.textContent === name);
  const box = (at: number) => host.querySelectorAll('section')[at] ?? host;
  return { show, row, box };
}

it('moves nothing for a frame scrolled since, only what its change moved in it', async () => {
  await withMotion();
  const { show, row, box } = frames();
  await show(['One', 'Two'], ['Other']);
  box(0).scrollTo(30, 20);

  press();
  await show(['Two'], ['Other']);

  expect(starts(row('Two'))).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
  expect(starts(row('Other'))).toEqual([]);
});

it('takes a part to another frame from where it was drawn, however far each is scrolled', async () => {
  await withMotion();
  const { show, row, box } = frames();
  await show(['One', 'Two'], ['Other']);
  box(0).scrollTo(30, 20);
  const from = row('Two')?.getBoundingClientRect();

  press();
  await show(['One'], ['Two', 'Other']);

  // Its first frame: 200px wide where it was and 32px here, it goes there at its own width.
  const [glide, ...others] = row('Two')?.getAnimations() ?? [];
  expect(others).toEqual([]);
  glide?.pause();
  if (glide !== undefined) glide.currentTime = 0;
  const at = row('Two')?.getBoundingClientRect();
  expect([at?.left, at?.top, at?.width]).toEqual([from?.left, from?.top, 32]);
  // What was there makes its room.
  expect(starts(row('Other'))).toEqual([
    { transform: 'translate(0px, -40px)', opacity: undefined },
  ]);
});

it('fades up a part at once, from nothing, for what moved or went in another frame', async () => {
  await withMotion();
  const { show, row } = frames();
  await show(['One', 'Two'], []);
  press();
  await show(['Two'], ['New']);
  // As far down its own frame as "One" was in the other, and where "Two" goes in that.
  expect(starts(row('Two'))).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
  expect(starts(row('New'))).toEqual([{ transform: 'translateY(4px)', opacity: '0' }]);
  expect(row('New')?.getAnimations()[0]?.effect?.getTiming().delay).toBe(0);
});

it('takes a part to a frame at its scope’s foot from where it was drawn, though the scope is shorter now', async () => {
  await withMotion();
  const host = document.createElement('div');
  // The frame keeps to the scope's foot, wherever that is.
  const style = document.createElement('style');
  style.textContent = '.zz-column { display: flex; flex-direction: column; }';
  document.body.append(style, host);
  const shown = createRoot(host);
  root = shown;
  const rowsOf = (rows: readonly string[]) =>
    rows.map((row) =>
      createElement('p', { key: row, 'data-glide': row, style: { height: 40, margin: 0 } }, row),
    );
  const show = async (rows: readonly string[], atFoot: readonly string[]) => {
    flushSync(() => {
      shown.render(
        createElement(GlideScope, {
          ready: true,
          className: 'zz-column',
          children: [
            createElement('div', { key: 'rows' }, rowsOf(rows)),
            createElement(
              'div',
              { key: 'foot', 'data-glide-frame': true, style: { height: 40, marginTop: 'auto' } },
              rowsOf(atFoot),
            ),
          ],
        }),
      );
    });
    await Promise.resolve();
  };
  const three = () => [...host.querySelectorAll('p')].find((each) => each.textContent === 'Three');
  await show(['One', 'Two', 'Three'], []);
  const from = three()?.getBoundingClientRect().top ?? NaN;

  press();
  await show(['One', 'Two'], ['Three']);

  const [glide] = three()?.getAnimations() ?? [];
  glide?.pause();
  if (glide !== undefined) glide.currentTime = 0;
  expect(three()?.getBoundingClientRect().top).toBeCloseTo(from, 0);
  // Its place is 40px under where it was: the scope is held as tall as it was.
  expect(starts(three())).toEqual([{ transform: 'translate(0px, -40px)', opacity: undefined }]);
});

it('comes back to its frame at once at its own width, from a narrower part', async () => {
  await withMotion();
  const { show, row } = frames();
  await show(['One'], ['Two']);
  press();
  await show(['One', 'Two'], []);
  expect(row('Two')?.getAnimations()).toHaveLength(1);
  expect(row('Two')?.getBoundingClientRect().width).toBe(200);
});

it('takes a part that wasn’t drawn as new, not from the window’s corner', async () => {
  await withMotion();
  const { show, row } = frames();
  await show(['One'], ['Hidden']);
  press();
  await show(['One', 'Hidden'], []);
  expect(starts(row('Hidden'))).toEqual([{ transform: 'translateY(4px)', opacity: '0' }]);
});

it('leaves a part inside a scope of its own to that scope, and moves that part’s scope whole', async () => {
  await withMotion();
  const { show, row, section } = nested();
  await show(['Above'], ['One', 'Two']);

  press();
  await show(['Above'], ['Two', 'One']);
  // Glided once, by its own scope.
  expect(starts(row('One'))).toEqual([{ transform: 'translate(0px, -40px)', opacity: undefined }]);

  for (const each of document.getAnimations()) each.finish();
  press();
  await show([], ['Two', 'One']);
  // The section moves up as one, its rows with it.
  expect(starts(section())).toEqual([{ transform: 'translate(0px, 40px)', opacity: undefined }]);
  expect(starts(row('One'))).toEqual([]);
});
