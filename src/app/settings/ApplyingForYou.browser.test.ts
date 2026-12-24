import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Mode } from '../../agent/policy';
import { expectReportIt } from '../../errors/report-it.fixture';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ApplyingForYou, capOf, type AgentSettings } from './ApplyingForYou';

/* Settings' "Applying for you" on its own, over a stand-in for the settings it keeps. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The section over these settings, with what it was told to keep, and saves that fail if said. */
function show(
  settings: AgentSettings = { mode: 'review-before-submit', dailyCap: 10, atOnce: 2 },
  { failing = false, unreadable = false } = {},
) {
  const kept: (Mode | number)[] = [];
  const keep = (value: Mode | number) => {
    kept.push(value);
    return failing ? Promise.reject(new Error('IndexedDB closed')) : Promise.resolve();
  };
  const read = () =>
    unreadable ? Promise.reject(new Error('IndexedDB closed')) : Promise.resolve(settings);
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(ApplyingForYou, {
        read,
        chooseMode: keep,
        setDailyCap: keep,
        setAtOnce: keep,
      }),
    );
  });
  return { kept };
}

const choice = (name: string) => page.getByRole('radio', { name });
/** Chooses one by its words, as a person does: the radio itself is hidden behind its ring. */
const press = (name: string) => userEvent.click(page.getByText(name, { exact: true }));
const limit = () => page.getByRole('textbox', { name: 'Daily limit' });

describe('settings’ “Applying for you”', () => {
  it('shows how far fillfree goes, each choice with what it means, and keeps a new one', async () => {
    const { kept } = show();

    await expect.element(choice('Review before submit')).toBeChecked();
    await expect
      .element(choice('Review every step'))
      .toHaveAccessibleDescription(
        'It puts in what your profile and saved answers cover, then asks for your OK before each step.',
      );
    await expect
      .element(choice('Submit for me'))
      .toHaveAccessibleDescription(/^It submits for you on Greenhouse, Lever, Ashby/);
    // The daily limit is only for submitting for them.
    await expect.element(limit()).not.toBeInTheDocument();

    await press('Review every step');

    await expect.element(choice('Review every step')).toBeChecked();
    expect(kept).toEqual(['review-every-step']);
  });

  it('opens on what the panel’s button does, in that button’s words', async () => {
    show();

    await expect
      .element(
        page.getByText(
          'When fillfree fills and answers an application with your AI, it goes as far as you choose.',
        ),
      )
      .toBeVisible();
  });

  it('asks for a daily limit under “Submit for me”, and keeps only a whole number from 1 to 50', async () => {
    const { kept } = show();
    await press('Submit for me');
    await expect.element(limit()).toHaveValue('10');
    await expect.element(limit()).toHaveAccessibleDescription('From 1 to 50 applications a day.');

    await userEvent.fill(limit(), '51');
    await userEvent.tab();
    await expect.element(limit()).toHaveAccessibleDescription('Enter a whole number from 1 to 50.');
    await expect.element(limit()).toHaveValue('51');
    await userEvent.fill(limit(), '3');
    await userEvent.keyboard('{Enter}');

    await expect.element(limit()).toHaveAccessibleDescription('From 1 to 50 applications a day.');
    expect(kept).toEqual(['auto-submit', 3]);
    // Leaving it as it is keeps nothing more.
    await userEvent.tab();
    expect(kept).toEqual(['auto-submit', 3]);
  });

  it('shows the limit the person set when they come back', async () => {
    show({ mode: 'auto-submit', dailyCap: 25, atOnce: 3 });

    await expect.element(choice('Submit for me')).toBeChecked();
    await expect.element(limit()).toHaveValue('25');
    await expect.element(choice('Three')).toBeChecked();
  });

  it('shows how many the queue applies to at once, two until the person says, and keeps a new one', async () => {
    const { kept } = show();

    const atOnce = page.getByRole('radiogroup', { name: 'How many queued applications at once' });
    await expect.element(choice('Two')).toBeChecked();
    await expect.element(atOnce).toHaveAccessibleDescription('fillfree’s usual pace.');

    await press('Three');

    await expect.element(choice('Three')).toBeChecked();
    // Only the one chosen is said, as it's chosen.
    await expect.element(atOnce).toHaveAccessibleDescription('Quickest, where your AI keeps up.');
    await expect.element(page.getByText('fillfree’s usual pace.')).not.toBeInTheDocument();
    expect(kept).toEqual([3]);
  });

  it('puts the choice back and says so when it doesn’t save', async () => {
    show(undefined, { failing: true });
    await press('Submit for me');

    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expectReportIt('E109', 'settings');
    await expect.element(choice('Review before submit')).toBeChecked();
  });

  it('says so when the settings can’t be read, and offers nothing to change', async () => {
    show(undefined, { unreadable: true });

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read these settings. Reload the page to try again.');
    await expectReportIt('E108', 'settings');
    await expect.element(page.getByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('takes a limit as a whole number from 1 to 50, and nothing else', () => {
    expect([' 7 ', '1', '50'].map(capOf)).toEqual([7, 1, 50]);
    expect(['0', '51', '2.5', '-3', '1e1', '', 'ten', '0010'].map(capOf)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});
