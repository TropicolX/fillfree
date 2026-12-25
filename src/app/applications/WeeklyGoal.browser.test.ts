import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { contrast } from '../../ui/browser-test-contrast';
import { ApplicationsHead } from './ApplicationsHead';
import type { Card } from './board';
import { type GoalServices, useHeadGoal } from './WeeklyGoal';

/* The weekly goal in the Applications head, over a stand-in for its setting. */

let root: Root | undefined;
let restore: (() => void) | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  restore?.();
  restore = undefined;
  document.body.replaceChildren();
});

// Wednesday 16 December 2026: Monday to Saturday are this week whichever day the locale starts on.
const NOW = new Date(2026, 11, 16, 10).getTime();
const on = (date: number) => new Date(2026, 11, date, 9).getTime();

const card = (id: string, sent: boolean, at: number): Card => ({
  id,
  stage: sent ? 'applied' : 'saved',
  title: 'Fleet Planner',
  company: 'Northwind Freight',
  day: { sent, at },
  came: at,
  due: [],
});

/** Two sent this week, one last week, and one saved this week but not sent. */
const CARDS = [
  card('a', true, on(14)),
  card('b', true, on(15)),
  card('c', true, on(9)),
  card('d', false, on(15)),
];

function Head({ services }: { services: GoalServices }) {
  const goal = useHeadGoal(services);
  return createElement(ApplicationsHead, {
    shown: CARDS,
    now: NOW,
    goal,
    onAdd: () => undefined,
    onImport: () => undefined,
  });
}

/**
 * The head with the goal over `kept` (never read where it's "waiting"), each keep asked kept in
 * `keeps`, failing where `failing` says.
 */
function show(kept: number | null | Error | 'waiting', { failing = false } = {}) {
  const keeps: (number | null)[] = [];
  const services: GoalServices = {
    read: () =>
      kept === 'waiting'
        ? new Promise(() => undefined)
        : kept instanceof Error
          ? Promise.reject(kept)
          : Promise.resolve(kept),
    keep: (goal) => {
      keeps.push(goal);
      return failing
        ? Promise.reject(new Error('DatabaseClosedError: the database is closed'))
        : Promise.resolve();
    },
  };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(Head, { services }),
      ),
    );
  });
  return { keeps };
}

const head = () => page.getByRole('banner');
const field = () => head().getByRole('textbox', { name: 'Applications a week' });
/** The week's words, under the head's sentence. */
const week = (words: string) => head().getByText(words, { exact: true });
/** The states of the week's bar's segments, in order. */
const segments = () =>
  [...head().element().querySelectorAll('[data-state]')].map((each) =>
    each.getAttribute('data-state'),
  );
/** The head's sentence, the paragraph after its line. */
const sentence = () => head().element().querySelectorAll('p')[1]?.textContent;
const logs = () => {
  const logged: { level: LogLevel; message: string; details: unknown[] }[] = [];
  restore = setLogSink((level, message, details) => logged.push({ level, message, details }));
  return logged;
};

describe('the weekly goal in the Applications head', () => {
  it('with none set, offers one ending the week’s line, and sets it in its place', async () => {
    const { keeps } = show(null);

    await expect.element(week('2 this week')).toBeVisible();
    const set = head().getByRole('button', { name: 'Set a weekly goal' });
    // Under the week's words, in their size, as it's about the week; not among the ways.
    const said = week('2 this week').element().closest('p');
    expect(said?.nextElementSibling).toBe(set.element());
    expect(set.element().getBoundingClientRect().left).toBeCloseTo(
      said?.getBoundingClientRect().left ?? 0,
      0,
    );
    expect(getComputedStyle(set.element()).fontSize).toBe(
      getComputedStyle(week('2 this week').element()).fontSize,
    );
    await userEvent.click(set);
    await expect.element(field()).toHaveFocus();
    await expect
      .element(field())
      .toHaveAccessibleDescription('How many you’d like to send. You can change it any time.');
    // The form stands in the week's place, with nothing to remove yet; the ways stay.
    expect(week('2 this week').elements()).toHaveLength(0);
    await expect.element(head().getByRole('button', { name: 'Add an application' })).toBeVisible();
    expect(head().getByRole('button', { name: 'Remove goal' }).elements()).toHaveLength(0);
    await userEvent.keyboard('10{Enter}');

    await expect.element(week('2 of 10 this week')).toBeVisible();
    expect(keeps).toEqual([10]);
    await expect.element(head().getByRole('button', { name: 'Change the goal' })).toHaveFocus();
    expect(field().elements()).toHaveLength(0);
    await expect.element(head().getByRole('button', { name: 'Add an application' })).toBeVisible();
  });

  it('draws its box as a field on the ground is: in dark, the ground lifted with white words', async () => {
    document.documentElement.dataset['theme'] = 'dark';
    onTestFinished(() => {
      delete document.documentElement.dataset['theme'];
    });
    show(null);
    await userEvent.click(head().getByRole('button', { name: 'Set a weekly goal' }));
    await expect.element(field()).toHaveFocus();

    const box = getComputedStyle(field().element());
    expect(box.backgroundColor).toBe('rgb(47, 58, 197)');
    expect(box.color).toBe('rgb(255, 255, 255)');
    expect(box.borderTopColor).toBe('rgb(227, 230, 255)');
  });

  it('counts this week’s sent applications against it, the bar filled to the share', async () => {
    show(10);

    await expect.element(week('2 of 10 this week')).toBeVisible();
    // A segment a sent application to make: the first two filled.
    expect(segments()).toEqual(['done', 'done', ...Array<string>(8).fill('upcoming')]);
    expect(sentence()).not.toMatch(/Goal met/);
    // Done filled in the ground's text; one to make an empty ring that reads on the ground.
    const ground = getComputedStyle(head().element()).backgroundColor;
    const done = head().element().querySelector('[data-state="done"]');
    const to = head().element().querySelector('[data-state="upcoming"]');
    if (done === null || to === null) throw new Error('No segments.');
    expect(getComputedStyle(done).backgroundColor).toBe('rgb(255, 255, 255)');
    expect(getComputedStyle(to).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    const ring = /^(rgb\([^)]*\))/u.exec(getComputedStyle(to).boxShadow)?.[1] ?? '';
    expect(contrast(ring, ground)).toBeGreaterThanOrEqual(3);
  });

  it('says the goal met in the week’s words, and past it, every segment filled', async () => {
    show(2);

    await expect.element(week('2 of 2 this week, goal met')).toBeVisible();
    expect(segments()).toEqual(['done', 'done']);
    root?.unmount();
    show(1);

    await expect.element(week('2 of 1 this week, goal met')).toBeVisible();
    expect(segments()).toEqual(['done']);
  });

  it('draws a goal past 15 as one bar filled to its share, as segments that thin don’t read', async () => {
    show(40);

    await expect.element(week('2 of 40 this week')).toBeVisible();
    expect(segments()).toEqual([]);
    const share = head().element().querySelector<HTMLElement>('[style*="--share"]');
    expect(share?.style.getPropertyValue('--share')).toBe('5%');
  });

  it('changes the goal, or removes it, from “Change the goal”', async () => {
    const { keeps } = show(10);

    await userEvent.click(head().getByRole('button', { name: 'Change the goal' }));
    await expect.element(field()).toHaveValue('10');
    await userEvent.fill(field(), '5');
    await userEvent.click(head().getByRole('button', { name: 'Save goal' }));
    await expect.element(week('2 of 5 this week')).toBeVisible();

    await userEvent.click(head().getByRole('button', { name: 'Change the goal' }));
    await userEvent.click(head().getByRole('button', { name: 'Remove goal' }));
    await expect.element(head().getByRole('button', { name: 'Set a weekly goal' })).toHaveFocus();
    await expect.element(week('2 this week')).toBeVisible();
    expect(keeps).toEqual([5, null]);
  });

  it('says a number it can’t take under the field, and keeps nothing', async () => {
    const { keeps } = show(null);

    await userEvent.click(head().getByRole('button', { name: 'Set a weekly goal' }));
    for (const wrong of ['0', '101', '2.5']) {
      await userEvent.fill(field(), wrong);
      await userEvent.keyboard('{Enter}');
      await expect
        .element(field())
        .toHaveAccessibleDescription(/Enter a whole number from 1 to 100\./);
    }
    expect(keeps).toEqual([]);
    // Put right, it says so no more.
    await userEvent.fill(field(), '12');
    await expect
      .element(field())
      .toHaveAccessibleDescription('How many you’d like to send. You can change it any time.');
  });

  it('leaves it as it was with Escape or “Cancel”, focus back on the link', async () => {
    const { keeps } = show(10);

    await userEvent.click(head().getByRole('button', { name: 'Change the goal' }));
    await userEvent.fill(field(), '40');
    await userEvent.keyboard('{Escape}');
    await expect.element(head().getByRole('button', { name: 'Change the goal' })).toHaveFocus();
    await expect.element(week('2 of 10 this week')).toBeVisible();

    await userEvent.click(head().getByRole('button', { name: 'Change the goal' }));
    await userEvent.click(head().getByRole('button', { name: 'Cancel' }));
    await expect.element(head().getByRole('button', { name: 'Change the goal' })).toHaveFocus();
    expect(keeps).toEqual([]);
  });

  it('keeps the form open where a goal can’t be kept, saying so, with its cause logged', async () => {
    const logged = logs();
    show(null, { failing: true });

    await userEvent.click(head().getByRole('button', { name: 'Set a weekly goal' }));
    await userEvent.keyboard('10{Enter}');

    await expect
      .element(head().getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save your goal. Try again.');
    await expectReportIt('E166', 'applications');
    await expect.element(field()).toHaveValue('10');
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['error', 'Applications: the weekly goal wasn’t kept'],
    ]);
    expect(JSON.stringify(logged[0]?.details)).toMatch(/DatabaseClosed/);
  });

  it('counts the week on its own where the goal can’t be read, with the cause logged', async () => {
    const logged = logs();
    show(new Error('DatabaseClosedError: the database is closed'));

    await expect.element(week('2 this week')).toBeVisible();
    expect(logged.map(({ message }) => message)).toEqual([
      'Applications: the weekly goal couldn’t be read',
    ]);
    expect(head().getByRole('button', { name: /goal/ }).elements()).toHaveLength(0);
    await expect.element(head().getByRole('button', { name: 'Add an application' })).toBeVisible();
  });

  it('holds the line’s place while the goal is read', async () => {
    show('waiting');

    await expect.element(head().getByRole('heading', { name: 'Applications' })).toBeVisible();
    // Settled: the line would be on the page by now.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      head()
        .getByText(/this week|in play/)
        .elements(),
    ).toHaveLength(0);
  });
});
