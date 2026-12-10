import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { AskCard } from './AskCard';
import type { Card } from './cards';
import type { Draft } from './seen';

/*
 * The capture card a person can ask for on a question's own card (DESIGN 6, "Other ways to
 * answer"), as they see the link to it.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const PRIORITISE = 'How do you prioritise when everything is urgent?';
const WRITTEN = 'I asked the skipper to swap the night shifts, and we sailed on time.';

const asking = (question = DISAGREED, more: Partial<Card> = {}): Card => ({
  id: 'e5',
  question,
  about: '',
  hint: '',
  why: '',
  ask: { with: 'words', lines: 'several', type: 'text' },
  ...more,
});

const draft = (more: Partial<Draft> = {}): Draft => ({
  id: 'e5',
  from: { id: 'story-7', name: 'Swapped the ferry rota', shelf: 'stories' },
  state: 'written',
  words: WRITTEN,
  broken: [],
  ...more,
});

/** The card, asking `card`, with what `more` gives it. */
function show(
  card: Card,
  more: { draft?: Draft; tell?: 'story' | 'taps'; given?: string; answered?: Promise<void> } = {},
) {
  const onTell = vi.fn();
  const onSkip = vi.fn();
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  root.render(
    createElement(AskCard, {
      card,
      takeFocus: false,
      problemWith: () => undefined,
      onAnswer: () => more.answered ?? Promise.resolve(),
      onSkip,
      onOpen: vi.fn(),
      onAttach: () => Promise.resolve(),
      onTick: () => Promise.resolve(),
      onUntick: () => Promise.resolve(),
      onSearch: () => Promise.resolve(),
      onWriteDraft: vi.fn(),
      onSwapDraft: vi.fn(),
      ...(more.draft === undefined ? {} : { draft: more.draft }),
      ...(more.tell === undefined ? {} : { tell: more.tell }),
      ...(more.given === undefined ? {} : { given: more.given }),
      onTell,
    }),
  );
  return { onTell, onSkip };
}

const link = (name: string) => page.getByRole('button', { name, exact: true });
const fillIn = () => page.getByRole('button', { name: 'Fill it in' });

describe('the link to a question’s capture card', () => {
  it('is “Tell a new story” beside “Use another story” under a story’s draft, on a row of its own', async () => {
    const { onTell } = show(asking(), { draft: draft({ swap: 'best' }), tell: 'story' });

    await expect.element(link('Tell a new story')).toBeVisible();
    // In order, before "Skip", on a row of their own under "Fill it in".
    const row = link('Skip').element().parentElement;
    expect([...(row?.children ?? [])].map((each) => each.textContent)).toEqual([
      'Use another story',
      'Tell a new story',
      'Skip',
    ]);
    const button = fillIn().element().getBoundingClientRect();
    for (const name of ['Use another story', 'Tell a new story', 'Skip']) {
      expect(link(name).element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
        button.bottom,
      );
    }

    await link('Tell a new story').click();
    expect(onTell).toHaveBeenCalledOnce();
  });

  it('is “Tell a new story” where the story just told is in the box, and “Tell a story” where none is', async () => {
    show(asking(DISAGREED, { last: { words: 'The rota left us short.', from: 'story' } }), {
      tell: 'story',
    });
    await expect.element(link('Tell a new story')).toBeVisible();

    root?.unmount();
    document.body.replaceChildren();
    show(asking(), { tell: 'story' });
    await expect.element(link('Tell a story')).toBeVisible();

    // What an earlier form was answered is theirs, not a story.
    root?.unmount();
    document.body.replaceChildren();
    show(asking(DISAGREED, { last: { words: 'I swapped the shifts.' } }), { tell: 'story' });
    await expect.element(link('Tell a story')).toBeVisible();
  });

  it('is “Tell a story” beside a draft from the resume, which isn’t one of their stories', async () => {
    show(asking(), {
      draft: draft({
        from: { id: 'resume:0', name: 'Deck officer at Harbour Ferries', shelf: 'stories' },
      }),
      tell: 'story',
    });
    await expect.element(link('Tell a story')).toBeVisible();
    await expect.element(link('Tell a new story')).not.toBeInTheDocument();
  });

  it('is “Ask me a few questions” on the other kinds, with no story’s link', async () => {
    const { onTell } = show(asking(PRIORITISE), {
      draft: draft({ from: { id: 'how-1', name: '', shelf: 'how-i-work' } }),
      tell: 'taps',
    });

    await link('Ask me a few questions').click();
    expect(onTell).toHaveBeenCalledOnce();
    expect(document.body.textContent).not.toMatch(/Tell a|another story/);
  });

  it('isn’t there where the question can’t have a card, nor on a card gone back to', async () => {
    show(asking());
    await expect.element(link('Skip')).toBeVisible();
    expect(document.body.textContent).not.toContain('Tell a');
    // "Skip" alone stays beside "Fill it in".
    expect(link('Skip').element().getBoundingClientRect().top).toBeLessThan(
      fillIn().element().getBoundingClientRect().bottom,
    );

    root?.unmount();
    document.body.replaceChildren();
    show(asking(), { tell: 'story', given: 'I swapped the shifts.' });
    await expect.element(link('Keep it')).toBeVisible();
    expect(document.body.textContent).not.toContain('Tell a');
  });

  it('waits while an answer goes into the form, as “Skip” does', async () => {
    const { onTell } = show(asking(), {
      draft: draft(),
      tell: 'story',
      answered: new Promise(() => undefined),
    });
    await fillIn().click();

    await expect.element(link('Tell a new story')).toBeDisabled();
    await expect.element(link('Skip')).toBeDisabled();
    await userEvent.click(link('Tell a new story'), { force: true });
    expect(onTell).not.toHaveBeenCalled();
  });
});
