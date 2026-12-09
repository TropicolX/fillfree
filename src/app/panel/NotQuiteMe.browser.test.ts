import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { AskCard } from './AskCard';
import type { Card } from './cards';
import type { Draft } from './seen';

/* "Not quite me" on a draft their AI wrote (DESIGN 6), as a person sees the card. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const WRITTEN = 'I raised the rota with my manager, and we put it right together.';
const AGAIN = 'I told her the rota was wrong, and we fixed it.';
const ROTA = 'The ferry rota left the harbour short, so I swapped the shifts round.';

const asking: Card = {
  id: 'e5',
  question: 'Tell us about a time you disagreed with a teammate.',
  about: '',
  hint: '',
  why: 'fillfree never guesses this.',
  ask: { with: 'words', lines: 'several', type: 'text' },
};

const draft = (more: Partial<Draft> = {}): Draft => ({
  id: 'e5',
  from: { id: 'story-7', name: 'Swapped the ferry rota', shelf: 'stories' },
  state: 'written',
  words: WRITTEN,
  broken: [],
  ...more,
});

/**
 * The card with a draft, and a way to show it again as the draft moves on; `onAnswer` is how
 * putting an answer into the form goes.
 */
function show(first: Draft, onAnswer: () => Promise<void> = () => Promise.resolve()) {
  const onNotQuite = vi.fn();
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  const render = (now: Draft) => {
    root?.render(
      createElement(AskCard, {
        card: asking,
        takeFocus: false,
        problemWith: () => undefined,
        onAnswer,
        onSkip: vi.fn(),
        onOpen: vi.fn(),
        onAttach: () => Promise.resolve(),
        onTick: () => Promise.resolve(),
        onUntick: () => Promise.resolve(),
        onSearch: () => Promise.resolve(),
        draft: now,
        onWriteDraft: vi.fn(),
        onSwapDraft: vi.fn(),
        onPickVersion: vi.fn(),
        onNotQuite,
      }),
    );
  };
  render(first);
  return { onNotQuite, render };
}

const link = () => page.getByRole('button', { name: 'Not quite me' });
const reasons = () => page.getByRole('group', { name: 'What’s off?' });
const box = () => page.getByRole('textbox');
/** What the card's live regions hold now, in order. */
const statuses = () =>
  [...document.querySelectorAll('[role="status"]')].map(({ textContent }) => textContent);

describe('“Not quite me” on a question’s card', () => {
  it('is a link under where the draft is from, and asks what’s off with four reasons, the focus on the first', async () => {
    show(draft());

    await expect.element(link()).toBeVisible();
    // It waits to be pressed: showing, it takes no focus.
    expect(link().element()).not.toBe(document.activeElement);
    const from = page.getByText('From your story: Swapped the ferry rota.').element();
    expect(from.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      link().element().getBoundingClientRect().top,
    );

    await userEvent.click(link());
    await expect.element(link()).not.toBeInTheDocument();
    const buttons = reasons().getByRole('button');
    await expect
      .element(reasons())
      .toHaveTextContent('What’s off?Too formalToo longNot trueToo much');
    expect(buttons.elements().map(({ textContent }) => textContent)).toEqual([
      'Too formal',
      'Too long',
      'Not true',
      'Too much',
    ]);
    await expect.element(reasons().getByRole('button', { name: 'Too formal' })).toHaveFocus();
  });

  it('gives the panel the reason they press, at once', async () => {
    const { onNotQuite } = show(draft());
    await userEvent.click(link());
    await userEvent.click(page.getByRole('button', { name: 'Not true' }));
    expect(onNotQuite).toHaveBeenCalledExactlyOnceWith('untrue');
  });

  it('takes no reason while the draft is on its way into the form', async () => {
    const { onNotQuite } = show(draft(), () => new Promise(() => undefined));
    await userEvent.click(link());
    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));

    for (const name of ['Too formal', 'Too long', 'Not true', 'Too much']) {
      await expect.element(reasons().getByRole('button', { name })).toBeDisabled();
    }
    await userEvent.click(reasons().getByRole('button', { name: 'Too long' }), { force: true });
    expect(onNotQuite).not.toHaveBeenCalled();
  });

  it('puts the link back with Escape, with the focus on it', async () => {
    const { onNotQuite } = show(draft());
    await userEvent.click(link());
    await expect.element(reasons().getByRole('button', { name: 'Too formal' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    await expect.element(reasons()).not.toBeInTheDocument();
    await expect.element(link()).toHaveFocus();
    expect(onNotQuite).not.toHaveBeenCalled();
  });

  it('says it’s writing again, with the focus in the box, then what it learned, once', async () => {
    const { render } = show(draft());
    await userEvent.click(link());
    await userEvent.click(page.getByRole('button', { name: 'Too formal' }));

    render(draft({ state: 'writing', notQuite: { reason: 'formal', taught: false } }));
    await expect.element(page.getByText('Writing it again…')).toBeVisible();
    await expect.element(box()).toHaveFocus();
    await expect.element(link()).not.toBeInTheDocument();

    render(draft({ state: 'waiting', notQuite: { reason: 'formal', taught: true } }));
    render(draft({ state: 'written', words: AGAIN, notQuite: { reason: 'formal', taught: true } }));
    await expect.element(box()).toHaveValue(AGAIN);
    await expect
      .element(page.getByText('Your AI wrote this. Change anything before you fill it in.'))
      .toBeVisible();
    await expect.poll(statuses).toContain('I’ll use everyday words from now on.');
    await expect.element(link()).not.toBeInTheDocument();
  });

  it('says it keeps closer to their words, with their own in the box, for “not true”', async () => {
    const { render } = show(draft());
    render(draft({ state: 'own', words: ROTA, notQuite: { reason: 'untrue', taught: true } }));

    await expect.element(box()).toHaveValue(ROTA);
    await expect
      .element(page.getByText('Your story is in the box. Change it, or fill it in as it is.'))
      .toBeVisible();
    await expect.poll(statuses).toContain('I’ll keep closer to your own words from now on.');
  });

  it('isn’t offered on two versions, their own words, or while it’s being written', async () => {
    const { render } = show(draft({ state: 'writing', words: '' }));
    await expect.element(page.getByText('Writing it from your story…')).toBeVisible();
    await expect.element(link()).not.toBeInTheDocument();

    render(draft({ state: 'own', words: ROTA }));
    await expect.element(box()).toHaveValue(ROTA);
    await expect.element(link()).not.toBeInTheDocument();

    render(
      draft({
        state: 'two',
        words: '',
        two: [
          { words: WRITTEN, broken: [], end: { sentences: 'short' } },
          { words: AGAIN, broken: [], end: { sentences: 'long' } },
        ],
      }),
    );
    await expect.element(page.getByText('Which sounds more like you?')).toBeVisible();
    await expect.element(link()).not.toBeInTheDocument();
  });
});
