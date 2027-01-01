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
import type { Taken } from '../../tracker/records-repository';
import { withMotion } from '../../ui/browser-test-motion';
import { Toasts } from '../../ui/components/Toast';
import { saidOnceUndone } from '../../ui/components/undone.fixture';
import { shortDay } from '../short-day';
import type { ApplicationChanges } from './application-changes';
import { fadeOf, holdMoments, transitionsOf } from './held.fixture';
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
/** A background with nothing painted. */
const CLEAR = 'rgba(0, 0, 0, 0)';

const step = (id: string, words: string, over: Partial<Step> = {}): Step => ({
  id,
  words,
  at: NOW - 10 * HOUR,
  ...over,
});

type Add = (id: string, list: 'steps', item: Omit<Step, 'id'>) => Promise<Step | undefined>;
type Replace = (id: string, list: 'steps', item: Step) => Promise<boolean>;
type Take = (id: string, list: 'steps', itemId: string) => Promise<Taken<'steps'> | undefined>;
type GiveBack = (taken: Taken<'steps'>) => Promise<boolean>;

/** A way for one of the store's changes to work, given what's kept and how to change it. */
type Way<F> = (kept: () => Step[], set: (next: Step[]) => void) => F;

/**
 * Its steps, kept as the record would keep them and shown again as they change, as the page's
 * reading does, with the page's toasts; each change may be given its own way to fail.
 */
function show({
  steps = [],
  add,
  replace,
  take,
  giveBack,
}: {
  steps?: readonly Step[];
  add?: Way<Add>;
  replace?: Way<Replace>;
  take?: Way<Take>;
  giveBack?: Way<GiveBack>;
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
  const taking = vi.fn<Take>(
    take?.(() => kept, set) ??
      ((id, list, itemId) => {
        const index = kept.findIndex((each) => each.id === itemId);
        const item = kept[index];
        if (item === undefined) return Promise.resolve(undefined);
        set(kept.filter((each) => each.id !== itemId));
        return Promise.resolve({ id, list, item, index });
      }),
  );
  const givingBack = vi.fn<GiveBack>(
    giveBack?.(() => kept, set) ??
      (({ item, index }) => {
        set([...kept.slice(0, index), item, ...kept.slice(index)]);
        return Promise.resolve(true);
      }),
  );
  const changes = {
    add: adding,
    replace: replacing,
    take: taking,
    giveBack: givingBack,
  } as unknown as Pick<ApplicationChanges, 'add' | 'replace' | 'take' | 'giveBack'>;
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
        createElement(Toasts),
      ),
    );
  });
  return { add: adding, replace: replacing, take: taking, giveBack: givingBack };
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

/** Picks Edit or Delete from a step's menu, as a person does with the pointer. */
const pick = async (name: string, action: 'Edit' | 'Delete') => {
  await page.getByRole('button', { name: `More: ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
};
const editField = () => page.getByRole('textbox', { name: 'Next step' });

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
    // Past its day, the next thing to do: on the highlighter, and a later day isn't.
    expect(getComputedStyle(overdue.element()).backgroundColor).not.toBe(CLEAR);
    expect(getComputedStyle(page.getByText(`Due ${day(18)}`).element()).backgroundColor).toBe(
      CLEAR,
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

  it('keeps a ticked step where it is a moment, ticked and struck through, then says it’s done with “Undo”', async () => {
    const { replace } = show({
      steps: [
        step('thank', 'Send a thank-you note', { due: '2026-12-14' }),
        step('form', 'Send the right-to-work form', { due: '2026-12-18' }),
      ],
    });
    const moments = holdMoments();

    await press('Send a thank-you note');
    // Kept at once, and still where it was, ticked, its words struck through.
    await expect.poll(() => replace.mock.calls.length).toBe(1);
    await expect.element(box('Send a thank-you note')).toBeChecked();
    expect(named()).toEqual(['Send a thank-you note', 'Send the right-to-work form']);
    const words = page.getByText('Send a thank-you note', { exact: true }).element();
    expect(getComputedStyle(words).textDecorationLine).toBe('line-through');
    expect(page.getByRole('button', { name: /done steps/u }).elements()).toHaveLength(0);

    // Then it goes under what's done, and the toast says so.
    await moments.pass();
    await expect.element(box('Send a thank-you note')).not.toBeInTheDocument();
    await expect.element(page.getByText('Next step done.')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Show done steps (1)' })).toBeVisible();

    // "Undo" puts it back where it stood, focused.
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(box('Send a thank-you note')).toHaveFocus();
    await expect.element(box('Send a thank-you note')).not.toBeChecked();
    expect(named()).toEqual(['Send a thank-you note', 'Send the right-to-work form']);
    expect(replace.mock.calls[1]?.[2]).not.toHaveProperty('doneAt');
  });

  it('fades a ticked step out where it is over its moment’s last 120ms', async () => {
    await withMotion();
    show({ steps: [step('thank', 'Send a thank-you note', { due: '2026-12-14' })] });
    holdMoments();

    await press('Send a thank-you note');
    await expect.element(box('Send a thank-you note')).toBeChecked();
    expect(fadeOf(box('Send a thank-you note').element())).toEqual([
      { delay: 480, duration: 120, to: '0' },
    ]);
  });

  it('strikes a ticked step’s words as its check draws, once the box has filled, and clears them at once', async () => {
    await withMotion();
    show({ steps: [step('call', 'Call the recruiter back')] });
    holdMoments();
    const words = () => page.getByText('Call the recruiter back', { exact: true }).element();

    await press('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).toBeChecked();
    const check = words().closest('label')?.querySelector('svg');
    if (check === null || check === undefined) throw new Error('The box has no check.');
    // The strike and the quiet colour come in over the check's moment, after the fill's.
    const drawn = { delay: 120, duration: 240 };
    expect(transitionsOf(check)).toEqual([{ moves: 'stroke-dashoffset', ...drawn }]);
    expect(transitionsOf(words())).toEqual([
      { moves: 'color', ...drawn },
      { moves: 'text-decoration-color', ...drawn },
    ]);
    await Promise.all(
      words()
        .getAnimations()
        .map(({ finished }) => finished),
    );
    const struck = getComputedStyle(words());
    expect(struck.textDecorationLine).toBe('line-through');
    expect(struck.textDecorationColor).toBe(struck.color);

    // Unticked in its moment, at once.
    await press('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).not.toBeChecked();
    expect(transitionsOf(words())).toEqual([]);
    expect(getComputedStyle(words()).textDecorationColor).toBe('rgba(0, 0, 0, 0)');
  });

  it('keeps a step unticked in its moment where it is, with nothing said', async () => {
    const { replace } = show({ steps: [step('call', 'Call the recruiter back')] });
    const moments = holdMoments();

    await press('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).toBeChecked();
    await press('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).not.toBeChecked();

    // Past the moment, it's still there, not done, and no toast came.
    await moments.pass();
    await expect.element(box('Call the recruiter back')).not.toBeChecked();
    expect(page.getByText('Next step done.').elements()).toHaveLength(0);
    expect(page.getByRole('button', { name: /done steps/u }).elements()).toHaveLength(0);
    expect(replace.mock.calls.at(-1)?.[2]).not.toHaveProperty('doneAt');
  });

  it('keeps a step unticked in its moment where it is, focus on it, until the list has it so', async () => {
    let saved: () => void = () => undefined;
    let read: () => void = () => undefined;
    show({
      steps: [step('call', 'Call the recruiter back'), step('mail', 'Send the portfolio')],
      // The tick kept at once; the untick kept later, and read back later still.
      replace: (kept, set) => (_id, _list, item) => {
        const store = () => {
          set(kept().map((each) => (each.id === item.id ? item : each)));
        };
        if (item.doneAt !== undefined) {
          store();
          return Promise.resolve(true);
        }
        read = store;
        return new Promise((resolve) => {
          saved = () => {
            resolve(true);
          };
        });
      },
    });
    const both = ['Call the recruiter back', 'Send the portfolio'];
    const moments = holdMoments();

    await press('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).toBeChecked();
    await press('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).not.toBeChecked();
    expect(named()).toEqual(both);
    await expect.element(box('Call the recruiter back')).toHaveFocus();

    saved();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(named()).toEqual(both);
    await expect.element(box('Call the recruiter back')).toHaveFocus();

    read();
    await moments.pass();
    expect(named()).toEqual(both);
    await expect.element(box('Call the recruiter back')).not.toBeChecked();
    await expect.element(box('Call the recruiter back')).toHaveFocus();
    expect(page.getByRole('button', { name: /done steps/u }).elements()).toHaveLength(0);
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
      cause: 'The step is gone from the application, or the application from the tracker.',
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

  it('names each step’s menu by its words, with Edit and Delete in it', async () => {
    show({ steps: [step('call', 'Call the recruiter back')] });

    const more = page.getByRole('button', { name: 'More: Call the recruiter back' });
    await expect.element(more).toHaveAttribute('aria-haspopup', 'true');
    expect(more.element().getBoundingClientRect().height).toBe(44);
    await more.click();
    const items = page.getByRole('menuitem').elements();
    expect(items.map((each) => each.textContent)).toEqual(['Edit', 'Delete']);
  });

  it('opens a step’s menu under its mark, lined up with the mark’s end at the row’s end', async () => {
    await page.viewport(1024, 768);
    try {
      show({ steps: [step('call', 'Call the recruiter back')] });
      const mark = page.getByRole('button', { name: 'More: Call the recruiter back' });
      await mark.click();
      const menu = page.getByRole('menu', { name: 'More: Call the recruiter back' });
      await expect.element(menu).toBeVisible();

      const under = menu.element().closest('[data-placement]')?.getBoundingClientRect();
      const from = mark.element().getBoundingClientRect();
      expect(Math.abs((under?.right ?? 0) - from.right)).toBeLessThanOrEqual(1);
      expect(under?.top ?? 0).toBeGreaterThanOrEqual(from.bottom);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('edits a step in its row’s place, its words and day kept, focus back on its box', async () => {
    const { replace } = show({
      steps: [
        step('call', 'Call the recruiter back'),
        step('form', 'Send the right-to-work form', { due: '2026-12-18' }),
      ],
    });

    await pick('Send the right-to-work form', 'Edit');
    await expect.element(editField()).toHaveFocus();
    await expect.element(editField()).toHaveValue('Send the right-to-work form');
    await expect.element(editField()).toHaveAttribute('maxlength', '500');
    const dueField = page.getByLabelText('Due (optional)').first();
    await expect.element(dueField).toHaveValue('2026-12-18');
    await expect.element(box('Send the right-to-work form')).not.toBeInTheDocument();

    await editField().fill('  Send the signed right-to-work form  ');
    await dueField.fill('2026-12-21');
    await userEvent.keyboard('{Enter}');
    await expect.element(box('Send the signed right-to-work form')).toHaveFocus();
    await expect
      .element(box('Send the signed right-to-work form'))
      .toHaveAccessibleDescription(`Due ${day(21)}`);
    expect(replace).toHaveBeenCalledWith('a1', 'steps', {
      id: 'form',
      words: 'Send the signed right-to-work form',
      due: '2026-12-21',
      at: NOW - 10 * HOUR,
    });
    await expect.element(editField()).not.toBeInTheDocument();
  });

  it('keeps one step form in play: the add row waits, faded and out of reach, while a step is edited, keeping what’s in it', async () => {
    show({ steps: [step('call', 'Call the recruiter back')] });
    await field().fill('Send the portfolio link');
    const words = field().element();
    const adding = words.closest('form');
    if (adding === null) throw new Error('The add row has no form.');
    /** Whether the add row is out of reach: none of its fields or its button takes focus. */
    const waits = () => {
      for (const each of adding.querySelectorAll<HTMLElement>('input, button')) each.focus();
      return adding.inert && !adding.contains(document.activeElement);
    };

    await pick('Call the recruiter back', 'Edit');
    await expect.element(editField()).toHaveFocus();
    expect(waits()).toBe(true);
    // Its own look faded, as an unavailable button's is, not the fields' grey fill.
    await expect.poll(() => getComputedStyle(adding).opacity).toBe('0.4');
    expect(words).not.toHaveAttribute('data-disabled');
    expect(words).toHaveValue('Send the portfolio link');

    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.element(box('Call the recruiter back')).toHaveFocus();
    expect(waits()).toBe(false);
    await expect.poll(() => getComputedStyle(adding).opacity).toBe('1');
    await expect.element(field()).toHaveValue('Send the portfolio link');

    await pick('Call the recruiter back', 'Edit');
    expect(waits()).toBe(true);
    await editField().fill('Call them on Monday');
    await userEvent.keyboard('{Enter}');
    await expect.element(box('Call them on Monday')).toHaveFocus();
    expect(waits()).toBe(false);
    await expect.element(field()).toHaveValue('Send the portfolio link');
  });

  it('takes a step’s day off where it’s cleared, with Save', async () => {
    const { replace } = show({
      steps: [step('form', 'Send the right-to-work form', { due: '2026-12-18' })],
    });

    await pick('Send the right-to-work form', 'Edit');
    await page.getByLabelText('Due (optional)').first().fill('');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect.element(box('Send the right-to-work form')).toHaveFocus();
    expect(replace.mock.calls[0]?.[2]).not.toHaveProperty('due');
    await expect.element(page.getByText(`Due ${day(18)}`)).not.toBeInTheDocument();
  });

  it('leaves a step as it was with Cancel or Escape, or saved unchanged, focus on its box', async () => {
    const { replace } = show({ steps: [step('call', 'Call the recruiter back')] });

    await pick('Call the recruiter back', 'Edit');
    await editField().fill('Call them');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.element(box('Call the recruiter back')).toHaveFocus();

    await pick('Call the recruiter back', 'Edit');
    await editField().fill('Call them');
    await userEvent.keyboard('{Escape}');
    await expect.element(box('Call the recruiter back')).toHaveFocus();

    await pick('Call the recruiter back', 'Edit');
    await userEvent.keyboard('{Enter}');
    await expect.element(box('Call the recruiter back')).toHaveFocus();
    expect(replace).not.toHaveBeenCalled();
  });

  it('says what goes in the field where “Add” is pressed with nothing in it, and puts them there', async () => {
    const { add } = show({});

    await page.getByRole('button', { name: 'Add' }).click();
    await expect.element(field()).toHaveFocus();
    await expect.element(field()).toHaveAccessibleDescription('Write the step.');
    await expect.element(page.getByRole('alert')).toHaveTextContent('Write the step.');
    expect(add).not.toHaveBeenCalled();

    await userEvent.type(field(), 'Call them');
    await expect.element(page.getByText('Write the step.').first()).not.toBeInTheDocument();
  });

  it('says what to do where an edit leaves no words, and keeps nothing', async () => {
    const { replace } = show({ steps: [step('call', 'Call the recruiter back')] });

    await pick('Call the recruiter back', 'Edit');
    await editField().fill('   ');
    await userEvent.keyboard('{Enter}');
    await expect.element(editField()).toHaveAccessibleDescription('Write the step.');
    await expect.element(editField()).toHaveAttribute('aria-invalid', 'true');
    await expect.element(editField()).toHaveFocus();
    expect(replace).not.toHaveBeenCalled();

    await userEvent.type(editField(), 'Call them');
    await expect.element(page.getByText('Write the step.')).not.toBeInTheDocument();
  });

  it('opens an edit that can’t be kept again with what was written, saying so with its code', async () => {
    show({
      steps: [step('call', 'Call the recruiter back')],
      replace: () => () => Promise.reject(new Error('The disk is full.')),
    });

    await pick('Call the recruiter back', 'Edit');
    await editField().fill('Call them on Monday');
    await userEvent.keyboard('{Enter}');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that step. Try again.');
    await expectReportIt('E158', 'applications');
    await expect.element(editField()).toHaveValue('Call them on Monday');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a next step couldn’t be changed',
      cause: 'The disk is full.',
    });
  });

  it('keeps an edit whose step is deleted elsewhere, last in what’s left, as a new one', async () => {
    const { add, replace, take } = show({
      steps: [step('call', 'Call the recruiter back'), step('mail', 'Send the portfolio')],
    });

    await pick('Call the recruiter back', 'Edit');
    await editField().fill('Call them on Monday');
    // Deleted in another tab while the edit is open.
    await take('a1', 'steps', 'call');
    await expect.element(editField()).toHaveValue('Call them on Monday');

    await userEvent.keyboard('{Enter}');
    await expect.element(box('Call them on Monday')).toBeVisible();
    expect(replace).not.toHaveBeenCalled();
    expect(add.mock.calls[0]?.[2]).toEqual({
      words: 'Call them on Monday',
      at: expect.any(Number) as number,
    });
    // The newest first of those with no day, as any step added.
    expect(named()).toEqual(['Call them on Monday', 'Send the portfolio']);
    await expect.element(field()).toHaveFocus();
  });

  it('opens an edit whose step went as it was saved last in what’s left, saying why', async () => {
    const { add } = show({
      steps: [step('call', 'Call the recruiter back')],
      // Deleted in another tab as the edit was saved.
      replace: (kept, set) => () => {
        set(kept().filter((each) => each.id !== 'call'));
        return Promise.resolve(false);
      },
    });

    await pick('Call the recruiter back', 'Edit');
    await editField().fill('Call them on Monday');
    await userEvent.keyboard('{Enter}');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that step. Try again.');
    await expect.element(editField()).toHaveValue('Call them on Monday');
    expect(logged).toEqual([
      {
        level: 'error',
        message: 'Applications: a next step couldn’t be changed',
        cause: 'The step is gone from the application, or the application from the tracker.',
      },
    ]);

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.element(box('Call them on Monday')).toBeVisible();
    expect(add).toHaveBeenCalledOnce();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  });

  it('opens an edit whose step is gone again where it can’t be added, saying so', async () => {
    const { take } = show({
      steps: [step('call', 'Call the recruiter back'), step('mail', 'Send the portfolio')],
      add: () => () => Promise.reject(new Error('The disk is full.')),
    });

    await pick('Call the recruiter back', 'Edit');
    await editField().fill('Call them on Monday');
    await take('a1', 'steps', 'call');
    await userEvent.keyboard('{Enter}');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that step. Try again.');
    await expect.element(editField()).toHaveValue('Call them on Monday');
    expect(logged).toEqual([
      {
        level: 'error',
        message: 'Applications: a next step couldn’t be added',
        cause: 'The disk is full.',
      },
    ]);
  });

  it('deletes a step with a toast, focus going to the step in its place, and Undo gives it back', async () => {
    const { take, giveBack } = show({
      steps: [
        step('thank', 'Send a thank-you note', { due: '2026-12-14' }),
        step('form', 'Send the right-to-work form', { due: '2026-12-18' }),
        step('call', 'Call the recruiter back'),
      ],
    });

    await pick('Send the right-to-work form', 'Delete');
    await expect.element(box('Send the right-to-work form')).not.toBeInTheDocument();
    expect(take).toHaveBeenCalledWith('a1', 'steps', 'form');
    await expect.element(page.getByText('Next step deleted.')).toBeVisible();
    await expect.element(box('Call the recruiter back')).toHaveFocus();

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.element(box('Send the right-to-work form')).toHaveFocus();
    expect(giveBack).toHaveBeenCalledWith(expect.objectContaining({ index: 1 }));
    expect(named()).toEqual([
      'Send a thank-you note',
      'Send the right-to-work form',
      'Call the recruiter back',
    ]);
  });

  it('sends focus to the add row where the only step done is deleted', async () => {
    show({
      steps: [
        step('call', 'Call the recruiter back'),
        step('read', 'Read the fleet report', { doneAt: NOW - HOUR }),
      ],
    });

    await page.getByRole('button', { name: 'Show done steps (1)' }).click();
    await pick('Read the fleet report', 'Delete');
    await expect.element(page.getByRole('button', { name: /done steps/u })).not.toBeInTheDocument();
    // None takes its place: the add row, which was over it.
    await expect.element(field()).toHaveFocus();
  });

  it('takes a ticked step’s toast away once another step is opened to edit', async () => {
    show({
      steps: [step('call', 'Call the recruiter back'), step('form', 'Send the right-to-work form')],
    });
    await press('Call the recruiter back');
    const done = page.getByText('Next step done.');
    await expect.element(done).toBeVisible();

    // Its Undo beside the edit would read as undoing the edit (DESIGN.md section 6, "Toasts").
    await pick('Send the right-to-work form', 'Edit');
    await expect.element(editField()).toHaveFocus();
    await expect.poll(() => done.elements().length, { timeout: 2000 }).toBe(0);
  });

  it('gives a done step back under what’s done, opened again so it’s seen', async () => {
    show({
      steps: [
        step('call', 'Call the recruiter back'),
        step('read', 'Read the fleet report', { doneAt: NOW - HOUR }),
        step('book', 'Book the train', { doneAt: NOW - 2 * HOUR }),
      ],
    });

    await page.getByRole('button', { name: 'Show done steps (2)' }).click();
    await pick('Read the fleet report', 'Delete');
    await expect.element(box('Book the train')).toHaveFocus();
    await page.getByRole('button', { name: 'Hide done steps' }).click();

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.element(box('Read the fleet report')).toHaveFocus();
    await expect.element(box('Read the fleet report')).toBeChecked();
    await expect
      .element(page.getByRole('button', { name: 'Hide done steps' }))
      .toHaveAttribute('aria-expanded', 'true');
  });

  it('gives a step deleted in its moment back under what’s done, opened, as it was kept ticked', async () => {
    show({
      steps: [step('call', 'Call the recruiter back'), step('read', 'Read the fleet report')],
    });
    const moments = holdMoments();

    await press('Call the recruiter back');
    await expect.element(box('Call the recruiter back')).toBeChecked();
    await pick('Call the recruiter back', 'Delete');
    await expect.element(box('Call the recruiter back')).not.toBeInTheDocument();
    await moments.pass();
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    await expect.element(page.getByRole('button', { name: 'Hide done steps' })).toBeVisible();
    await expect.element(box('Call the recruiter back')).toBeChecked();
    await expect.element(box('Call the recruiter back')).toHaveFocus();
  });

  it('says so under the part where a step can’t be deleted, the step staying', async () => {
    show({
      steps: [step('call', 'Call the recruiter back')],
      take: () => () => Promise.reject(new Error('The disk is full.')),
    });

    await pick('Call the recruiter back', 'Delete');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t delete that step. Try again.');
    await expectReportIt('E159', 'applications');
    await expect.element(box('Call the recruiter back')).toBeVisible();
    await expect.element(page.getByText('Next step deleted.')).not.toBeInTheDocument();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a next step couldn’t be deleted',
      cause: 'The disk is full.',
    });
  });

  it('says nothing is back where the application has gone meanwhile', async () => {
    show({
      steps: [step('call', 'Call the recruiter back')],
      giveBack: () => () => Promise.resolve(false),
    });

    await pick('Call the recruiter back', 'Delete');
    expect(await saidOnceUndone()).toBe('');
    await expect.element(box('Call the recruiter back')).not.toBeInTheDocument();
  });

  it('says so in a toast where Undo can’t give a step back, its Undo trying again', async () => {
    let failing = true;
    show({
      steps: [step('call', 'Call the recruiter back')],
      giveBack:
        (kept, set) =>
        ({ item }) => {
          if (failing) return Promise.reject(new Error('The disk is full.'));
          set([...kept(), item]);
          return Promise.resolve(true);
        },
    });

    await pick('Call the recruiter back', 'Delete');
    await expect.element(field()).toHaveFocus();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect
      .element(page.getByText('fillfree couldn’t put that step back. Try again.', { exact: false }))
      .toBeVisible();
    await expect.element(page.getByText('E160', { exact: false })).toBeVisible();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: a deleted next step couldn’t be put back',
      cause: 'The disk is full.',
    });

    failing = false;
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.element(box('Call the recruiter back')).toHaveFocus();
  });
});
