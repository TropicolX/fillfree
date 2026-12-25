import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { Card } from '../applications/board';
import { firstDayOf, weekOf } from '../applications/weekly-goal';
import type { GoalServices } from '../applications/WeeklyGoal';
import type { Live } from '../live';
import { useWeek } from './use-week';

/* The week the Jobs head counts, over a made-up fleet planner's applications. */

let root: Root | undefined;
let restore: (() => void) | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  restore?.();
  restore = undefined;
  document.body.replaceChildren();
});

const NOW = Date.now();
const sent = (id: string, at: number): Card => ({
  id,
  stage: 'applied',
  title: 'Fleet Planner',
  company: 'Northwind Freight',
  day: { sent: true, at },
  came: at,
  due: [],
});
const THIS_WEEK = sent('a1', NOW);
const LAST_WEEK = sent('a2', weekOf(NOW, firstDayOf()).from - 2 * 24 * 60 * 60 * 1000);
/** One saved to apply to, which hasn't gone. */
const SAVED: Card = { ...sent('a0', NOW), stage: 'saved', day: { sent: false, at: NOW } };

type Read = readonly Card[] | 'unread' | undefined;

/** A board whose cards change as `change` says, as the database's live read does. */
function boardOf(cards: Read) {
  let now = cards;
  const listeners = new Set<() => void>();
  const board: Live<Read> = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    value: () => now,
  };
  const change = (next: Read) => {
    now = next;
    for (const each of listeners) each();
  };
  return { board, change };
}

/** The week counted, in words, and its days apart, for the test that looks at them. */
function Week({ board, goals }: { board: Live<Read>; goals: GoalServices }) {
  const counted = useWeek(board, goals);
  return createElement(
    'output',
    { 'data-days': JSON.stringify(counted?.days ?? null) },
    counted === undefined
      ? 'none'
      : JSON.stringify({ sent: counted.sent, total: counted.total, goal: counted.goal }),
  );
}

function show(board: Live<Read>, read: GoalServices['read']) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(Week, { board, goals: { read, keep: () => Promise.resolve() } }));
  });
}

const week = () => page.getByRole('status');

describe('the week the Jobs head counts', () => {
  it('counts the week’s sent applications against the goal once read, and again', async () => {
    const { board, change } = boardOf([THIS_WEEK, LAST_WEEK, SAVED]);
    let give: (goal: number) => void = () => undefined;
    show(
      board,
      () =>
        new Promise((resolve) => {
          give = resolve;
        }),
    );
    expect(week().element().textContent).toBe('none');

    give(3);
    await expect.element(week()).toHaveTextContent('{"sent":1,"total":2,"goal":3}');
    change([THIS_WEEK, LAST_WEEK, sent('a3', NOW)]);
    await expect.element(week()).toHaveTextContent('{"sent":2,"total":3,"goal":3}');
  });

  it('counts nothing until the applications are read, or where they can’t be', async () => {
    const { board, change } = boardOf(undefined);
    let read = false;
    show(board, () => {
      read = true;
      return Promise.resolve(3);
    });
    await expect.poll(() => read).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(week().element().textContent).toBe('none');

    change('unread');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(week().element().textContent).toBe('none');

    change([THIS_WEEK]);
    await expect.element(week()).toHaveTextContent('{"sent":1,"total":1,"goal":3}');
  });

  it('counts the week day by day too, from its first day, for the head to draw', async () => {
    show(boardOf([THIS_WEEK, LAST_WEEK]).board, () => Promise.resolve(null));
    await expect.element(week()).toHaveTextContent('{"sent":1,"total":2,"goal":null}');
    const firstDay = firstDayOf();
    // As 1 (Monday) to 7 (Sunday), where `getDay` has Sunday as 0.
    const weekday = new Date(NOW).getDay() || 7;
    const today = (weekday - firstDay + 7) % 7;
    expect(JSON.parse(week().element().getAttribute('data-days') ?? 'null')).toEqual({
      sent: Array.from({ length: 7 }, (_, index) => (index === today ? 1 : 0)),
      today,
      firstDay,
    });
  });

  it('counts the week on its own where there’s no goal, or it can’t be read', async () => {
    const logged: { level: LogLevel; message: string }[] = [];
    restore = setLogSink((level, message) => logged.push({ level, message }));
    for (const read of [() => Promise.resolve(null), () => Promise.reject(new Error('closed'))]) {
      show(boardOf([THIS_WEEK, LAST_WEEK]).board, read);
      await expect.element(week()).toHaveTextContent('{"sent":1,"total":2,"goal":null}');
      root?.unmount();
      document.body.replaceChildren();
    }
    expect(logged).toEqual([
      { level: 'error', message: 'Applications: the weekly goal couldn’t be read' },
    ]);
  });
});
