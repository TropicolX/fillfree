import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { FieldOption } from '../../page/snapshot/fields';
import { lookOf, takenIn } from '../../ui/components/taken.fixture';
import { AskCard } from './AskCard';
import { TICK_FIRST, type Ask, type Card } from './cards';

/* The card for a box the form wants ticked, or a group of them, as a person uses it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const choice = (label: string, id: string): FieldOption => ({
  id,
  label,
  value: label,
  chosen: false,
});
const CONSENT = 'I agree to the privacy notice';
const USED = 'Which of these have you used?';
const BOXES = [choice('Radar', 'e3a'), choice('Sonar', 'e3b'), choice('Paper charts', 'e3c')];

const asking = (ask: Ask, question: string, why = ''): Card => ({
  id: 'e7',
  question,
  about: '',
  hint: '',
  why,
  ask,
});

function show(asked: Card, given?: string) {
  const taking = Promise.withResolvers<undefined>();
  const onTick = vi.fn<(boxes?: readonly FieldOption[]) => Promise<void>>(async () => {
    await taking.promise;
  });
  const onUntick = vi.fn(() => Promise.resolve());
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
      onAnswer: () => Promise.resolve(),
      onSkip,
      onOpen: () => undefined,
      onAttach: () => Promise.resolve(),
      onTick,
      onUntick,
      onSearch: () => Promise.resolve(),
      ...(given === undefined ? {} : { given }),
    }),
  );
  return {
    onTick,
    onUntick,
    onSkip,
    taken: () => {
      taking.resolve(undefined);
    },
  };
}

const card = () => page.getByRole('region', { name: /^One for you/ });
const press = (name: string) => userEvent.click(card().getByRole('button', { name }));

describe('the card for a box to tick', () => {
  it('asks in the box’s own words, and one press ticks it', async () => {
    const { onTick, taken } = show(asking({ with: 'tick', of: 'box' }, CONSENT));

    await expect.element(card().getByRole('heading', { name: CONSENT })).toBeVisible();
    // Nothing is kept of a tick, so the card doesn't say anything is.
    await expect.element(card().getByText(/saved for next time/)).not.toBeInTheDocument();

    await press('Tick this box');
    expect(onTick).toHaveBeenCalledExactlyOnceWith(undefined);
    // While the tick is on its way to the page, the card takes no other press, and the one
    // pressed shows as taken (DESIGN 7, "A pick is seen taken").
    await expect.element(card().getByRole('button', { name: 'Tick this box' })).toBeDisabled();
    const tick = card().getByRole('button', { name: 'Tick this box' }).element();
    expect(lookOf(tick)).toEqual(takenIn(card().element()));
    await expect.element(card().getByRole('button', { name: 'Skip' })).toBeDisabled();
    taken();
    await expect.element(card().getByRole('button', { name: 'Tick this box' })).toBeEnabled();
  });

  it('says a switch in a switch’s words, with why the question is theirs where there is a why', async () => {
    show(
      asking(
        { with: 'tick', of: 'switch' },
        'Email me about other jobs',
        'fillfree never guesses this.',
      ),
    );

    await expect.element(card().getByRole('button', { name: 'Turn this on' })).toBeVisible();
    await expect.element(card().getByText('fillfree never guesses this.')).toBeVisible();
  });

  it('offers to take back a tick gone back to, or to keep it', async () => {
    const { onTick, onUntick, onSkip } = show(
      asking({ with: 'tick', of: 'box' }, CONSENT),
      'Ticked',
    );

    await expect
      .element(card().getByText('You ticked this box. Untick it, or keep it.'))
      .toBeVisible();
    await expect
      .element(card().getByRole('button', { name: 'Tick this box' }))
      .not.toBeInTheDocument();

    await press('Untick it');
    expect(onUntick).toHaveBeenCalledOnce();
    await press('Keep it');
    expect(onSkip).toHaveBeenCalledOnce();
    expect(onTick).not.toHaveBeenCalled();
  });
});

describe('the card for boxes to tick, as many as apply', () => {
  it('ticks boxes on the card, and sends the ones ticked together, in the form’s order', async () => {
    const { onTick } = show(asking({ with: 'ticks', choices: BOXES }, USED));
    const boxes = card().getByRole('group', { name: USED });
    await expect.element(boxes.getByRole('checkbox', { name: 'Radar' })).toBeVisible();
    expect(boxes.getByRole('checkbox').elements()).toHaveLength(3);
    // Pressed before a box is ticked, it says to tick one, on the boxes.
    await press('Fill it in');
    const first = boxes.getByRole('checkbox', { name: 'Radar' });
    await expect.element(first).toHaveAccessibleDescription(TICK_FIRST);
    await expect.element(first).toHaveFocus();
    expect(onTick).not.toHaveBeenCalled();

    // Each row is pressed by its words: the box itself is drawn beside them.
    await userEvent.click(boxes.getByText('Paper charts'));
    await userEvent.click(boxes.getByText('Radar'));
    await userEvent.click(boxes.getByText('Sonar'));
    await userEvent.click(boxes.getByText('Sonar'));
    await expect.element(card().getByText(TICK_FIRST)).not.toBeInTheDocument();
    await expect.element(boxes.getByRole('checkbox', { name: 'Radar' })).toBeChecked();
    await expect.element(boxes.getByRole('checkbox', { name: 'Sonar' })).not.toBeChecked();
    await press('Fill it in');

    // While they're on their way to the page, the card says so and takes no other.
    const filling = card().getByRole('button', { name: 'Filling' });
    await expect.element(filling).toHaveTextContent('Filling');
    await filling.click({ force: true });
    expect(onTick).toHaveBeenCalledExactlyOnceWith([BOXES[0], BOXES[2]]);
  });

  it('says which boxes a tick gone back to holds, and offers to untick them or keep them', async () => {
    const { onUntick, onSkip } = show(
      asking({ with: 'ticks', choices: BOXES }, USED),
      'Radar\nPaper charts',
    );

    await expect
      .element(
        card().getByText(
          'You ticked “Radar” and “Paper charts”. Untick them to choose again, or keep them.',
        ),
      )
      .toBeVisible();
    await expect.element(card().getByRole('checkbox')).not.toBeInTheDocument();

    await press('Untick them');
    expect(onUntick).toHaveBeenCalledOnce();
    await press('Keep them');
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it('says one box in the singular, and three as a list with no comma before its “and”', async () => {
    show(asking({ with: 'ticks', choices: BOXES }, USED), 'Sonar');

    await expect
      .element(card().getByText('You ticked “Sonar”. Untick it to choose again, or keep it.'))
      .toBeVisible();
    await expect.element(card().getByRole('button', { name: 'Untick it' })).toBeVisible();
    await expect.element(card().getByRole('button', { name: 'Keep it' })).toBeVisible();
    root?.unmount();
    document.body.replaceChildren();

    show(asking({ with: 'ticks', choices: BOXES }, USED), 'Radar\nSonar\nPaper charts');
    await expect
      .element(
        card().getByText(
          'You ticked “Radar”, “Sonar” and “Paper charts”. Untick them to choose again, or keep them.',
        ),
      )
      .toBeVisible();
  });
});
