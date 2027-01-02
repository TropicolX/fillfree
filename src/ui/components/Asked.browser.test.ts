import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, onTestFinished } from 'vitest';
import { cdp, page, server } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { Asked, ForYou } from './Asked';
import { OneForYou } from './OneForYou';

/* The question a card asks is its headline (DESIGN 7, "A question gets the panel's room"). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  document.body.replaceChildren();
});

function draw(element: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  host.style.width = '348px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(element);
  });
}

const sizeOf = (words: string) => getComputedStyle(page.getByText(words).element()).fontSize;

const SHORT = 'Will you now or in the future need sponsorship?';
const LONG =
  'If you’re offered the role, are there any dates in the next three months you already know you couldn’t start on or travel?';

it('sets the question largest on its card, its label over it, 16px from its answers', () => {
  draw(
    createElement(OneForYou, {
      question: SHORT,
      answers: ['Yes', 'No'],
      onAnswer: () => undefined,
    }),
  );
  const question = page.getByText(SHORT).element();
  expect(getComputedStyle(question).font).toContain('700 26px');
  expect(getComputedStyle(question).fontFamily).toContain('fillfree display');
  expect(sizeOf('One for you')).toBe('13px');
  const answer = page.getByRole('button', { name: 'Yes' }).element().getBoundingClientRect();
  expect(answer.top - question.getBoundingClientRect().bottom).toBeCloseTo(16, 0);
});

it('sets a question too long to take in at a glance to be read, in the text face', () => {
  draw(createElement(Asked, null, LONG));
  const question = page.getByRole('heading', { name: LONG }).element();
  expect(getComputedStyle(question).font).toContain('600 18px');
  expect(getComputedStyle(question).fontFamily).toContain('fillfree text');
});

it('sets one of about four lines in the narrowest panel as a headline, and none longer', () => {
  const words = (count: number) => `${'Would you move for it? '.repeat(4).slice(0, count - 1)}?`;
  for (const [count, size] of [
    [80, '26px'],
    [81, '18px'],
  ] as const) {
    draw(createElement(Asked, null, words(count)));
    expect(words(count)).toHaveLength(count);
    expect(getComputedStyle(page.getByRole('heading').element()).fontSize).toBe(size);
    root?.unmount();
    document.body.replaceChildren();
  }
});

it.runIf(server.browser === 'chromium')(
  'keeps its label a tag where the system forces its colours',
  async () => {
    const forced = async (value: 'active' | 'none') => {
      const features = [
        { name: 'forced-colors', value },
        { name: 'prefers-reduced-motion', value: 'reduce' },
        { name: 'prefers-color-scheme', value: 'light' },
      ];
      await cdp().send('Emulation.setEmulatedMedia', { features });
    };
    draw(createElement(ForYou));
    const edge = () => getComputedStyle(page.getByText('One for you').element()).borderTopWidth;
    expect(edge()).toBe('0px');
    try {
      await forced('active');
      expect(edge()).toBe('1px');
    } finally {
      await forced('none');
    }
  },
);

it('gives its room to the answers in a short window', async () => {
  const { innerWidth, innerHeight } = window;
  onTestFinished(() => page.viewport(innerWidth, innerHeight));
  draw(createElement(Asked, null, SHORT));
  await page.viewport(innerWidth, 700);
  expect(sizeOf(SHORT)).toBe('26px');
  await page.viewport(innerWidth, 640);
  expect(sizeOf(SHORT)).toBe('15px');
});
