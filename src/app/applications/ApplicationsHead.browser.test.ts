import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { ApplicationsHead, type HeadShown } from './ApplicationsHead';
import type { Card } from './board';
import { firstDayOf, weekOf } from './weekly-goal';

/* The Applications page's head over a made-up deck officer's applications, in each of its states. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 16, 10).getTime();
const { from } = weekOf(NOW, firstDayOf());
/** A moment in the week before this one, whatever day the browser's week starts on. */
const LAST_WEEK = from - 2 * 24 * 60 * 60 * 1000;

const card = (id: string, sentAt: number | undefined, due: Card['due'] = []): Card => ({
  id,
  stage: sentAt === undefined ? 'saved' : 'applied',
  title: 'Deck Officer',
  company: 'Harbourline',
  day: { sent: sentAt !== undefined, at: sentAt ?? NOW },
  came: NOW,
  due,
});

/** The head over `shown`, with both its ways where `ways`; what they were asked is in `asked`. */
function show(shown: HeadShown, ways = true) {
  const asked: string[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(ApplicationsHead, {
        shown,
        now: NOW,
        ...(ways
          ? {
              onAdd: () => asked.push('add'),
              onImport: () => asked.push('import'),
            }
          : {}),
      }),
    );
  });
  return { asked };
}

const head = () => page.getByRole('banner');
/** The head's line, its sentence, then its actions' words, in order. */
const words = () =>
  [...head().element().querySelectorAll('p, button')].map((each) => each.textContent);

describe('the Applications head', () => {
  it('counts the week’s sent applications and names the soonest next step', async () => {
    show([
      card('a1', NOW - 60 * 60 * 1000, [
        { id: 's1', words: 'Send the references', due: '2026-12-18', at: 1 },
      ]),
      card('a2', from + 60 * 1000, [
        { id: 's2', words: 'Follow up about the role', due: '2026-12-17', at: 1 },
      ]),
      card('a3', LAST_WEEK),
      card('a4', undefined),
    ]);
    await expect.element(head().getByRole('heading', { name: 'Applications' })).toBeVisible();
    expect(words()).toEqual([
      '2 sent this week.',
      `Next: Follow up about the role. Due ${new Date(2026, 11, 17).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }).replace(/ /g, '\u00a0')}.`,
      'Add an application',
      'Import a CSV',
    ]);
    // The number is the thing: on the highlighter, the line's only painted words.
    const marked = head().getByText('2', { exact: true }).element();
    expect(getComputedStyle(marked).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  });

  it('says “none” for a week with nothing sent, and what’s counted where no step has a day', async () => {
    show([card('a3', LAST_WEEK), card('a4', undefined)]);
    const firstDay = new Date(2024, 0, firstDayOf()).toLocaleDateString(undefined, {
      weekday: 'long',
    });
    await expect.element(head().getByText('none sent this week.')).toBeVisible();
    expect(words().slice(0, 2)).toEqual([
      'none sent this week.',
      `Counted from ${firstDay}, sent by fillfree or by you.`,
    ]);
  });

  it('is the page’s empty state with no applications, keeping its ways', async () => {
    const { asked } = show('empty');
    expect(words()).toEqual([
      'no applications yet.',
      'Every application fillfree helps with lands here, and you can add your own.',
      'Add an application',
      'Import a CSV',
    ]);
    await userEvent.click(page.getByRole('button', { name: 'Add an application' }));
    expect(asked).toEqual(['add']);
  });

  it('holds the line’s place while the board is read, and keeps only its ways where it can’t be', async () => {
    show('loading');
    await expect.element(head().getByRole('heading', { name: 'Applications' })).toBeVisible();
    expect(words()).toEqual([]);
    root?.unmount();
    document.body.replaceChildren();

    show('unread');
    await expect.element(head().getByRole('heading', { name: 'Applications' })).toBeVisible();
    expect(words()).toEqual(['Add an application', 'Import a CSV']);
  });

  it('fades its line in where its place was held from part of the way, so no frame shows neither', async () => {
    await withMotion();
    show('loading');
    await expect.element(head().getByRole('heading', { name: 'Applications' })).toBeVisible();
    flushSync(() => {
      root?.render(createElement(ApplicationsHead, { shown: [card('a1', NOW)], now: NOW }));
    });

    const line = head().getByText('1 sent this week.').element();
    const [fade] = line.getAnimations();
    fade?.pause();
    if (fade !== undefined) fade.currentTime = 0;
    expect(getComputedStyle(line).opacity).toBe('0.4');
  });

  it('offers no ways where neither adding nor importing is there', async () => {
    show([card('a1', NOW)], false);
    await expect.element(head().getByText('1 sent this week.')).toBeVisible();
    expect(head().getByRole('button').elements()).toHaveLength(0);
  });
});
