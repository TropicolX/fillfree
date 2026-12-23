import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { ApplicationChanges } from './application-changes';
import { Notes } from './Notes';
import { KEEP_AFTER } from './use-kept-as-typed';

/* An application's notes on its page, saved as they're typed, over a made-up application. */

/** What's logged as each test runs. */
let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => logged.push({ level, message }));
afterAll(restoreLog);

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  logged = [];
  vi.useRealTimers();
  // As a test may have hidden the page.
  Reflect.deleteProperty(document, 'visibilityState');
  document.body.replaceChildren();
});

type Note = ApplicationChanges['note'];

/** Its notes under their part's title, and a button to move to, out of the box. */
function show({
  notes = '',
  note = vi.fn<Note>(() => Promise.resolve(true)),
}: { notes?: string; note?: ReturnType<typeof vi.fn<Note>> } = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(
          'section',
          null,
          createElement('h3', { id: 'notes-title' }, 'Notes'),
          createElement(Notes, { id: 'a1', notes, changes: { note }, labelledBy: 'notes-title' }),
        ),
        createElement('button', { type: 'button' }, 'Elsewhere'),
      ),
    );
  });
  return note;
}

const box = () => page.getByRole('textbox', { name: 'Notes' });
const elsewhere = () => page.getByRole('button', { name: 'Elsewhere' });
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The wait before a save run by the test: a slow machine can take over a second to press a key. */
const holdTheClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

/**
 * The box's words as they've typed them so far, put in from the page itself: Vitest moves a held
 * clock on while it waits for a key it presses, by as much as the machine is slow.
 */
function typed(words: string) {
  const area = box().element();
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(area, words);
  area.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

describe('an application’s notes', () => {
  it('shows what’s kept in a box named by its part, as tall as it, saved as they type', async () => {
    show({ notes: 'Ask about the night rota.\nThey plan in their own tool.\nCall back Monday.' });

    await expect
      .element(box())
      .toHaveValue('Ask about the night rota.\nThey plan in their own tool.\nCall back Monday.');
    await expect.element(box()).toHaveAccessibleDescription('Saved as you type.');
    await expect.element(box()).toHaveAttribute('maxlength', '20000');
    // All three lines show, with nothing to scroll.
    const area = box().element();
    expect(area.scrollHeight).toBeLessThanOrEqual(area.clientHeight);
  });

  it('keeps what they type a second after they stop, once', () => {
    const note = show();
    holdTheClock();

    typed('Called back');
    vi.advanceTimersByTime(KEEP_AFTER - 1);
    expect(note).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(note.mock.calls).toEqual([['a1', 'Called back']]);
    vi.advanceTimersByTime(KEEP_AFTER * 2);
    expect(note).toHaveBeenCalledOnce();
  });

  it('puts the save off while they type on, to a second after their last key', () => {
    const note = show();
    holdTheClock();

    typed('Called');
    vi.advanceTimersByTime(KEEP_AFTER * 0.7);
    typed('Called back');
    // Well over a second since the first key, just short of one since the last.
    vi.advanceTimersByTime(KEEP_AFTER - 1);
    expect(note).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(note.mock.calls).toEqual([['a1', 'Called back']]);
  });

  it('keeps them at once as they leave the box, and not again', async () => {
    const note = show();

    await box().fill('Called back');
    await elsewhere().click();
    expect(note.mock.calls).toEqual([['a1', 'Called back']]);
    await wait(KEEP_AFTER * 1.5);
    expect(note).toHaveBeenCalledOnce();
  });

  it('keeps them at once as the page is hidden, and as it’s left', async () => {
    const note = show();

    await box().fill('Called back');
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(note.mock.calls).toEqual([['a1', 'Called back']]);

    Reflect.deleteProperty(document, 'visibilityState');
    await box().fill('Called back on Monday');
    root?.unmount();
    root = undefined;
    expect(note.mock.calls).toEqual([
      ['a1', 'Called back'],
      ['a1', 'Called back on Monday'],
    ]);
  });

  it('keeps their words where they can’t be saved, says so with its code, and saves them on trying again', async () => {
    // Every try fails until there's room again. On a slow machine the keep a moment after typing
    // can come before the box is left, so the keep as it's left must fail too.
    let full = true;
    const note = vi.fn<Note>(() =>
      full ? Promise.reject(new Error('The disk is full.')) : Promise.resolve(true),
    );
    show({ note });

    await box().fill('Called back');
    await elsewhere().click();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save your notes. Try again.');
    await expectReportIt('E157', 'applications');
    await expect.element(box()).toHaveValue('Called back');
    await expect.element(page.getByText('Saved as you type.')).not.toBeInTheDocument();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: an application’s notes couldn’t be saved',
    });

    // Into the box and out again, nothing typed, tries again.
    full = false;
    await box().click();
    await elsewhere().click();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    await expect.element(box()).toHaveAccessibleDescription('Saved as you type.');
    // The same words each time: kept as they were left, then again as the box was left once more.
    // There were two tries before it, or three where the keep after typing came first.
    expect(note.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(note.mock.calls).toEqual(note.mock.calls.map(() => ['a1', 'Called back']));
  });

  it('says so where the application has gone as they type, and logs why', async () => {
    show({ note: vi.fn<Note>(() => Promise.resolve(false)) });

    await box().fill('Called back');
    await elsewhere().click();
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save your notes. Try again.');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Applications: notes weren’t saved, as the application is gone',
    });
  });

  it('says only how the last save ended', async () => {
    let fail: (error: Error) => void = () => undefined;
    const note = vi
      .fn<Note>()
      .mockReturnValueOnce(
        new Promise((_, reject) => {
          fail = reject;
        }),
      )
      .mockResolvedValue(true);
    show({ note });

    await box().fill('Called');
    await elsewhere().click();
    await box().fill('Called back');
    await elsewhere().click();
    await expect.poll(() => note.mock.calls.length).toBe(2);
    // The first, slower, fails after the second was kept.
    fail(new Error('The disk is full.'));
    await wait(50);
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    await expect.element(page.getByText('Saved as you type.')).toBeVisible();
  });

  it('scrolls a long note inside its box, at most 60% of the window tall', async () => {
    show({ notes: 'A line about the call, and what to ask next.\n'.repeat(500).slice(0, 20_000) });

    const area = box().element();
    await expect.poll(() => area.scrollHeight).toBeGreaterThan(area.clientHeight);
    expect(area.getBoundingClientRect().height).toBeLessThanOrEqual(innerHeight * 0.6 + 1);
  });
});
