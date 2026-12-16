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

/** The panel, with `card` under its steps where there is one. */
function show(card?: string) {
  flushSync(() => {
    root?.render(
      createElement(PracticePanel, {
        job: 'Deck Officer',
        run: { state: 'empty' },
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
