import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { Button } from './Button';
import { Notice, OneForYou } from './OneForYou';
import { Pills } from './Pills';

/* A question the panel asks is on the panel itself, in both themes (DESIGN 5.1). */

afterEach(() => {
  delete document.documentElement.dataset['theme'];
  document.body.replaceChildren();
});

/** "One for you" drawn in `theme`: the colours of what it's on, its tag, its words and an answer. */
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
    const { backgroundColor, borderTopWidth, color } = getComputedStyle(element);
    return { fill: backgroundColor, edge: borderTopWidth, words: color };
  };
  const seen = {
    card: colours(card.element()),
    tag: colours(card.getByText('One for you').element()),
    question: colours(card.getByText('Will you now or in the future need sponsorship?').element()),
    answer: colours(card.getByRole('button', { name: 'No' }).element()),
    caption: colours(card.getByText('fillfree never guesses this.', { exact: false }).element()),
  };
  root.unmount();
  host.remove();
  delete document.documentElement.dataset['theme'];
  return seen;
}

it('asks straight on the panel, its tag the one yellow thing, in light and in dark', async () => {
  const light = await drawn('light');
  const dark = await drawn('dark');

  for (const { card, tag } of [light, dark]) {
    expect(card).toMatchObject({ fill: 'rgba(0, 0, 0, 0)', edge: '0px' });
    expect(tag).toMatchObject({ fill: 'rgb(255, 228, 92)', words: 'rgb(14, 15, 26)' });
  }
  expect([light.question.words, dark.question.words]).toEqual([
    'rgb(14, 15, 26)',
    'rgb(243, 245, 255)',
  ]);
  expect([light.caption.words, dark.caption.words]).toEqual([
    'rgb(91, 95, 122)',
    'rgb(169, 176, 214)',
  ]);
  expect([light.answer.fill, dark.answer.fill]).toEqual(['rgb(241, 243, 251)', 'rgb(35, 40, 71)']);
});

it('marks the title of something to know first as it does a question’s tag', async () => {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  onTestFinished(() => {
    root.unmount();
  });
  flushSync(() => {
    root.render(
      createElement(Notice, { title: 'Before you use a free key', children: 'It may be read.' }),
    );
  });
  const note = page.getByRole('region', { name: 'Before you use a free key' });
  await expect.element(note.getByText('It may be read.')).toBeVisible();
  const title = note.getByRole('heading', { level: 3 }).getByText('Before you use a free key');
  expect(getComputedStyle(title.element()).backgroundColor).toBe('rgb(255, 228, 92)');
  expect(getComputedStyle(note.element()).backgroundColor).toBe('rgba(0, 0, 0, 0)');
});

it('fills a picked answer from its own colour in dark', async () => {
  await withMotion();
  document.documentElement.dataset['theme'] = 'dark';
  const host = document.createElement('div');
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
    expect(unswept).toBe('rgb(23, 26, 43)');
    expect(unswept).toBe(styleOf(beside).backgroundColor);
  }
});
