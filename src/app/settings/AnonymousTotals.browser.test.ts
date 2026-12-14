import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { SentReport } from '../../totals/send';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { AnonymousTotals } from './AnonymousTotals';
import { whenWords } from './Usage';

/* Settings' "Anonymous totals" on its own, over stand-ins for the setting and the reports sent. */

let root: Root | undefined;
let restore: (() => void) | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  restore?.();
  restore = undefined;
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 14, 10, 30).getTime();
const HOUR = 60 * 60 * 1000;

/** A report sent `hoursAgo` before now, with what it counted. */
const sentAgo = (hoursAgo: number, counts: Record<string, number> = { offers: 1 }): SentReport => ({
  sentAt: NOW - hoursAgo * HOUR,
  report: { version: '0.1.0', browser: 'chrome', os: 'mac', counts },
});

/**
 * The section over the setting as `on` says, or failing to read, and the reports as `sent` lists
 * them; each flip kept, or, `failing`, held until `fail` lets it fail, or, `refused`, answered with
 * the totals still off, as Firefox gives where the person says no. `heard` tells it of a change
 * made outside fillfree, as Firefox's add-ons manager makes.
 */
function show(
  on: boolean | Error,
  sent: readonly SentReport[] = [],
  { failing = false, refused = false } = {},
) {
  const keeps: boolean[] = [];
  const held: (() => void)[] = [];
  const watching: ((on: boolean) => void)[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(AnonymousTotals, {
        read: () => (on instanceof Error ? Promise.reject(on) : Promise.resolve(on)),
        keep: (next) => {
          keeps.push(next);
          if (!failing) return Promise.resolve(next && !refused);
          return new Promise((_, reject) => {
            held.push(() => {
              reject(new Error('DatabaseClosedError: the database is closed'));
            });
          });
        },
        watch: (changed) => {
          watching.push(changed);
          return () => watching.splice(watching.indexOf(changed), 1);
        },
        sent: () => Promise.resolve(sent),
        now: () => NOW,
      }),
    );
  });
  return {
    keeps,
    fail: () => held.shift()?.(),
    heard: (now: boolean) => {
      for (const changed of watching) changed(now);
    },
    watching,
  };
}

const SWITCH = 'Send anonymous totals once a day';
const toggle = () => page.getByRole('switch', { name: SWITCH });
const reports = () => page.getByRole('list', { name: 'Sent in the last 30 days' });

describe('settings’ anonymous totals', () => {
  it('says what goes, where, and what never does, with the switch as kept', async () => {
    show(true);

    await expect.element(page.getByRole('heading', { name: 'Anonymous totals' })).toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'totals.fillfree.app' }))
      .toHaveAttribute('href', 'https://totals.fillfree.app');
    await expect.element(toggle()).toBeChecked();
    await expect
      .element(toggle())
      .toHaveAccessibleDescription('Turning it off deletes what’s counted and not sent yet.');
    const counted = page.getByRole('list', { name: 'What’s counted' }).getByRole('listitem');
    expect(counted.elements().map((item) => item.textContent)).toEqual([
      'Forms filled on Workday, Greenhouse, Lever, Ashby, LinkedIn and other sites: started, finished, fields filled and fields left for you.',
      'Errors shown, by their code.',
      'Setup: the steps reached and finished, whether your resume was read, and the kind of AI connected.',
      'Applications sent, interviews and offers, as numbers.',
      'fillfree’s version, your browser and your computer’s system.',
    ]);
    await expect
      .element(
        page.getByText(
          'Never your name or email, anything you typed, a job title, a company, a page’s address, or an ID.',
        ),
      )
      .toBeVisible();
  });

  it('keeps a flip, off and on again', async () => {
    const { keeps } = show(true);

    await userEvent.click(page.getByText(SWITCH));
    await expect.element(toggle()).not.toBeChecked();
    expect(keeps).toEqual([false]);
    await userEvent.click(page.getByText(SWITCH));
    await expect.element(toggle()).toBeChecked();
    expect(keeps).toEqual([false, true]);
  });

  it('puts the switch back where a flip can’t be kept, saying so, with its cause logged', async () => {
    const logged: { level: LogLevel; message: string; details: unknown[] }[] = [];
    restore = setLogSink((level, message, details) => logged.push({ level, message, details }));
    const { fail } = show(true, [], { failing: true });

    await userEvent.click(page.getByText(SWITCH));
    await expect.element(toggle()).not.toBeChecked();
    fail();

    await expect.element(toggle()).toBeChecked();
    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expectReportIt('E109', 'settings');
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['error', 'Settings: the anonymous totals couldn’t be turned on or off'],
    ]);
    expect(JSON.stringify(logged[0]?.details)).toMatch(/DatabaseClosed/);
  });

  it('goes back off with nothing said where Firefox is asked and the person says no', async () => {
    const logged: string[] = [];
    restore = setLogSink((_level, message) => logged.push(message));
    const { keeps } = show(false, [], { refused: true });

    await userEvent.click(page.getByText(SWITCH));

    await expect.element(toggle()).not.toBeChecked();
    expect(keeps).toEqual([true]);
    expect(page.getByRole('alert').elements()).toHaveLength(0);
    expect(logged).toEqual([]);
    await expect.element(page.getByText('Nothing sent in the last 30 days.')).toBeVisible();
  });

  it('follows the totals turned on or off outside fillfree, and stops listening as it goes', async () => {
    const { heard, keeps, watching } = show(true);
    await expect.element(toggle()).toBeChecked();

    heard(false);
    await expect.element(toggle()).not.toBeChecked();
    await expect.element(page.getByText('Nothing sent in the last 30 days.')).toBeVisible();
    heard(true);
    await expect.element(toggle()).toBeChecked();
    expect(keeps).toEqual([]);

    root?.unmount();
    root = undefined;
    expect(watching).toHaveLength(0);
  });

  it('says where it can’t be read, with no switch and no reports', async () => {
    const logged: string[] = [];
    restore = setLogSink((_level, message) => logged.push(message));
    show(new Error('DatabaseClosedError: the database is closed'), [sentAgo(1)]);

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read these settings. Reload the page to try again.');
    await expectReportIt('E108', 'settings');
    expect(toggle().elements()).toHaveLength(0);
    expect(reports().elements()).toHaveLength(0);
    expect(logged).toEqual(['Settings: the anonymous totals couldn’t be read']);
  });

  it('lists each report sent, newest first, each opening to what it said, as it went', async () => {
    const counts = { 'fills started: Greenhouse': 3, 'fields filled: Greenhouse': 41, offers: 1 };
    show(true, [sentAgo(48), sentAgo(2, counts), sentAgo(26)]);

    const rows = reports().getByRole('button');
    await expect.element(rows.first()).toBeVisible();
    expect(rows.elements().map((row) => row.textContent)).toEqual(
      [2, 26, 48].map((hours) => whenWords(NOW - hours * HOUR, NOW)),
    );
    await expect.element(rows.first()).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(rows.first());
    await expect.element(rows.first()).toHaveAttribute('aria-expanded', 'true');
    const said = document.querySelectorAll('dl div');
    expect([...said].map((field) => [...field.children].map((part) => part.textContent))).toEqual([
      ['version', '0.1.0'],
      ['browser', 'chrome'],
      ['os', 'mac'],
      ['fills started: Greenhouse', '3'],
      ['fields filled: Greenhouse', '41'],
      ['offers', '1'],
    ]);
    const report = document.querySelector('dl');
    expect(rows.first().element().getAttribute('aria-controls')).toBe(report?.id);

    await userEvent.click(rows.first());
    expect(document.querySelectorAll('dl')).toHaveLength(0);
  });

  it('shows the latest 7, then every one sent', async () => {
    show(
      true,
      Array.from({ length: 9 }, (_, day) => sentAgo(day * 24 + 1)),
    );

    await expect.element(page.getByRole('button', { name: 'Show all 9' })).toBeVisible();
    expect(reports().getByRole('button').elements()).toHaveLength(7);
    await userEvent.click(page.getByRole('button', { name: 'Show all 9' }));
    expect(reports().getByRole('button').elements()).toHaveLength(9);
    await userEvent.click(page.getByRole('button', { name: 'Show fewer' }));
    expect(reports().getByRole('button').elements()).toHaveLength(7);
  });

  it('says nothing’s gone yet while on, and nothing in 30 days while off', async () => {
    show(true);
    await expect
      .element(
        page.getByText(
          'Nothing sent yet. The first report goes the day after fillfree counts something.',
        ),
      )
      .toBeVisible();
    root?.unmount();
    document.body.replaceChildren();

    show(false);
    await expect.element(page.getByText('Nothing sent in the last 30 days.')).toBeVisible();
    await expect.element(toggle()).not.toBeChecked();
  });
});
