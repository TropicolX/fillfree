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
 * "Draft from my resume for now" on a question's card (DESIGN 6, "Other ways to answer"), and the
 * draft it gives, as the person sees them.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ROTA_QUESTION = 'Tell us about a time you changed how a rota worked.';
const WRITTEN = 'At Harbour Ferries I rebuilt the crew rota for 14 night crossings.';

const asking = (more: Partial<Card> = {}): Card => ({
  id: 'e5',
  question: ROTA_QUESTION,
  about: '',
  hint: '',
  why: '',
  ask: { with: 'words', lines: 'several', type: 'text' },
  ...more,
});

/** A draft from a line of the resume, in `state`. */
const resumed = (state: Draft['state'], words = ''): Draft => ({
  id: 'e5',
  from: { id: 'resume:0', name: 'Deck officer at Harbour Ferries', shelf: 'stories' },
  state,
  words,
  broken: [],
});

interface Shown {
  draft?: Draft;
  card?: Card;
  resumable?: boolean;
  given?: string;
}

/** The card, asking `card`, with "Tell a story" and what `more` gives it; `again` shows it anew. */
function show(more: Shown = {}) {
  const onResume = vi.fn();
  const props = (now: Shown) =>
    createElement(AskCard, {
      card: now.card ?? asking(),
      takeFocus: false,
      problemWith: () => undefined,
      onAnswer: () => Promise.resolve(),
      onSkip: vi.fn(),
      onOpen: vi.fn(),
      onAttach: () => Promise.resolve(),
      onTick: () => Promise.resolve(),
      onUntick: () => Promise.resolve(),
      onSearch: () => Promise.resolve(),
      onWriteDraft: vi.fn(),
      onSwapDraft: vi.fn(),
      tell: 'story',
      onTell: vi.fn(),
      resumable: now.resumable ?? true,
      onResume,
      onNotQuite: vi.fn(),
      ...(now.draft === undefined ? {} : { draft: now.draft }),
      ...(now.given === undefined ? {} : { given: now.given }),
    });
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  root.render(props(more));
  return {
    onResume,
    again: (now: Shown) => {
      root?.render(props(now));
    },
  };
}

const link = (name: string) => page.getByRole('button', { name, exact: true });
const RESUME = 'Draft from my resume for now';
const box = () => page.getByRole('textbox');
const linksRow = () =>
  [...(link('Skip').element().parentElement?.children ?? [])].map((each) => each.textContent);
/** The card's main button, over its links. */
const main = () => link('Skip').element().parentElement?.previousElementSibling?.textContent;

describe('a draft from the resume for now', () => {
  it('is offered before “Skip”, under “Tell a story”, where the box is empty', async () => {
    const { onResume } = show();

    await expect.element(link(RESUME)).toBeVisible();
    expect(main()).toBe('Tell a story');
    expect(linksRow()).toEqual([RESUME, 'Skip']);
    await link(RESUME).click();
    expect(onResume).toHaveBeenCalledOnce();
  });

  it('isn’t offered once they type, beside a draft from the bank or an earlier answer, nor gone back to', async () => {
    show();
    await box().fill('I swapped');
    await expect.element(link(RESUME)).not.toBeInTheDocument();
    await box().fill('');
    await expect.element(link(RESUME)).toBeVisible();

    root?.unmount();
    document.body.replaceChildren();
    show({
      draft: {
        id: 'e5',
        from: { id: 'story-7', name: 'Swapped the ferry rota', shelf: 'stories' },
        state: 'written',
        words: 'I swapped the ferry rota round.',
        broken: [],
      },
    });
    await expect.element(link('Tell a new story')).toBeVisible();
    await expect.element(link(RESUME)).not.toBeInTheDocument();

    root?.unmount();
    document.body.replaceChildren();
    show({ card: asking({ last: { words: 'I rebuilt the rota.' } }) });
    await expect.element(link('Tell a story')).toBeVisible();
    await expect.element(link(RESUME)).not.toBeInTheDocument();

    root?.unmount();
    document.body.replaceChildren();
    show({ given: 'I rebuilt the rota.' });
    await expect.element(link('Keep it')).toBeVisible();
    await expect.element(link(RESUME)).not.toBeInTheDocument();

    root?.unmount();
    document.body.replaceChildren();
    show({ resumable: false });
    await expect.element(link('Tell a story')).toBeVisible();
    await expect.element(link(RESUME)).not.toBeInTheDocument();
  });

  it('waits while it’s written, then the draft is in the box, the job named under it, and the link goes', async () => {
    const { again } = show();
    await link(RESUME).click();
    again({ draft: resumed('writing') });

    await expect.element(page.getByText('Writing it from your resume…')).toBeVisible();
    await expect.element(link(RESUME)).toHaveAttribute('aria-disabled', 'true');
    await expect.element(link(RESUME)).toHaveFocus();

    again({ draft: resumed('written', WRITTEN) });
    await expect
      .element(page.getByText('Your AI wrote this. Change anything before you fill it in.'))
      .toBeVisible();
    await expect.element(box()).toHaveValue(WRITTEN);
    await expect
      .element(
        page.getByText(
          'From your resume: Deck officer at Harbour Ferries. Telling me more would make it stronger.',
        ),
      )
      .toBeVisible();
    // The stronger way stays one press away; the focus goes to the draft.
    expect(linksRow()).toEqual(['Tell a story', 'Skip']);
    await expect.element(box()).toHaveFocus();
  });

  it('says where the resume doesn’t say enough, the box as it was and the link gone', async () => {
    const { again } = show();
    await link(RESUME).click();
    again({ draft: resumed('writing') });
    await expect.element(page.getByText('Writing it from your resume…')).toBeVisible();
    await expect.element(link(RESUME)).toHaveFocus();
    again({ draft: resumed('unanswered') });

    await expect
      .element(page.getByText('Your resume doesn’t say enough for this one.'))
      .toBeVisible();
    await expect.element(box()).toHaveValue('');
    expect(main()).toBe('Tell a story');
    expect(linksRow()).toEqual(['Skip']);
    await expect.element(box()).toHaveFocus();
  });

  it('says where their AI didn’t answer, the link there for another press', async () => {
    const { again, onResume } = show();
    await link(RESUME).click();
    again({ draft: resumed('writing') });
    await expect.element(page.getByText('Writing it from your resume…')).toBeVisible();
    again({ draft: resumed('failed') });

    await expect
      .element(page.getByText('Your AI didn’t answer. Write it in the box, or try again.'))
      .toBeVisible();
    await expect.element(box()).toHaveValue('');
    expect(main()).toBe('Tell a story');
    expect(linksRow()).toEqual([RESUME, 'Skip']);
    await expect.element(link(RESUME)).toHaveFocus();
    await userEvent.click(link(RESUME));
    expect(onResume).toHaveBeenCalledTimes(2);

    // What they type after it is theirs: another draft would replace it.
    await box().fill('I rebuilt the rota.');
    await expect.element(link(RESUME)).not.toBeInTheDocument();
    await box().fill('');
    await expect.element(link(RESUME)).toBeVisible();
  });
});
