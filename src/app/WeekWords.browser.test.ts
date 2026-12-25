import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import '../ui/tokens.css';
import '../ui/base.css';
import { withMotion } from '../ui/browser-test-motion';
import { WeekWords } from './WeekWords';

/* The week's sent applications as the Applications and Jobs heads say them. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The words drawn in a paragraph, as a head's progress has them. */
function words() {
  const host = document.createElement('p');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const show = (sent: number, goal: number | null, total?: number) => {
    flushSync(() => {
      shown.render(createElement(WeekWords, { sent, goal, ...(total && { total }) }));
    });
  };
  return { host, show };
}

it('says the week every week: with none sent, that none has gone yet', () => {
  const { host, show } = words();
  show(0, null);
  expect(host.textContent).toBe('None sent yet this week');
  show(2, null);
  expect(host.textContent).toBe('2 sent this week');
  show(0, 10);
  expect(host.textContent).toBe('0 of 10 sent this week');
  show(10, 10);
  expect(host.textContent).toBe('Goal met: 10 of 10 sent this week');
});

it('goes on from the search’s total where that’s said before it', () => {
  const { host, show } = words();
  show(0, null, 14);
  expect(host.textContent).toBe('none yet this week');
  show(2, null, 14);
  expect(host.textContent).toBe('2 this week');
  show(2, 10, 14);
  expect(host.textContent).toBe('2 of 10 this week');
  show(1, null, 1);
  expect(host.textContent).toBe('this week');
  // Nothing sent ever, so nothing's said before it.
  show(0, null, 0);
  expect(host.textContent).toBe('None sent yet this week');
});

it('moves its count as one more goes or one is undone, the words staying', async () => {
  await withMotion();
  const { host, show } = words();
  show(1, 5);
  const way = () => host.querySelector('[data-way]')?.getAttribute('data-way');
  expect(way()).toBeUndefined();
  show(2, 5);
  expect([way(), host.textContent]).toEqual(['up', '2 of 5 sent this week']);
  show(1, 5);
  expect([way(), host.textContent]).toEqual(['down', '1 of 5 sent this week']);
});
