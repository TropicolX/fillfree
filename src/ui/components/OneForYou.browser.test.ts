import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { OneForYou } from './OneForYou';

/* The card that needs the person is drawn in dark as light draws it (DESIGN 5.1). */

afterEach(() => {
  delete document.documentElement.dataset['theme'];
  document.body.replaceChildren();
});

/** "One for you" drawn in `theme`: the colours of its ground, edge, words and an answer. */
async function drawn(theme: 'light' | 'dark') {
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  flushSync(() => {
    root.render(
      createElement(OneForYou, {
        question: 'Will you now or in the future need sponsorship?',
        answers: ['Yes', 'No'],
        onAnswer: () => undefined,
      }),
    );
  });
  const card = page.getByRole('region', { name: 'One for you' });
  await expect.element(card).toBeVisible();
  const colours = (element: Element) => {
    const style = getComputedStyle(element);
    return [style.backgroundColor, style.borderTopColor, style.color, style.colorScheme];
  };
  const seen = {
    card: colours(card.element()),
    title: colours(card.getByRole('heading').element()),
    question: colours(card.getByText('Will you now or in the future need sponsorship?').element()),
    caption: colours(
      card.getByText('fillfree never guesses this. Your answer is saved for next time.').element(),
    ),
    answer: colours(card.getByRole('button', { name: 'No' }).element()),
  };
  root.unmount();
  host.remove();
  delete document.documentElement.dataset['theme'];
  return seen;
}

it('draws “One for you” in dark as light draws it, its yellow kept', async () => {
  const light = await drawn('light');
  const dark = await drawn('dark');

  expect(dark).toEqual(light);
  expect(dark.card[0]).toBe('rgb(255, 248, 214)');
});
