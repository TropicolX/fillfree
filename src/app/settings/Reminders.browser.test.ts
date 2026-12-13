import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { Reminders } from './Reminders';

/* Settings' "Reminders" on its own, over a stand-in for the setting. */

let root: Root | undefined;
let restore: (() => void) | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  restore?.();
  restore = undefined;
  document.body.replaceChildren();
});

/**
 * The section over the setting as `kept` says, each flip kept, or, `failing`, each after the first
 * `keptBefore` held until `fail` lets the first held one fail.
 */
function show(kept: boolean | Error, { failing = false, keptBefore = 0 } = {}) {
  const keeps: boolean[] = [];
  const held: (() => void)[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(Reminders, {
        read: () => (kept instanceof Error ? Promise.reject(kept) : Promise.resolve(kept)),
        keep: (on) => {
          keeps.push(on);
          if (!failing || keeps.length <= keptBefore) return Promise.resolve();
          return new Promise((_, reject) => {
            held.push(() => {
              reject(new Error('DatabaseClosedError: the database is closed'));
            });
          });
        },
      }),
    );
  });
  return { keeps, fail: () => held.shift()?.() };
}

const toggle = () => page.getByRole('switch', { name: 'Remind me when a next step is due' });

describe('settings’ reminders', () => {
  it('shows the switch as kept, says what it does, and keeps a flip', async () => {
    const { keeps } = show(true);

    await expect.element(page.getByRole('heading', { name: 'Reminders' })).toBeVisible();
    await expect.element(toggle()).toBeChecked();
    await expect
      .element(toggle())
      .toHaveAccessibleDescription('A browser notification at 9:00 on the day it’s due.');
    await userEvent.click(page.getByText('Remind me when a next step is due'));

    await expect.element(toggle()).not.toBeChecked();
    expect(keeps).toEqual([false]);
    await userEvent.click(page.getByText('Remind me when a next step is due'));
    await expect.element(toggle()).toBeChecked();
    expect(keeps).toEqual([false, true]);
  });

  it('puts the switch back where a flip can’t be kept, saying so, with its cause logged', async () => {
    const logged: { level: LogLevel; message: string; details: unknown[] }[] = [];
    restore = setLogSink((level, message, details) => logged.push({ level, message, details }));
    const { fail } = show(true, { failing: true });

    await userEvent.click(page.getByText('Remind me when a next step is due'));
    await expect.element(toggle()).not.toBeChecked();
    fail();

    await expect.element(toggle()).toBeChecked();
    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expectReportIt('E109', 'settings');
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['error', 'Settings: reminders couldn’t be turned on or off'],
    ]);
    expect(JSON.stringify(logged[0]?.details)).toMatch(/DatabaseClosed/);
  });

  it('leaves the last flip where an earlier one fails, and goes back to what’s kept if it fails too', async () => {
    const { fail } = show(true, { failing: true });

    await userEvent.click(page.getByText('Remind me when a next step is due'));
    await userEvent.click(page.getByText('Remind me when a next step is due'));
    await expect.element(toggle()).toBeChecked();
    fail();

    // The first flip's failure is past: the second, on, still stands, and nothing is said yet.
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect.element(toggle()).toBeChecked();
    expect(page.getByRole('alert').elements()).toHaveLength(0);

    // The second fails too: on is what's kept, as nothing since saved.
    fail();
    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expect.element(toggle()).toBeChecked();
  });

  it('puts a failed flip back to the one before it that was kept', async () => {
    const { fail } = show(true, { failing: true, keptBefore: 1 });

    await userEvent.click(page.getByText('Remind me when a next step is due'));
    await userEvent.click(page.getByText('Remind me when a next step is due'));
    await expect.element(toggle()).toBeChecked();
    fail();

    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expect.element(toggle()).not.toBeChecked();
  });

  it('says where it can’t be read, with no switch to flip', async () => {
    show(new Error('DatabaseClosedError: the database is closed'));

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read these settings. Reload the page to try again.');
    await expectReportIt('E108', 'settings');
    expect(toggle().elements()).toHaveLength(0);
  });
});
