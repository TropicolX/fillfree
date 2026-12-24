import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { Button } from './Button';
import { OneForYou } from './OneForYou';
import { Pills } from './Pills';

/* The card that needs the person is gold in dark, and so is all that's on it (DESIGN 5.1). */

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

it('draws “One for you” on cream in light and on gold in dark, its answers lifted off it', async () => {
  const light = await drawn('light');
  const dark = await drawn('dark');

  expect(light.card[0]).toBe('rgb(255, 248, 214)');
  expect(light.answer[0]).toBe('rgb(255, 255, 255)');
  expect(dark.card).toEqual(['rgb(57, 44, 6)', 'rgb(242, 220, 106)', 'rgb(255, 251, 232)', 'dark']);
  expect(dark.title[2]).toBe('rgb(255, 228, 92)');
  expect(dark.question[2]).toBe('rgb(255, 251, 232)');
  expect(dark.caption[2]).toBe('rgb(217, 209, 168)');
  // The panel's own pills there are navy: on the card they're the card's gold, a step lighter.
  expect(dark.answer.slice(0, 3)).toEqual([
    'rgb(77, 62, 17)',
    'rgb(184, 160, 82)',
    'rgb(255, 251, 232)',
  ]);
});

it('fills a picked answer from its own colour in dark, not from the card’s', async () => {
  await withMotion();
  document.documentElement.dataset['theme'] = 'dark';
  const host = document.createElement('div');
  host.dataset['ground'] = 'attention';
  document.body.append(host);
  const root = createRoot(host);
  onTestFinished(() => {
    root.unmount();
  });
  const pills = [
    { id: 'day', words: 'Day shift' },
    { id: 'night', words: 'Night shift' },
  ];
  flushSync(() => {
    root.render(
      createElement(
        'div',
        null,
        createElement(Button, { variant: 'answer', picked: true, children: 'Yes' }),
        createElement(Button, { variant: 'answer', children: 'No' }),
        createElement(Pills, {
          choices: pills,
          labelledBy: 'shift',
          picked: 'day',
          landing: true,
          onPick: () => undefined,
        }),
      ),
    );
  });
  const styleOf = (name: string) =>
    getComputedStyle(page.getByRole('button', { name, exact: false }).element());
  await expect.element(page.getByRole('button', { name: 'Yes' })).toBeVisible();
  for (const [picked, beside] of [
    ['Yes', 'No'],
    ['Day shift', 'Night shift'],
  ] as const) {
    // What the sweep hasn't reached is the last colour of its gradient.
    const unswept = styleOf(picked)
      .backgroundImage.match(/rgb\([^)]*\)/g)
      ?.at(-1);
    expect(unswept).toBe('rgb(77, 62, 17)');
    expect(unswept).toBe(styleOf(beside).backgroundColor);
  }
});
