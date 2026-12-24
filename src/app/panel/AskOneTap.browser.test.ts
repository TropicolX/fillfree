import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { AskCard } from './AskCard';
import type { Card } from './cards';
import type { Draft, OneTap, OneTapAnswer } from './seen';

/*
 * One thing first on a question's card (DESIGN 6): the one piece a story of theirs lacks, asked
 * in the box's place, as the person sees it.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';

const asking: Card = {
  id: 'e5',
  question: DISAGREED,
  about: '',
  hint: '',
  why: '',
  ask: { with: 'words', lines: 'several', type: 'text' },
};

const FROM = { id: 's1', name: 'Swapped the ferry rota', shelf: 'stories' } as const;

const WHERE: OneTap = {
  id: 'e5',
  from: FROM,
  ask: {
    piece: 'where',
    choices: [
      { id: 'job:Harbour Ferries', words: 'Harbour Ferries' },
      { id: 'school', words: 'School' },
      { id: 'volunteering', words: 'Volunteering' },
      { id: 'project', words: 'A side project' },
      { id: 'outside-work', words: 'Outside work' },
    ],
  },
  failed: false,
};
const FACT: OneTap = { ...WHERE, ask: { piece: 'fact', fact: 'led 4 people' } };
const NEXT_FACT: OneTap = { ...WHERE, ask: { piece: 'fact', fact: 'cut overtime by a third' } };

/** The draft that follows a tap, waiting to be written. */
const WAITING: Draft = { id: 'e5', from: FROM, state: 'waiting', words: '', broken: [] };

interface Shown {
  oneTap?: OneTap;
  draft?: Draft;
  tell?: 'story' | 'taps';
}

/** The card with `more`; its taps kept as `keep` says, and `again` shows it anew. */
function show(more: Shown, keep: () => Promise<void> = () => Promise.resolve()) {
  const onAnswerOneTap = vi.fn<(answer: OneTapAnswer) => Promise<void>>(() => keep());
  const onTypeOneTap = vi.fn();
  const props = (now: Shown) =>
    createElement(AskCard, {
      card: asking,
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
      tell: now.tell ?? 'story',
      onTell: vi.fn(),
      // The resume's link is never beside it: the bank's own answer is a tap away.
      resumable: true,
      onResume: vi.fn(),
      onAnswerOneTap,
      onTypeOneTap,
      ...(now.oneTap === undefined ? {} : { oneTap: now.oneTap }),
      ...(now.draft === undefined ? {} : { draft: now.draft }),
    });
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  root.render(props(more));
  return {
    onAnswerOneTap,
    onTypeOneTap,
    again: (now: Shown) => {
      root?.render(props(now));
    },
  };
}

const button = (name: string) => page.getByRole('button', { name, exact: true });
const linksRow = () =>
  [...(button('Skip').element().parentElement?.children ?? [])].map((each) => each.textContent);

describe('one thing first on a question’s card', () => {
  it('asks where the story was in the box’s place, with its links and nothing to fill in', async () => {
    show({ oneTap: WHERE });

    await expect
      .element(page.getByText('I can write this from your story “Swapped the ferry rota”.'))
      .toBeVisible();
    const where = page.getByRole('group', { name: 'Where was it?' });
    await expect.element(where).toBeVisible();
    // Each pill's words, after the number its key picks it by.
    expect(
      [...where.element().querySelectorAll('button')].map(
        (each) => each.querySelector('span > span:last-of-type')?.textContent,
      ),
    ).toEqual(['Harbour Ferries', 'School', 'Volunteering', 'A side project', 'Outside work']);
    await expect.element(page.getByRole('textbox')).not.toBeInTheDocument();
    await expect.element(button('Fill it in')).not.toBeInTheDocument();
    expect(linksRow()).toEqual(['Tell a new story', 'I’ll type it myself', 'Skip']);
  });

  it('keeps a tap at once, the pill picked showing so until it’s kept', async () => {
    let kept: () => void = () => undefined;
    const { onAnswerOneTap } = show(
      { oneTap: WHERE },
      () =>
        new Promise<void>((done) => {
          kept = done;
        }),
    );
    await button('Harbour Ferries').click();
    expect(onAnswerOneTap).toHaveBeenCalledWith({ piece: 'where', choice: 'job:Harbour Ferries' });
    await expect.element(button('Harbour Ferries')).toHaveAttribute('data-picked', 'true');

    // A second tap while it's kept asks nothing more.
    await button('School').click();
    expect(onAnswerOneTap).toHaveBeenCalledOnce();
    kept();
    await expect.element(button('Harbour Ferries')).not.toHaveAttribute('data-picked');
  });

  it('asks whether a fact is right, and gives the next piece’s first pill the focus', async () => {
    const made = show({ oneTap: FACT });
    const right = page.getByRole('group', { name: 'Is this right: led 4 people?' });
    await expect.element(right).toBeVisible();
    await button('No, leave it out').click();
    expect(made.onAnswerOneTap).toHaveBeenCalledWith({ piece: 'fact', right: false });

    made.again({ oneTap: NEXT_FACT });
    await expect
      .element(page.getByRole('group', { name: 'Is this right: cut overtime by a third?' }))
      .toBeVisible();
    await expect.element(button('Yes')).toHaveFocus();
  });

  it('asks which of two figures is right, by its own words', async () => {
    const made = show({
      oneTap: { ...WHERE, ask: { piece: 'which', figures: ['led 4 people', 'led 6 people'] } },
    });
    await expect
      .element(page.getByText('Two of your stories give different numbers.'))
      .toBeVisible();
    await expect.element(page.getByRole('group', { name: 'Which is right?' })).toBeVisible();
    await button('led 6 people').click();
    expect(made.onAnswerOneTap).toHaveBeenCalledWith({ piece: 'which', picked: 1 });
  });

  it('says so over the pills where what it was told couldn’t be kept, with its code', async () => {
    show({ oneTap: { ...WHERE, failed: true } });
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t keep your answer. Try again.');
    await expectReportIt('E120', 'form');
    await expect.element(button('School')).toBeVisible();
  });

  it('gives the box the focus once the draft or their own empty box is in its place', async () => {
    const tapped = show({ oneTap: WHERE });
    await button('Harbour Ferries').click();
    tapped.again({ draft: WAITING });
    await expect.element(page.getByText('Writing it from your story…')).toBeVisible();
    await expect.element(page.getByRole('textbox')).toHaveFocus();
    root?.unmount();

    const typed = show({ oneTap: WHERE });
    await button('I’ll type it myself').click();
    expect(typed.onTypeOneTap).toHaveBeenCalledOnce();
    typed.again({});
    await expect.element(page.getByRole('textbox')).toHaveFocus();
    await userEvent.keyboard('I talked it through');
    await expect.element(page.getByRole('textbox')).toHaveValue('I talked it through');
  });

  it('says what it’ll write from where that’s a note of theirs', async () => {
    show({
      oneTap: { ...FACT, from: { id: 'n1', name: 'How I plan a crossing', shelf: 'how-i-work' } },
      tell: 'taps',
    });
    await expect.element(page.getByText('I can write this from what you told me.')).toBeVisible();
    expect(linksRow()).toEqual(['Ask me a few questions', 'I’ll type it myself', 'Skip']);
  });
});
