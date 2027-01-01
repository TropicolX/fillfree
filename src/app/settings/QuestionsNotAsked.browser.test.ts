import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { QuestionKind } from '../../questions/kind-names';
import { expectReportIt } from '../../errors/report-it.fixture';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { QuestionsNotAsked } from './QuestionsNotAsked';

/* Settings' "Questions fillfree leaves to you" on its own, over a stand-in for the setting. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The section over these kinds, with each one asked again, and saving that fails where said. */
function show(kinds: readonly QuestionKind[] | Error, { failing = false } = {}) {
  const asked: QuestionKind[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(QuestionsNotAsked, {
        read: () => (kinds instanceof Error ? Promise.reject(kinds) : Promise.resolve(kinds)),
        askAgain: (kind) => {
          asked.push(kind);
          return failing
            ? Promise.reject(new Error('The store can’t be written.'))
            : Promise.resolve();
        },
      }),
    );
  });
  return { asked, host };
}

/** Waits for the section's read to answer. */
const read = () => new Promise((done) => setTimeout(done, 50));

describe('Settings’ questions fillfree leaves to you', () => {
  it('shows nothing where no kind is turned off', async () => {
    const { host } = show([]);
    await read();
    expect(host.textContent).toBe('');
  });

  it('says so where it can’t be read, and nothing of what they’d turned off', async () => {
    show(new Error('The store can’t be read.'));
    await expect.element(page.getByText('fillfree couldn’t read these settings.')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    expect(page.getByText(/^You said not to ask/).elements()).toEqual([]);
  });

  it('lists each kind turned off, and asks about one again on a press', async () => {
    const { asked } = show(['how-you-work', 'a-time-when']);

    // In the kinds' own order, whatever order they were turned off in.
    const list = page.getByRole('list', { name: 'Kinds of question fillfree leaves to you' });
    await expect
      .element(list)
      .toHaveTextContent('Stories: “tell us about a time when…”Ask againHow you workAsk again');
    await userEvent.click(page.getByRole('button', { name: 'Ask again about How you work' }));
    await expect.element(list).toHaveTextContent('Stories: “tell us about a time when…”Ask again');
    await userEvent.click(
      page.getByRole('button', { name: 'Ask again about Stories: “tell us about a time when…”' }),
    );

    // The section stays, saying where the list went.
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('fillfree asks about every kind again.');
    expect(asked).toEqual(['how-you-work', 'a-time-when']);
  });

  it('puts a kind back, and says so, where asking again can’t be saved', async () => {
    show(['how-you-work'], { failing: true });

    await userEvent.click(page.getByRole('button', { name: 'Ask again about How you work' }));

    await expect.element(page.getByRole('alert')).toHaveTextContent('That didn’t save. Try again.');
    await expectReportIt('E109', 'settings');
    await expect
      .element(page.getByRole('button', { name: 'Ask again about How you work' }))
      .toBeVisible();
  });

  it('puts back the kind whose save failed, though another was asked again meanwhile', async () => {
    const saves: { kind: QuestionKind; done: () => void; failed: () => void }[] = [];
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(QuestionsNotAsked, {
          read: () => Promise.resolve(['how-you-work', 'a-time-when', 'opinion'] as const),
          askAgain: (kind) =>
            new Promise<void>((done, failed) => {
              saves.push({
                kind,
                done,
                failed: () => {
                  failed(new Error('Not written.'));
                },
              });
            }),
        }),
      );
    });

    await userEvent.click(page.getByRole('button', { name: 'Ask again about How you work' }));
    await userEvent.click(page.getByRole('button', { name: 'Ask again about What you think' }));
    saves[0]?.failed();
    saves[1]?.done();

    const list = page.getByRole('list', { name: 'Kinds of question fillfree leaves to you' });
    await expect
      .element(list)
      .toHaveTextContent('Stories: “tell us about a time when…”Ask againHow you workAsk again');
    await expect.element(page.getByRole('alert')).toBeVisible();
  });

  it('puts back both kinds where two saves fail one after the other', async () => {
    const saves: (() => void)[] = [];
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(QuestionsNotAsked, {
          read: () => Promise.resolve(['how-you-work', 'a-time-when', 'opinion'] as const),
          askAgain: () =>
            new Promise<void>((_, failed) => {
              saves.push(() => {
                failed(new Error('Not written.'));
              });
            }),
        }),
      );
    });

    await userEvent.click(page.getByRole('button', { name: 'Ask again about How you work' }));
    await userEvent.click(page.getByRole('button', { name: 'Ask again about What you think' }));
    saves[0]?.();
    saves[1]?.();

    await expect
      .element(page.getByRole('list', { name: 'Kinds of question fillfree leaves to you' }))
      .toHaveTextContent(
        'Stories: “tell us about a time when…”Ask againHow you workAsk againWhat you thinkAsk again',
      );
  });
});
