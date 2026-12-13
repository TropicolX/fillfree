import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Card } from './board';
import { WeeklyGoal } from './WeeklyGoal';

/* The weekly goal at the head of the board, over a stand-in for its setting. */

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

/** The goal over `kept`, each keep asked kept in `keeps`, failing where `failing` says. */
function show(kept: number | null | Error, { failing = false, cards = CARDS } = {}) {
  const keeps: (number | null)[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(WeeklyGoal, {
          cards,
          now: NOW,
          read: () => (kept instanceof Error ? Promise.reject(kept) : Promise.resolve(kept)),
          keep: (goal) => {
            keeps.push(goal);
            return failing
              ? Promise.reject(new Error('DatabaseClosedError: the database is closed'))
              : Promise.resolve();
          },
        }),
      ),
    );
  });
  return { keeps };
}

const field = () => page.getByRole('textbox', { name: 'Applications a week' });
const logs = () => {
  const logged: { level: LogLevel; message: string; details: unknown[] }[] = [];
  restore = setLogSink((level, message, details) => logged.push({ level, message, details }));
  return logged;
};

describe('the weekly goal', () => {
  it('with none set, offers one, and sets it in the line’s place', async () => {
    const { keeps } = show(null);

    await userEvent.click(page.getByRole('button', { name: 'Set a weekly goal' }));
    await expect.element(field()).toHaveFocus();
    await expect
      .element(field())
      .toHaveAccessibleDescription('How many you’d like to send. You can change it any time.');
    // Nothing to remove yet.
    expect(page.getByRole('button', { name: 'Remove goal' }).elements()).toHaveLength(0);
    await userEvent.keyboard('10{Enter}');

    await expect
      .element(page.getByText('This week: 2 of 10 applications sent'))
      .toBeInTheDocument();
    expect(keeps).toEqual([10]);
    await expect.element(page.getByRole('button', { name: 'Change' })).toHaveFocus();
    expect(field().elements()).toHaveLength(0);
  });

  it('counts this week’s sent applications against it, the bar filled to the share', async () => {
    show(10);

    await expect
      .element(page.getByText('This week: 2 of 10 applications sent'))
      .toBeInTheDocument();
    const fill = document.querySelector<HTMLElement>('[aria-hidden="true"] > div');
    expect(fill?.style.inlineSize).toBe('20%');
    expect(page.getByText(/Goal met/).elements()).toHaveLength(0);
  });

  it('says the goal met, with the tick, and past it, a full bar', async () => {
    show(2);

    await expect
      .element(page.getByText('This week: 2 of 2 applications sent. Goal met.'))
      .toBeInTheDocument();
    expect(document.querySelectorAll('svg')).toHaveLength(1);
    root?.unmount();
    show(1);

    await expect
      .element(page.getByText('This week: 2 of 1 application sent. Goal met.'))
      .toBeInTheDocument();
    const fill = document.querySelector<HTMLElement>('[aria-hidden="true"] > div');
    expect(fill?.style.inlineSize).toBe('100%');
  });

  it('changes the goal, or removes it, from “Change”', async () => {
    const { keeps } = show(10);

    await userEvent.click(page.getByRole('button', { name: 'Change' }));
    await expect.element(field()).toHaveValue('10');
    await userEvent.fill(field(), '5');
    await userEvent.click(page.getByRole('button', { name: 'Save goal' }));
    await expect.element(page.getByText('This week: 2 of 5 applications sent')).toBeInTheDocument();

    await userEvent.click(page.getByRole('button', { name: 'Change' }));
    await userEvent.click(page.getByRole('button', { name: 'Remove goal' }));
    await expect.element(page.getByRole('button', { name: 'Set a weekly goal' })).toHaveFocus();
    expect(keeps).toEqual([5, null]);
  });

  it('says a number it can’t take under the field, and keeps nothing', async () => {
    const { keeps } = show(null);

    await userEvent.click(page.getByRole('button', { name: 'Set a weekly goal' }));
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

  it('leaves it as it was with Escape or “Cancel”, focus back on what opened it', async () => {
    const { keeps } = show(10);

    await userEvent.click(page.getByRole('button', { name: 'Change' }));
    await userEvent.fill(field(), '40');
    await userEvent.keyboard('{Escape}');
    await expect.element(page.getByRole('button', { name: 'Change' })).toHaveFocus();
    await expect
      .element(page.getByText('This week: 2 of 10 applications sent'))
      .toBeInTheDocument();

    await userEvent.click(page.getByRole('button', { name: 'Change' }));
    await userEvent.click(page.getByRole('button', { name: 'Cancel' }));
    await expect.element(page.getByRole('button', { name: 'Change' })).toHaveFocus();
    expect(keeps).toEqual([]);
  });

  it('keeps the form open where a goal can’t be kept, saying so, with its cause logged', async () => {
    const logged = logs();
    show(null, { failing: true });

    await userEvent.click(page.getByRole('button', { name: 'Set a weekly goal' }));
    await userEvent.keyboard('10{Enter}');

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save your goal. Try again.');
    await expectReportIt('E166', 'applications');
    await expect.element(field()).toHaveValue('10');
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['error', 'Applications: the weekly goal wasn’t kept'],
    ]);
    expect(JSON.stringify(logged[0]?.details)).toMatch(/DatabaseClosed/);
  });

  it('shows nothing where the goal can’t be read, with the cause logged', async () => {
    const logged = logs();
    show(new Error('DatabaseClosedError: the database is closed'));

    await expect
      .poll(() => logged.map(({ message }) => message))
      .toEqual(['Applications: the weekly goal couldn’t be read']);
    // Settled: what the failed read shows is on the page by now.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.body.textContent).toBe('');
  });
});
