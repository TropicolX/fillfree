import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { ActivityLog, type LogEntry } from './ActivityLog';

/* The activity log, whole and folded to its newest line, as a person reads and opens it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ENTRIES: LogEntry[] = [
  { id: 'name', icon: 'done', text: 'Filled your name', time: '14:02' },
  { id: 'email', icon: 'done', text: 'Filled your email and phone', time: '14:02' },
  { id: 'city', icon: 'done', text: 'Filled your city', time: '14:03' },
];

function show(entries: LogEntry[], folded: boolean, rise = false) {
  const host = document.createElement('div');
  host.style.width = '348px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const render = (fold: boolean) => {
    flushSync(() => {
      shown.render(createElement(ActivityLog, { entries, folded: fold, rise }));
    });
  };
  render(folded);
  return { refold: render, host };
}

const lines = () => page.getByRole('list', { name: 'What fillfree did' }).getByRole('listitem');

describe('the activity log', () => {
  it('shows every entry with its time', async () => {
    show(ENTRIES, false);
    await expect.element(lines().nth(2)).toHaveTextContent('Filled your city 14:03');
    expect(lines().all()).toHaveLength(3);
    expect(page.getByRole('button').all()).toHaveLength(0);
  });

  it('folded, shows the newest, one line tall, with “Show all” where its time was', async () => {
    show(ENTRIES, false);
    const whole = lines().nth(2).element().getBoundingClientRect().height;
    root?.unmount();
    document.body.replaceChildren();
    show(ENTRIES, true);
    expect(lines().all()).toHaveLength(1);
    await expect.element(lines().first()).toHaveTextContent('Filled your city Show all 3');
    // The 44px link overhangs the line, so the entry is as tall as one with its time.
    expect(lines().first().element().getBoundingClientRect().height).toBe(whole);
  });

  it('opens in place and folds again, the button keeping its place and focus', async () => {
    show(ENTRIES, true);
    const all = page.getByRole('button', { name: 'Show all 3' });
    await expect.element(all).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(all);
    expect(lines().all()).toHaveLength(3);
    const less = page.getByRole('button', { name: 'Show less' });
    await expect.element(less).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(less.element());
    await userEvent.click(less);
    expect(lines().all()).toHaveLength(1);
  });

  it('folded with one entry, there is nothing more to show', async () => {
    show(ENTRIES.slice(0, 1), true);
    await expect.element(lines().first()).toHaveTextContent('Filled your name 14:02');
    expect(page.getByRole('button').all()).toHaveLength(0);
  });

  it('keeps its entries through a fold and back, so none rises in again', () => {
    const { refold, host } = show(ENTRIES, false, true);
    const before = [...host.querySelectorAll('li')];
    refold(true);
    refold(false);
    // The same elements, never drawn again: an entry rises in once, as it arrives.
    // Compared one by one as objects, since equality would pass two copies alike.
    const after = [...host.querySelectorAll('li')];
    expect(after).toHaveLength(before.length);
    after.forEach((entry, index) => {
      expect(entry).toBe(before[index]);
    });
  });
});
