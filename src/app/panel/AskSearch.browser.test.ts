import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { FieldOption } from '../../page/snapshot/fields';
import { lookOf, takenIn } from '../../ui/components/taken.fixture';
import { AskCard } from './AskCard';
import { SEARCH_FIRST, type Card } from './cards';

/* The card for a box that lists only what's typed into it, as a person uses it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const place = (label: string): FieldOption => ({ label, value: label, chosen: false });
const PORT = 'Which port are you nearest?';
const FOUND = ['Portsmouth', 'Portland, Maine', 'Port Talbot'].map(place);

const asking = (more: Partial<Card> = {}): Card => ({
  id: 'e7',
  question: PORT,
  about: '',
  hint: '',
  why: '',
  ask: { with: 'search' },
  ...more,
});

function show(
  asked: Card,
  found?: { words: string; options: readonly FieldOption[] },
  given?: string,
) {
  const searching = Promise.withResolvers<undefined>();
  const onSearch = vi.fn<(words: string) => Promise<void>>(async () => {
    await searching.promise;
  });
  // An answer is on its way into the form until the test says the form has it.
  const answering = Promise.withResolvers<undefined>();
  const onAnswer = vi.fn<(answer: string | FieldOption) => Promise<void>>(async () => {
    await answering.promise;
  });
  const onSkip = vi.fn();
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  root.render(
    createElement(AskCard, {
      card: asked,
      takeFocus: false,
      problemWith: () => undefined,
      onAnswer,
      onSkip,
      onOpen: () => undefined,
      onAttach: () => Promise.resolve(),
      onTick: () => Promise.resolve(),
      onUntick: () => Promise.resolve(),
      onSearch,
      ...(found === undefined ? {} : { found }),
      ...(given === undefined ? {} : { given }),
    }),
  );
  return {
    onSearch,
    onAnswer,
    onSkip,
    searched: () => {
      searching.resolve(undefined);
    },
    answered: () => {
      answering.resolve(undefined);
    },
  };
}

const card = () => page.getByRole('region', { name: /^One for you/ });
const press = (name: string) => userEvent.click(card().getByRole('button', { name }));

describe('the card that searches a box', () => {
  it('says before a search what it does on the page, and searches the words typed', async () => {
    const { onSearch, searched } = show(asking());
    await expect
      .element(card().getByText('fillfree types this into the form’s own box to search it.'))
      .toBeVisible();
    // Pressed with the box empty, it says to type first, where they're to type.
    const box = card().getByRole('textbox', { name: PORT });
    await press('Search');
    await expect.element(box).toHaveAccessibleDescription(SEARCH_FIRST);
    await expect.element(box).toHaveFocus();
    expect(onSearch).not.toHaveBeenCalled();

    await userEvent.fill(box, 'Port');
    await expect.element(card().getByText(SEARCH_FIRST)).not.toBeInTheDocument();
    await press('Search');

    expect(onSearch).toHaveBeenCalledExactlyOnceWith('Port');
    // While the search is on the page, the card takes no other.
    await expect.element(card().getByRole('button', { name: 'Search' })).toBeDisabled();
    searched();
    await expect.element(card().getByRole('button', { name: 'Search' })).toBeEnabled();
  });

  it('searches on Enter too', async () => {
    const { onSearch } = show(asking());

    await userEvent.type(card().getByRole('textbox', { name: PORT }), 'Dover{Enter}');

    expect(onSearch).toHaveBeenCalledExactlyOnceWith('Dover');
  });

  it('offers what the box listed, one a row, and puts in the one pressed', async () => {
    const { onAnswer, answered } = show(asking(), { words: 'Port', options: FOUND });
    const found = card().getByRole('group', { name: 'What the form found for “Port”' });
    await expect.element(found).toBeVisible();
    expect(found.getByRole('button').elements()).toHaveLength(3);
    await expect.element(card().getByText('Found 3. Pick yours, or search again.')).toBeVisible();
    await expect.element(card().getByRole('textbox', { name: PORT })).toHaveValue('Port');

    await press('Portland, Maine');

    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(FOUND[1]);
    // The one pressed shows as taken (DESIGN 7, "A pick is seen taken").
    const portland = card().getByRole('button', { name: 'Portland, Maine' }).element();
    expect(lookOf(portland)).toEqual(takenIn(card().element()));
    answered();
    await expect.element(card().getByRole('button', { name: 'Portland, Maine' })).toBeEnabled();
  });

  it('says when a search found nothing, with the words, so others can be tried', async () => {
    show(asking(), { words: 'Atlantis', options: [] });

    await expect
      .element(card().getByText('Nothing found for “Atlantis”. Try other words.'))
      .toBeVisible();
    await expect.element(card().getByRole('group')).not.toBeInTheDocument();
  });

  it('starts with what was answered last time, to search for as it is or change first', async () => {
    const { onSearch } = show(asking({ last: { words: 'Dover' } }));
    await expect.element(card().getByRole('textbox', { name: PORT })).toHaveValue('Dover');
    await expect
      .element(
        card().getByText(
          'What you answered last time is in the box. Search for it, or change it first.',
        ),
      )
      .toBeVisible();

    await press('Search');

    expect(onSearch).toHaveBeenCalledExactlyOnceWith('Dover');
  });

  it('gone back to, says what was answered and that the form’s own box changes it, with only “Keep it”', async () => {
    const { onSkip, onSearch } = show(asking(), undefined, 'Portland, Maine');

    await expect
      .element(
        card().getByText(
          'You answered “Portland, Maine”. To change it, change it in the form’s own box on the page.',
        ),
      )
      .toBeVisible();
    await expect.element(card().getByRole('button', { name: 'Search' })).not.toBeInTheDocument();
    await expect.element(card().getByRole('textbox')).not.toBeInTheDocument();

    await press('Keep it');
    expect(onSkip).toHaveBeenCalledOnce();
    expect(onSearch).not.toHaveBeenCalled();
  });
});
