import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ENDS } from '../../writing/voice';
import { AskCard } from './AskCard';
import { learnedOf } from './AskTwo';
import type { Card } from './cards';
import type { Draft } from './seen';

/* A question's first drafts as two versions to pick from (DESIGN 6, "Two versions, the first three
   times"), as a person sees the card. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const SHORT = 'The rota left us short. I swapped the night shifts.';
const LONG_FIRST =
  'The rota had left the harbour short of crew on the night crossings that winter,';
const LONG_SECOND =
  'so I went to the skipper and asked to swap the shifts round, and we sailed on time.';

const asking: Card = {
  id: 'e5',
  question: DISAGREED,
  about: '',
  hint: '',
  why: 'fillfree never guesses this.',
  ask: { with: 'words', lines: 'several', type: 'text' },
};

const two = (more: Partial<Draft> = {}): Draft => ({
  id: 'e5',
  from: { id: 'story-7', name: 'Swapped the ferry rota', shelf: 'stories' },
  state: 'two',
  words: '',
  broken: [],
  swap: 'best',
  two: [
    { words: SHORT, broken: [], end: { sentences: 'short' } },
    { words: `${LONG_FIRST}\n${LONG_SECOND}`, broken: [], end: { sentences: 'long' } },
  ],
  ...more,
});

/** The card with a draft, and a way to show it again as the draft moves on. */
function show(first: Draft) {
  const onAnswer = vi.fn(() => Promise.resolve());
  const onSkip = vi.fn();
  const onSwapDraft = vi.fn();
  const onPickVersion = vi.fn();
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
        onSkip,
        onOpen: vi.fn(),
        onAttach: () => Promise.resolve(),
        onTick: () => Promise.resolve(),
        onUntick: () => Promise.resolve(),
        onSearch: () => Promise.resolve(),
        draft: now,
        onWriteDraft: vi.fn(),
        onSwapDraft,
        onPickVersion,
      }),
    );
  };
  render(first);
  return { onAnswer, onSkip, onSwapDraft, onPickVersion, render };
}

const version = (name: 'First version' | 'Second version') => page.getByRole('group', { name });
const fillIn = () => page.getByRole('button', { name: 'Fill it in' });
/** What the card's live regions hold now, in order. */
const statuses = () =>
  [...document.querySelectorAll('[role="status"]')].map(({ textContent }) => textContent);

describe('two versions on a question’s card', () => {
  it('asks which sounds more like them, each version in a group of its own with its button, and fills in nothing yet', async () => {
    show(two());

    await expect.element(page.getByText('Which sounds more like you?')).toBeVisible();
    await expect.element(version('First version')).toMatchTextContent(SHORT);
    // A passage a part.
    const second = version('Second version').element();
    expect([...second.querySelectorAll('p')].map(({ textContent }) => textContent)).toEqual([
      LONG_FIRST,
      LONG_SECOND,
    ]);
    for (const name of ['First version', 'Second version'] as const) {
      await expect
        .element(version(name).getByRole('button', { name: 'Use this one' }))
        .toBeEnabled();
    }
    // In the box's place: no box until they pick, and nothing to fill in.
    await expect.element(page.getByRole('textbox')).not.toBeInTheDocument();
    await expect.element(fillIn()).not.toBeInTheDocument();
    await expect.element(page.getByText('From your story: Swapped the ferry rota.')).toBeVisible();
    // The first version stands above the second, the card's width less its own edges.
    const [top, below] = [version('First version'), version('Second version')].map((each) =>
      each.element().getBoundingClientRect(),
    );
    expect(top && below && top.bottom < below.top).toBe(true);
  });

  it('picks with “Use this one”, puts that version in the box with the focus, and says what it learned once it’s kept', async () => {
    const { onPickVersion, onAnswer, render } = show(two());
    await expect.element(page.getByText('Which sounds more like you?')).toBeVisible();
    // The region that says it is there before its words, so they're said as they come.
    const [, region] = document.querySelectorAll('[role="status"]');
    expect(region?.textContent).toBe('');

    await userEvent.click(version('Second version').getByRole('button', { name: 'Use this one' }));
    expect(onPickVersion).toHaveBeenCalledExactlyOnceWith(1);

    const picked = `${LONG_FIRST}\n${LONG_SECOND}`;
    render(two({ state: 'written', words: picked, two: undefined }));
    const box = page.getByRole('textbox', { name: DISAGREED });
    await expect.element(box).toHaveValue(picked);
    await expect.element(box).toHaveFocus();
    await expect
      .element(page.getByText('Your AI wrote this. Change anything before you fill it in.'))
      .toBeVisible();
    await expect.element(version('First version')).not.toBeInTheDocument();
    // Nothing's said of what it learned until the pick is kept.
    expect(statuses()).toEqual(['Your AI wrote this. Change anything before you fill it in.', '']);

    render(
      two({ state: 'written', words: picked, two: undefined, learned: { sentences: 'long' } }),
    );
    const learned = 'I’ll write in longer sentences from now on.';
    await expect
      .poll(statuses)
      .toEqual(['Your AI wrote this. Change anything before you fill it in.', learned]);
    expect(document.querySelectorAll('[role="status"]')[1]).toBe(region);
    // Read by the eye with the card's other lines, and by a screen reader once, from the region.
    const seen = page
      .getByText(learned)
      .elements()
      .find((each) => each !== region);
    expect(seen?.getAttribute('aria-hidden')).toBe('true');
    expect(seen?.getBoundingClientRect().height).toBeGreaterThan(1);
    expect(region?.getBoundingClientRect().height).toBeLessThanOrEqual(1);

    await fillIn().click();
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(picked);
  });

  it('says nothing it learned where the pick isn’t kept: the version is in the box all the same', async () => {
    const { render } = show(two());
    await userEvent.click(version('First version').getByRole('button', { name: 'Use this one' }));
    render(two({ state: 'written', words: SHORT, two: undefined }));

    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue(SHORT);
    await expect.element(page.getByText(/from now on/)).not.toBeInTheDocument();
  });

  it('fills in nothing while the two show, whatever their box held before', async () => {
    show(two({ box: 'The night crew was short.' }));
    await expect.element(page.getByText('Which sounds more like you?')).toBeVisible();
    await expect.element(fillIn()).not.toBeInTheDocument();
  });

  it('lets them use another story or skip while the two show', async () => {
    const { onSwapDraft, onSkip } = show(two());

    await userEvent.click(page.getByRole('button', { name: 'Use another story' }));
    expect(onSwapDraft).toHaveBeenCalledExactlyOnceWith('');
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it('says what each end teaches, in its own words', () => {
    expect(Object.values(ENDS).flatMap((ends) => ends.map(learnedOf))).toEqual([
      'I’ll write in shorter sentences from now on.',
      'I’ll write in longer sentences from now on.',
      'I’ll use contractions from now on.',
      'I’ll write words out in full from now on.',
      'I’ll use everyday words from now on.',
      'I’ll use more formal words from now on.',
      'I’ll say “I”, rarely “we”, from now on.',
      'I’ll say “we” as often as “I” from now on.',
    ]);
  });
});
