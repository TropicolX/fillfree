import { createElement, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { Step } from '../../tracker/record';
import { shortDay } from '../short-day';
import type { ApplicationChanges } from './application-changes';
import { NextSteps } from './NextSteps';

/* An application's next steps on its page, over a made-up application's steps. */

/** What's logged as each test runs, with the cause's words as the logger passes an error on. */
let logged: { level: LogLevel; message: string; cause?: unknown }[] = [];
const restoreLog = setLogSink((level, message, details) => {
  const [cause] = details;
  logged.push({
    level,
    message,
    ...(typeof cause === 'object' && cause !== null && 'message' in cause
      ? { cause: cause.message }
      : {}),
  });
});
afterAll(restoreLog);

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  logged = [];
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const HOUR = 60 * 60 * 1000;
const day = (date: number) => shortDay(new Date(2026, 11, date).getTime(), NOW);

const step = (id: string, words: string, over: Partial<Step> = {}): Step => ({
  id,
  words,
  at: NOW - 10 * HOUR,
  ...over,
});

type Add = (id: string, list: 'steps', item: Omit<Step, 'id'>) => Promise<Step | undefined>;
type Replace = (id: string, list: 'steps', item: Step) => Promise<boolean>;

/**
 * Its steps, kept as the record would keep them and shown again as they change, as the page's
 * reading does; `add` and `replace` may be given their own ways to fail.
 */
function show({
  steps = [],
  add,
  replace,
}: {
  steps?: readonly Step[];
  add?: (kept: () => Step[], set: (next: Step[]) => void) => Add;
  replace?: (kept: () => Step[], set: (next: Step[]) => void) => Replace;
} = {}) {
  let kept = [...steps];
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const set = (next: Step[]) => {
    kept = next;
    for (const each of listeners) each();
  };
  let made = 0;
  const adding = vi.fn<Add>(
    add?.(() => kept, set) ??
      ((_id, _list, item) => {
        made += 1;
        const added = { ...item, id: `new-${String(made)}` };
        set([...kept, added]);
        return Promise.resolve(added);
      }),
  );
  const replacing = vi.fn<Replace>(
    replace?.(() => kept, set) ??
      ((_id, _list, item) => {
        set(kept.map((each) => (each.id === item.id ? item : each)));
        return Promise.resolve(true);
      }),
  );
  const changes = { add: adding, replace: replacing } as unknown as Pick<
    ApplicationChanges,
    'add' | 'replace'
  >;
  function Shown() {
    const now = useSyncExternalStore(subscribe, () => kept);
    return createElement(NextSteps, { id: 'a1', steps: now, changes, now: NOW });
  }
  const host = document.createElement('div');
  host.style.width = '600px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement('section', { 'aria-label': 'Next steps' }, createElement(Shown)),
      ),
    );
  });
  return { add: adding, replace: replacing };
}

const box = (name: string) => page.getByRole('checkbox', { name });
const field = () => page.getByRole('textbox', { name: 'Add a next step' });
/** Ticks or unticks a step as a person does, by its row: the box itself is drawn, not shown. */
const press = (name: string) => {
  const shown = box(name).element();
  return userEvent.click(shown.closest('label') ?? shown);
};
/** Each step's name, in the order shown: its label's words without what's hidden from it. */
const named = () =>
  page
    .getByRole('checkbox')
    .elements()
    .map((each) => {
      const label = (each as HTMLInputElement).labels?.[0]?.cloneNode(true);
      if (!(label instanceof HTMLElement)) return undefined;
      for (const hidden of label.querySelectorAll('[aria-hidden]')) hidden.remove();
      return label.textContent;
    });

describe('an application’s next steps', () => {
  it('lists what’s left by its day, each with its day under it, and what’s done closed', async () => {
    show({
      steps: [
        step('call', 'Call the recruiter back'),
        step('form', 'Send the right-to-work form', { due: '2026-12-18' }),
        step('thank', 'Send a thank-you note', { due: '2026-12-10' }),
        step('read', 'Read the fleet report', { doneAt: NOW - HOUR }),
      ],
    });

    await expect.element(box('Send a thank-you note')).toBeVisible();
    expect(named()).toEqual([
      'Send a thank-you note',
      'Send the right-to-work form',
      'Call the recruiter back',
    ]);
    await expect
      .element(box('Send the right-to-work form'))
      .toHaveAccessibleDescription(`Due ${day(18)}`);
    const overdue = page.getByText(`Overdue since ${day(10)}`);
    await expect.element(box('Send a thank-you note')).not.toBeChecked();
    expect(getComputedStyle(overdue.element()).color).not.toBe(
      getComputedStyle(page.getByText(`Due ${day(18)}`).element()).color,
    );

    const toggle = page.getByRole('button', { name: 'Show done steps (1)' });
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect.element(box('Read the fleet report')).not.toBeInTheDocument();
    await toggle.click();
    await expect.element(box('Read the fleet report')).toBeChecked();
    await expect
      .element(page.getByRole('button', { name: 'Hide done steps' }))
      .toHaveAttribute('aria-expanded', 'true');
  });

  it('ticks a step, which goes under what’s done, focus going to the step in its place', async () => {
    const { replace } = show({
      steps: [
        step('thank', 'Send a thank-you note', { due: '2026-12-14' }),
        step('form', 'Send the right-to-work form', { due: '2026-12-18' }),
      ],
    });

    await press('Send a thank-you note');
    await expect.element(box('Send a thank-you note')).not.toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith(
      'a1',
      'steps',
      expect.objectContaining({ id: 'thank', doneAt: expect.any(Number) as number }),
    );
    await expect.element(box('Send the right-to-work form')).toHaveFocus();
    await expect.element(page.getByRole('button', { name: 'Show done steps (1)' })).toBeVisible();
  });

  it('from the keyboard, sends focus to the step before where none follows, then to the add row', async () => {
    show({
      steps: [
        step('thank', 'Send a thank-you note', { due: '2026-12-14' }),
        step('form', 'Send the right-to-work form', { due: '2026-12-18' }),
      ],
    });

    box('Send the right-to-work form').element().focus();
    await userEvent.keyboard(' ');
    await expect.element(box('Send a thank-you note')).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect.element(field()).toHaveFocus();
    await expect.element(page.getByText('Nothing next yet.')).toBeVisible();
  });

  it('unticks a done step, which goes back with focus on it', async () => {
    const { replace } = show({
      steps: [
        step('call', 'Call the recruiter back'),
        step('read', 'Read the fleet report', { doneAt: NOW - HOUR }),
      ],
    });

    await page.getByRole('button', { name: 'Show done steps (1)' }).click();
    await press('Read the fleet report');
    await expect.element(box('Read the fleet report')).not.toBeChecked();
    await expect.element(box('Read the fleet report')).toHaveFocus();
    expect(replace.mock.calls[0]?.[2]).not.toHaveProperty('doneAt');
    await expect.element(page.getByRole('button', { name: /done steps/u })).not.toBeInTheDocument();
  });

  it('adds a step with Enter or Add, its day if given, focus staying in the field for the next', async () => {
    const { add } = show();

    await expect.element(page.getByText('Nothing next yet.')).toBeVisible();
    await expect.element(field()).toHaveAttribute('maxlength', '500');
    await userEvent.type(field(), '  Call the recruiter back  {Enter}');
    await expect.element(box('Call the recruiter back')).toBeVisible();
    expect(add.mock.calls[0]?.[2]).toEqual({
      words: 'Call the recruiter back',
      at: expect.any(Number) as number,
    });
    await expect.element(field()).toHaveValue('');
    await expect.element(field()).toHaveFocus();

    await field().fill('Send the right-to-work form');
    await page.getByLabelText('Due (optional)').fill('2026-12-18');
    await page.getByRole('button', { name: 'Add' }).click();
    await expect.element(box('Send the right-to-work form')).toBeVisible();
    expect(add.mock.calls[1]?.[2]).toEqual({
      words: 'Send the right-to-work form',
      due: '2026-12-18',
      at: expect.any(Number) as number,
    });
    await expect.element(page.getByLabelText('Due (optional)')).toHaveValue('');
    expect(named()).toEqual(['Send the right-to-work form', 'Call the recruiter back']);
    await expect.element(page.getByText('Nothing next yet.')).not.toBeInTheDocument();
  });

  it('adds nothing where nothing’s written', async () => {
    const { add } = show();

    await field().fill('   ');
    await userEvent.keyboard('{Enter}');
    await page.getByRole('button', { name: 'Add' }).click();
    expect(add).not.toHaveBeenCalled();
  });

  it('says so with its code where a step can’t be added, putting back what was written', async () => {
    let failing = true;
    show({
      add: (kept, set) => (_id, _list, item) => {
        if (failing) return Promise.reject(new Error('The disk is full.'));
        const added = { ...item, id: 'later' };
        set([...kept(), added]);
        return Promise.resolve(added);
      },
    });

    await field().fill('Call the recruiter back');
    await page.getByLabelText('Due (optional)').fill('2026-12-18');
    await page.getByRole('button', { name: 'Add' }).click();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that step. Try again.');
    await expectReportIt('E158', 'applications');
    await expect.element(field()).toHaveValue('Call the recruiter back');
    await expect.element(page.getByLabelText('Due (optional)')).toHaveValue('2026-12-18');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a next step couldn’t be added',
      cause: 'The disk is full.',
    });

    failing = false;
    await page.getByRole('button', { name: 'Add' }).click();
    await expect.element(box('Call the recruiter back')).toBeVisible();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  });

  it('says so where a tick can’t be kept, the step staying as it was', async () => {
    show({
      steps: [step('call', 'Call the recruiter back')],
      replace: () => () => Promise.resolve(false),
    });

    await press('Call the recruiter back');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that step. Try again.');
    await expect.element(box('Call the recruiter back')).not.toBeChecked();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a next step couldn’t be ticked',
      cause: 'The application is gone from the tracker.',
    });
  });

  it('says it keeps up to 100 in place of the add row, once it has 100', async () => {
    show({
      steps: Array.from({ length: 100 }, (_, at) =>
        step(`s${String(at)}`, `Step ${String(at + 1)}`, { doneAt: NOW - HOUR }),
      ),
    });

    await expect
      .element(page.getByText('An application keeps up to 100 next steps.'))
      .toBeVisible();
    await expect.element(field()).not.toBeInTheDocument();
  });

  it('at 100 with no add row, sends focus to what’s done once the last step left is ticked', async () => {
    show({
      steps: [
        ...Array.from({ length: 99 }, (_, at) =>
          step(`s${String(at)}`, `Step ${String(at + 1)}`, { doneAt: NOW - HOUR }),
        ),
        step('last', 'Call the recruiter back'),
      ],
    });

    box('Call the recruiter back').element().focus();
    await userEvent.keyboard(' ');
    await expect.element(box('Call the recruiter back')).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Show done steps (100)' })).toHaveFocus();
  });

  it('wraps a step’s long words inside the part, its box level with the first line', async () => {
    const long = 'Ask whether the night crossings move to the new terminal, and who plans them. '
      .repeat(6)
      .trim();
    show({ steps: [step('ask', long)] });

    const shown = box(long).element().closest('label');
    await expect.poll(() => shown?.getBoundingClientRect().height).toBeGreaterThan(60);
    const part = page.getByRole('region', { name: 'Next steps' }).element();
    expect(shown?.getBoundingClientRect().right).toBeLessThanOrEqual(
      part.getBoundingClientRect().right,
    );
    const marker = shown?.querySelector('[aria-hidden]')?.getBoundingClientRect();
    expect(marker?.top ?? 0).toBeLessThan((shown?.getBoundingClientRect().top ?? 0) + 24);
  });
});
