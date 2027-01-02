import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { PracticePanel } from './PracticePanel';

/* The practice run's side panel as a card it held goes. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const none = () => undefined;

/** The panel, with `card` under its steps where there is one, as its run is. */
function show(card?: string, filling = false) {
  flushSync(() => {
    root?.render(
      createElement(PracticePanel, {
        job: 'Deck Officer',
        run: { state: filling ? 'filling' : 'empty' },
        sections: [
          { label: 'Contact details', state: 'done' },
          { label: 'Questions', state: 'current' },
        ],
        entries: [],
        ...(card === undefined ? {} : { card: createElement('p', null, card) }),
        onFill: none,
        onStop: none,
        onUndo: none,
        onAddResume: none,
      }),
    );
  });
}

it('fades its steps back in where the card was from part of the way, so no frame shows neither', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  show('Why this job?');
  await expect.element(page.getByText('Why this job?')).toBeVisible();

  show();

  const steps = page.getByRole('list', { name: 'The form’s sections' }).element().parentElement;
  const [fade] = steps?.getAnimations() ?? [];
  expect(fade).toBeDefined();
  fade?.pause();
  if (fade !== undefined) fade.currentTime = 0;
  expect(steps === null ? undefined : getComputedStyle(steps).opacity).toBe('0.4');
});

it('sets “Stop” in its header with room round it, 16px from the side as the logo is', () => {
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  show(undefined, true);
  const header = host.querySelector('header');
  const stop = header?.querySelector('button');
  const logo = header?.firstElementChild;
  if (header == null || stop == null || logo == null) throw new Error('no header');
  const [box, pill, mark] = [header, stop, logo].map((each) => each.getBoundingClientRect());
  if (box === undefined || pill === undefined || mark === undefined) throw new Error('not drawn');
  // Centred over the header's divider: 13.5px above and below, where a 44px one had 9.5.
  expect(pill.top - box.top).toBe(13.5);
  expect(box.bottom - 1 - pill.bottom).toBe(13.5);
  expect(box.right - pill.right).toBe(16);
  expect(mark.left - box.left).toBe(16);
});

/** A card that takes focus as it comes, as the why card's first choice does after the fill. */
const asking = createElement(
  'section',
  null,
  createElement(
    'button',
    { ref: (button: HTMLButtonElement | null) => button?.focus(), type: 'button' },
    'The product',
  ),
);

it('lets its card take focus as it comes, while it waits its turn to rise', async () => {
  await withMotion();
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(PracticePanel, {
        job: 'Deck Officer',
        run: { state: 'empty' },
        sections: [{ label: 'Questions', state: 'current' }],
        entries: [],
        card: asking,
        onFill: none,
        onStop: none,
        onUndo: none,
        onAddResume: none,
      }),
    );
  });
  await expect.element(page.getByRole('button', { name: 'The product' })).toHaveFocus();
});
