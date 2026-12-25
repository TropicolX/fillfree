import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink } from '../../lib/logger';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ThemeProvider } from '../theme';
import { AnonymousTotals } from './AnonymousTotals';
import { Appearance } from './Appearance';
import { ApplyingForYou, type AgentSettings } from './ApplyingForYou';
import { Reminders } from './Reminders';
import { SavedScope } from './Saved';

/* "Saved" beside what was changed, over sections of Settings with stand-ins for what they keep. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const AS_KEPT: AgentSettings = { mode: 'review-before-submit', dailyCap: 10, atOnce: 2 };

/** A change being kept: `keep` settles it, `fail` turns it down. */
interface Pending {
  keep: (value?: unknown) => void;
  fail: () => void;
}

/** Four sections under one scope, each change held until the test settles it, oldest first. */
function show() {
  const pending: Pending[] = [];
  const held = <T>() =>
    new Promise<T>((resolve, reject) => {
      pending.push({
        keep: (value) => {
          resolve(value as T);
        },
        fail: () => {
          reject(new Error('DatabaseClosedError: the database is closed'));
        },
      });
    });
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(ThemeProvider, {
        initial: 'light',
        settings: { set: () => held<undefined>() },
        children: createElement(SavedScope, {
          children: createElement(
            Fragment,
            null,
            createElement(ApplyingForYou, {
              read: () => Promise.resolve(AS_KEPT),
              chooseMode: () => held<undefined>(),
              setDailyCap: () => held<undefined>(),
              setAtOnce: () => held<undefined>(),
            }),
            createElement(Reminders, { read: () => Promise.resolve(true), keep: () => held() }),
            createElement(Appearance),
            createElement(AnonymousTotals, {
              read: () => Promise.resolve(false),
              keep: () => held<boolean>(),
              sent: () => Promise.resolve([]),
            }),
          ),
        }),
      }),
    );
  });
  const next = () => {
    const first = pending.shift();
    if (first === undefined) throw new Error('No change is being kept');
    return first;
  };
  return {
    keep: (value?: unknown) => {
      next().keep(value);
    },
    fail: () => {
      next().fail();
    },
  };
}

const press = (words: string) => userEvent.click(page.getByText(words, { exact: true }));
/** What "Saved" is beside, for the eye: the words of the control or the row each one is in. */
const savedBeside = () =>
  [...document.querySelectorAll('[aria-hidden="true"]')]
    .filter((mark) => mark.textContent === 'Saved' && mark.parentElement !== null)
    .map((mark) => mark.parentElement?.textContent);
/** What's read out. */
const said = () => page.getByRole('status').element().textContent;

describe('“Saved”, where they pressed', () => {
  it('comes once the change is kept, at the end of the chosen one’s words, and is read out', async () => {
    const { keep } = show();
    await press('Submit for me');
    await expect.element(page.getByRole('radio', { name: 'Submit for me' })).toBeChecked();
    // Lit, but not kept yet.
    expect(savedBeside()).toEqual([]);
    expect(said()).toBe('');

    keep();
    await expect.poll(savedBeside).toEqual(['Submit for meSaved']);
    expect(said()).toBe('Saved');
    // Out of the control's own name.
    await expect
      .element(page.getByRole('radio', { name: 'Submit for me', exact: true }))
      .toBeChecked();
  });

  it('is only at the last thing changed, and goes as the next change starts', async () => {
    const { keep } = show();
    await press('Submit for me');
    keep();
    await expect.poll(savedBeside).toEqual(['Submit for meSaved']);

    await press('Remind me when a next step is due');
    await expect.poll(savedBeside).toEqual([]);
    keep();
    await expect.poll(savedBeside).toEqual(['Remind me when a next step is dueSaved']);
    expect(said()).toBe('Saved');
  });

  it('isn’t said of a change kept after they’ve gone on to another', async () => {
    const { keep } = show();
    await press('Three');
    await press('Remind me when a next step is due');
    // The first is kept now, the second still being kept.
    keep();
    await new Promise((drawn) => {
      requestAnimationFrame(() => requestAnimationFrame(drawn));
    });
    expect(savedBeside()).toEqual([]);
    keep();
    await expect.poll(savedBeside).toEqual(['Remind me when a next step is dueSaved']);
  });

  it('is beside the daily limit’s box once a number typed is kept', async () => {
    const { keep } = show();
    await press('Submit for me');
    keep();
    const limit = page.getByRole('textbox', { name: 'Daily limit' });
    await userEvent.fill(limit, '20');
    await userEvent.tab();
    keep();
    await expect.poll(savedBeside).toHaveLength(1);
    const mark = [...document.querySelectorAll('[aria-hidden="true"]')].find(
      ({ textContent }) => textContent === 'Saved',
    );
    const at = mark?.getBoundingClientRect();
    const box = limit.element().getBoundingClientRect();
    expect(at?.left).toBeGreaterThan(box.right);
    expect(at?.left).toBeLessThan(box.right + 24);
  });

  it('isn’t said where the browser’s own question was answered with a no', async () => {
    const { keep } = show();
    await press('Send anonymous totals once a day');
    keep(false);
    await expect
      .element(page.getByRole('switch', { name: 'Send anonymous totals once a day' }))
      .not.toBeChecked();
    expect(savedBeside()).toEqual([]);
    expect(said()).toBe('');
  });
});

describe('Appearance', () => {
  const theme = () => document.documentElement.dataset['theme'];

  it('takes a theme at once, and says so once it’s kept', async () => {
    const { keep } = show();
    await press('Dark');
    expect(theme()).toBe('dark');
    expect(savedBeside()).toEqual([]);
    keep();
    await expect.poll(savedBeside).toHaveLength(1);
  });

  it('goes back to the theme it had where one doesn’t save, and says so', async () => {
    onTestFinished(setLogSink(() => undefined));
    const { fail } = show();
    await press('Dark');
    fail();
    await expect.element(page.getByText('That didn’t save. Try again.')).toBeVisible();
    expect(theme()).toBe('light');
    await expect.element(page.getByRole('radio', { name: 'Light' })).toBeChecked();
    expect(savedBeside()).toEqual([]);
    await expectReportIt('E109', 'settings');
  });

  it('says nothing of one that didn’t save once a newer one is chosen, which stands', async () => {
    onTestFinished(setLogSink(() => undefined));
    const { fail, keep } = show();
    await press('Dark');
    await press('System');
    fail();
    keep();
    await expect.poll(savedBeside).toHaveLength(1);
    await expect.element(page.getByRole('radio', { name: 'System' })).toBeChecked();
    expect(page.getByText('That didn’t save. Try again.').query()).toBeNull();
  });
});

describe('Applying for you, where one doesn’t save', () => {
  /** How many at once with "Saved" beside it: the control's, as its pills are one control. */
  const AT_ONCE = 'OneTwoThreeSaved';

  it('goes back to what was kept, and says so, leaving the others as they are', async () => {
    const { fail, keep } = show();
    await press('Review every step');
    await press('Three');
    fail();
    await expect.element(page.getByText('That didn’t save. Try again.')).toBeVisible();
    await expect.element(page.getByRole('radio', { name: 'Review before submit' })).toBeChecked();
    await expect.element(page.getByRole('radio', { name: 'Three' })).toBeChecked();
    keep();
    await expect.poll(savedBeside).toEqual([AT_ONCE]);
  });

  it('says nothing of one once a newer one is chosen, which stands', async () => {
    const { fail, keep } = show();
    await press('Three');
    await press('One');
    fail();
    keep();
    await expect.poll(savedBeside).toEqual([AT_ONCE]);
    await expect.element(page.getByRole('radio', { name: 'One' })).toBeChecked();
    expect(page.getByText('That didn’t save. Try again.').query()).toBeNull();
  });

  it('goes back to the last one kept, where two in a row don’t save', async () => {
    const { fail, keep } = show();
    await press('Three');
    keep();
    await expect.poll(savedBeside).toEqual([AT_ONCE]);
    await expect.element(page.getByRole('radio', { name: 'Three' })).toBeChecked();
    await press('One');
    await press('Two');
    fail();
    fail();
    await expect.element(page.getByRole('radio', { name: 'Three' })).toBeChecked();
    await expect.element(page.getByText('That didn’t save. Try again.')).toBeVisible();
    expect(savedBeside()).toEqual([]);
  });
});
