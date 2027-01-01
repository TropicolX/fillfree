import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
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

  it('shows a time once where lines share it, each line still saying it when read', () => {
    show(ENTRIES, false);
    const times = lines()
      .all()
      .map((line) => {
        const time = line.element().lastElementChild;
        if (time === null) throw new Error('No time on the line');
        return [line.element().textContent, getComputedStyle(time).opacity];
      });
    expect(times).toEqual([
      ['Filled your name 14:02', '1'],
      ['Filled your email and phone 14:02', '0'],
      ['Filled your city 14:03', '1'],
    ]);
  });

  it('waits under the filling mark, its words level with the lines over it', async () => {
    const waiting: LogEntry = {
      id: 'wait',
      icon: 'looking',
      text: 'Looking at what’s left',
      time: 'Now',
    };
    const { host } = show([...ENTRIES, waiting], false);
    const mark = host.querySelector('li:last-child [aria-hidden="true"]');
    const box = mark?.getBoundingClientRect();
    const words = (line: string) => page.getByText(line).element().getBoundingClientRect();
    const wait = words('Looking at what’s left');

    expect(wait.left).toBe(words('Filled your name').left);
    expect(box?.width).toBeCloseTo(18, 0);
    expect(wait.left - (box?.right ?? 0)).toBeGreaterThanOrEqual(5);
    expect((box?.top ?? 0) + (box?.height ?? 0) / 2).toBeCloseTo(wait.top + wait.height / 2, 0);

    const moving = () => mark?.getAnimations({ subtree: true }).length;
    expect(moving()).toBe(0);
    await withMotion();
    expect(moving()).toBe(3);
  });

  it('puts what went in on its own line under what it did, its time kept on the first', () => {
    const said: LogEntry = {
      id: 'why',
      icon: 'done',
      text: 'Filled “Why Northwind?”',
      detail: '“The routes.”',
      time: '14:04',
    };
    show([said], false);
    const answer = page.getByText('“The routes.”').element();
    const did = answer.parentElement?.firstChild;
    if (did === null || did === undefined) throw new Error('No words before the answer');
    const range = document.createRange();
    range.selectNodeContents(did);
    const first = range.getBoundingClientRect();
    const under = answer.getBoundingClientRect();
    const time = page.getByText('14:04').element().getBoundingClientRect();

    // No dot runs it on, and a space keeps the two apart where the line is read as text.
    expect(lines().first().element().textContent).toBe(
      'Filled “Why Northwind?” “The routes.” 14:04',
    );
    expect(under.top - first.bottom).toBeCloseTo(2, 0);
    expect(under.left).toBeCloseTo(first.left, 1);
    expect(time.top).toBeCloseTo(first.top, 0);
  });

  it('folded, shows the newest, one line tall, with “Show all” where its time was', async () => {
    show(ENTRIES, false);
    const whole = lines().nth(2).element().getBoundingClientRect().height;
    root?.unmount();
    document.body.replaceChildren();
    show(ENTRIES, true);
    expect(lines().all()).toHaveLength(1);
    await expect.element(lines().first()).toBeVisible();
    // No count: under the run's "Filled 9 of 10 fields.", a count of lines read as one of fields.
    expect(lines().first().element().textContent).toBe('Filled your city Show all');
    // The 44px link overhangs the line, so the entry is as tall as one with its time.
    expect(lines().first().element().getBoundingClientRect().height).toBe(whole);
  });

  it('opens in place and folds again, the button keeping its place and focus', async () => {
    show(ENTRIES, true);
    const all = page.getByRole('button', { name: 'Show all', exact: true });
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

  it('follows its newest line past the foot of the window while a run goes on, and leaves them where they’ve scrolled to', () => {
    const host = document.createElement('div');
    // As the panel has room under its log.
    host.style.paddingBlockEnd = '40px';
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    const entries = (count: number): LogEntry[] =>
      Array.from({ length: count }, (_, at) => ({
        id: String(at),
        icon: 'done',
        text: `Filled field ${String(at)}`,
        time: '14:02',
      }));
    const grow = (count: number, follow: boolean) => {
      flushSync(() => {
        shown.render(createElement(ActivityLog, { entries: entries(count), follow }));
      });
      return (
        (host.querySelector('li:last-child')?.getBoundingClientRect().bottom ?? 0) - innerHeight
      );
    };
    onTestFinished(() => {
      window.scrollTo(0, 0);
    });
    // Up to the foot, then past it: the line that's come stands 16px clear of it.
    let count = 1;
    let clear = grow(count, true);
    while (window.scrollY === 0 && count < 200) {
      count += 1;
      clear = grow(count, true);
    }
    expect(clear).toBeCloseTo(-16, 0);
    expect(grow(count + 5, true)).toBeCloseTo(-16, 0);
    expect(grow(count + 6, true)).toBeCloseTo(-16, 0);

    // Scrolled back up to read: they stay there, and it goes on under them.
    window.scrollTo(0, 0);
    expect(grow(count + 7, true)).toBeGreaterThan(0);
    expect(window.scrollY).toBe(0);
    // Back at its end, it's followed again; once the run is over, nothing moves.
    window.scrollTo(0, document.documentElement.scrollHeight);
    expect(grow(count + 8, true)).toBeCloseTo(-16, 0);
    const stays = window.scrollY;
    grow(count + 9, false);
    expect(window.scrollY).toBe(stays);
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
