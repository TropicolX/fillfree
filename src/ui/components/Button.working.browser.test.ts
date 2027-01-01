import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { useBriefly } from './briefly';
import { Button, type ButtonVariant } from './Button';
import { withMotion } from '../browser-test-motion';

/*
 * A button whose work takes a while (DESIGN.md section 6, "Working button"): it's named by the wait
 * at once, shows it once it's gone on 300ms, keeps its size and its focus throughout, and says
 * when it's done.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

type At = 'ready' | 'working' | 'done';

function saves(variant: ButtonVariant = 'primary') {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  let presses = 0;
  const show = (at: At) => {
    flushSync(() => {
      shown.render(
        createElement(Button, {
          variant,
          isPending: at === 'working',
          working: 'Saving',
          isDone: at === 'done',
          done: 'Saved',
          onPress: () => {
            presses += 1;
          },
          children: 'Save this job',
        }),
      );
    });
  };
  show('ready');
  return { show, presses: () => presses };
}

const button = () => page.getByRole('button');
const wait = (ms: number) =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

/** The words of it that can be seen: those in their place, not the ones gone up or still to come. */
const seen = () =>
  Array.from(document.querySelectorAll('[data-at="here"]'), (each) => each.textContent).join('|');

describe('a button at work', () => {
  it('is named by its wait at once, and shows it once it’s gone on a while', async () => {
    const { show } = saves();
    await expect.element(button()).toHaveAccessibleName('Save this job');
    show('working');
    expect(seen()).toBe('Save this job');
    // By the wait alone, before it's shown: asked at once, as it's shown soon after.
    expect(page.getByRole('button', { name: 'Saving', exact: true }).elements()).toHaveLength(1);
    await wait(350);
    expect(seen()).toBe('Saving');
    show('done');
    await expect.element(button()).toHaveAccessibleName('Saved');
    expect(seen()).toBe('Saved');
    show('ready');
    await expect.element(button()).toHaveAccessibleName('Save this job');
    expect(seen()).toBe('Save this job');
  });

  it('has only the words it shows for its text, the others drawn for their room', async () => {
    const { show } = saves();
    const text = () => button().element().textContent;
    expect(text()).toBe('Save this job');
    show('working');
    await wait(350);
    expect(text()).toBe('Saving');
    show('done');
    expect(text()).toBe('Saved');
  });

  it('shows nothing of a wait that’s over sooner', async () => {
    const { show } = saves();
    show('working');
    await wait(150);
    show('ready');
    await wait(300);
    expect(seen()).toBe('Save this job');
  });

  it('keeps its size and its focus, and can’t be pressed again meanwhile', async () => {
    const { show, presses } = saves();
    const size = () => {
      const { width, height } = button().element().getBoundingClientRect();
      return [width, height];
    };
    const ready = size();
    await userEvent.click(button());
    expect(presses()).toBe(1);
    show('working');
    await wait(350);
    expect(size()).toEqual(ready);
    await expect.element(button()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(presses()).toBe(1);
    show('done');
    expect(size()).toEqual(ready);
    await expect.element(button()).toHaveFocus();
  });

  it('says so as a link too, its words in the place of the last', async () => {
    const { show } = saves('link');
    show('working');
    await expect.element(button()).toHaveAccessibleName('Saving');
    expect(button().element().textContent).toContain('Save this job');
    await wait(350);
    await expect.element(button()).toHaveTextContent('Saving');
    show('done');
    await expect.element(button()).toHaveTextContent('Saved');
  });

  it('runs its mark only while it’s seen', async () => {
    await withMotion();
    const { show } = saves();
    const running = () =>
      button()
        .element()
        .getAnimations({ subtree: true })
        .filter(({ effect }) => effect?.getTiming().iterations === Infinity).length;
    expect(running()).toBe(0);
    show('working');
    expect(running()).toBe(0);
    await expect.poll(running).toBeGreaterThan(0);
    show('done');
    expect(running()).toBe(0);
  });
});

it('draws its check from the left as it’s done, and keeps it', async () => {
  await withMotion();
  const { show } = saves();
  show('done');
  const check = button().element().querySelector('[data-at="here"] svg');
  const [drawing] = check?.getAnimations() ?? [];
  if (check === null || drawing === undefined) throw new Error('The check isn’t drawn.');
  const { delay = 0, duration } = drawing.effect?.getTiming() ?? {};
  drawing.pause();
  drawing.currentTime = delay + Number(duration) / 4;
  // How much of its right is still behind the edge drawing it.
  const behind = () =>
    Number(/^inset\(0px ([\d.]+)%/u.exec(getComputedStyle(check).clipPath)?.[1] ?? Number.NaN);
  // Part of it: a clip with no way between its two ends would be all or none.
  expect(behind()).toBeGreaterThan(0);
  expect(behind()).toBeLessThan(100);
  drawing.finish();
  expect(behind()).toBe(0);
});

describe('something just done', () => {
  it('is said for a while, then the button is ready again', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    function Downloads() {
      const [isDone, said] = useBriefly();
      return createElement(Button, {
        variant: 'secondary',
        isDone,
        done: 'Downloaded',
        onPress: said,
        children: 'Download PDF',
      });
    }
    flushSync(() => {
      root?.render(createElement(Downloads));
    });
    await expect.element(button()).toHaveAccessibleName('Download PDF');
    await button().click();
    await expect.element(button()).toHaveAccessibleName('Downloaded');
    await expect
      .poll(() => button().element().textContent, { timeout: 4_000 })
      .toContain('Download PDF');
    await expect.element(button()).toHaveAccessibleName('Download PDF');
  });
});
