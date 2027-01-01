import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { fromTaps } from '../../writing/from-taps';
import { AskCard } from './AskCard';
import type { Card } from './cards';
import type { Draft, OwnTaps } from './seen';

/* The taps on a question's own card (DESIGN 6), and the answer written from them, as a person sees them. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const CHARTS = 'Which charting packages have you worked with?';
const WRITTEN = 'I’ve worked with Tidewater and Seamark. I used both to plan the night crossings.';
const TYPED = 'planning the night crossings';

const READ: OwnTaps = {
  is: 'read',
  onResume: ['Chart plotter'],
  others: ['Tidewater', 'Kelpscript', 'Seamark'],
  after: 'which charts you’ve used, and what for',
  more: 'What did you use them for?',
};

const asking = (more: Partial<Card> = {}): Card => ({
  id: 'e5',
  question: CHARTS,
  about: '',
  hint: '',
  why: '',
  ask: { with: 'words', lines: 'several', type: 'text' },
  ...more,
});

/** The draft written from what was tapped, in `state`. */
const from = (tapped: readonly string[], state: Draft['state'], words = ''): Draft => {
  const { id, shelf } = fromTaps(tapped, '', undefined);
  return { id: 'e5', from: { id, name: tapped.join(', '), shelf }, state, words, broken: [] };
};

interface Shown {
  own?: OwnTaps;
  draft?: Draft;
  card?: Card;
  given?: string;
  tell?: 'story';
}

/** The card with what `first` gives it, and a way to show it again as that changes. */
function show(first: Shown) {
  const onWriteTapped = vi.fn();
  const onAnswer = vi.fn(() => Promise.resolve());
  const onReadCard = vi.fn();
  const onUntap = vi.fn();
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  const render = (now: Shown) => {
    root?.render(
      createElement(AskCard, {
        card: now.card ?? asking(),
        takeFocus: false,
        problemWith: () => undefined,
        onAnswer,
        onSkip: vi.fn(),
        onOpen: vi.fn(),
        onAttach: () => Promise.resolve(),
        onTick: () => Promise.resolve(),
        onUntick: () => Promise.resolve(),
        onSearch: () => Promise.resolve(),
        onWriteDraft: vi.fn(),
        resumable: true,
        onResume: vi.fn(),
        onTell: vi.fn(),
        onReadCard,
        onWriteTapped,
        onUntap,
        ...(now.tell === undefined ? {} : { tell: now.tell }),
        ...(now.own === undefined ? {} : { ownTaps: now.own }),
        ...(now.draft === undefined ? {} : { draft: now.draft }),
        ...(now.given === undefined ? {} : { given: now.given }),
      }),
    );
  };
  render(first);
  return { onWriteTapped, onAnswer, onReadCard, onUntap, render };
}

const button = (name: string) => page.getByRole('button', { name, exact: true });
const box = () => page.getByRole('textbox');
const line = () =>
  page.getByText(
    'They likely want to know which charts you’ve used, and what for. Tap what’s true for you.',
  );
const chips = (group: string) =>
  [
    ...page.getByRole('toolbar', { name: group, exact: true }).element().querySelectorAll('button'),
  ].map((chip) => chip.textContent);
const pressed = () =>
  [...document.querySelectorAll('button[aria-pressed="true"]')].map((chip) => chip.textContent);

describe('the taps on a question’s own card', () => {
  it('say what the question is after, those on their resume first, none tapped, over a box for the rest', async () => {
    show({ own: READ });

    await expect.element(line()).toBeVisible();
    expect(chips('On your resume')).toEqual(['Chart plotter']);
    expect(chips('Others they may look for')).toEqual(['Tidewater', 'Kelpscript', 'Seamark']);
    expect(pressed()).toEqual([]);
    await expect
      .element(page.getByRole('textbox', { name: 'What did you use them for? (optional)' }))
      .toBeVisible();
    // The taps are the way in: nothing weaker is offered beside them.
    await expect.element(button('Write it')).toBeVisible();
    await expect.element(button('Skip')).toBeVisible();
    await expect.element(button('Draft from my resume for now')).not.toBeInTheDocument();
  });

  it('have no names of their own where the resume shows none of them', async () => {
    show({ own: { is: 'read', onResume: [], others: ['Tidewater', 'Seamark'] } });
    await expect.element(button('Tidewater')).toBeVisible();

    expect(chips('Tap what’s true for you.')).toEqual(['Tidewater', 'Seamark']);
    await expect.element(page.getByText('Others they may look for')).not.toBeInTheDocument();
    await expect
      .element(page.getByRole('textbox', { name: 'In your own words (optional)' }))
      .toBeVisible();
  });

  it('are one size in both groups, however few a group has', async () => {
    show({ own: READ });
    await expect.element(line()).toBeVisible();
    const widthOf = (name: string) => button(name).element().getBoundingClientRect().width;

    expect(widthOf('Chart plotter')).toBeCloseTo(widthOf('Tidewater'), 1);
    expect(widthOf('Tidewater')).toBeLessThan(160);
  });

  it('are written from, in the card’s order, with what’s typed, which stays in the box meanwhile', async () => {
    const { onWriteTapped, onAnswer, render } = show({ own: READ });
    await button('Seamark').click();
    await button('Tidewater').click();
    expect(pressed()).toEqual(['Tidewater', 'Seamark']);
    await box().fill(TYPED);
    await button('Write it').click();

    expect(onWriteTapped).toHaveBeenCalledExactlyOnceWith(['Tidewater', 'Seamark'], TYPED);
    render({ own: READ, draft: from(['Tidewater', 'Seamark'], 'writing') });
    // The taps stay as they are till there's an answer, and take nothing meanwhile.
    await expect.element(button('Writing it')).toHaveFocus();
    await expect.element(button('Kelpscript')).toBeDisabled();
    await expect.element(box()).toHaveValue(TYPED);
    await expect.element(box()).toHaveAttribute('readonly');
    expect(pressed()).toEqual(['Tidewater', 'Seamark']);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('give way to the answer, which takes the focus, and come back as they were at “Change what I tapped”', async () => {
    const { onUntap, onAnswer, render } = show({ own: READ });
    await button('Tidewater').click();
    await button('Seamark').click();
    await box().fill(TYPED);
    await button('Write it').click();
    const tapped = ['Tidewater', 'Seamark'];
    render({ own: READ, draft: from(tapped, 'writing') });
    await expect.element(button('Writing it')).toBeVisible();
    render({ own: READ, draft: from(tapped, 'written', WRITTEN) });

    await expect.element(page.getByRole('textbox', { name: CHARTS })).toHaveValue(WRITTEN);
    await expect.element(box()).toHaveFocus();
    await expect.element(line()).not.toBeInTheDocument();
    await expect
      .element(page.getByText('Your AI wrote this. Change anything before you fill it in.'))
      .toBeVisible();
    await expect
      .element(page.getByText('From what you tapped, and what your resume says of it.'))
      .toBeVisible();
    await expect.element(button('Fill it in')).toBeVisible();

    await button('Change what I tapped').click();
    expect(onUntap).toHaveBeenCalledOnce();
    render({ own: READ });
    await expect.element(line()).toBeVisible();
    expect(pressed()).toEqual(tapped);
    await expect.element(box()).toHaveValue(TYPED);
    await expect.element(button('Tidewater')).toHaveFocus();
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('are the ones the answer was written from where the card comes back with it', async () => {
    const { render } = show({
      own: READ,
      draft: from(['Chart plotter', 'Kelpscript'], 'written', WRITTEN),
    });
    await expect.element(box()).toHaveValue(WRITTEN);
    render({ own: READ });

    await expect.element(line()).toBeVisible();
    expect(pressed()).toEqual(['Chart plotter', 'Kelpscript']);
    await expect.element(box()).toHaveValue('');
  });

  it('are left out of what’s typed alone, which is filled in as it is', async () => {
    const { onAnswer, onWriteTapped } = show({ own: READ });
    await box().fill('Only paper charts.');
    await expect.element(button('Write it')).not.toBeInTheDocument();
    await button('Fill it in').click();

    expect(onAnswer).toHaveBeenCalledExactlyOnceWith('Only paper charts.');
    expect(onWriteTapped).not.toHaveBeenCalled();
  });

  it('are asked for where “Write it” has nothing to write from', async () => {
    const { onWriteTapped } = show({ own: READ });
    await button('Write it').click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('Tap one, or write a line.');
    expect(onWriteTapped).not.toHaveBeenCalled();
    await button('Tidewater').click();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  });

  it('stay with what’s typed where their AI didn’t answer, for another press with more tapped', async () => {
    const { onWriteTapped, render } = show({ own: READ });
    await button('Tidewater').click();
    await box().fill(TYPED);
    await button('Write it').click();
    render({ own: READ, draft: from(['Tidewater'], 'failed') });

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Your AI didn’t answer. Write it in the box, or try again.');
    await expectReportIt('E229', 'form');
    await expect.element(box()).toHaveValue(TYPED);
    await button('Seamark').click();
    await button('Write it').click();
    expect(onWriteTapped).toHaveBeenLastCalledWith(['Tidewater', 'Seamark'], TYPED);
    render({ own: READ, draft: from(['Tidewater', 'Seamark'], 'waiting') });
    await expect.element(button('Writing it')).toBeVisible();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    await expect.element(box()).toHaveValue(TYPED);
  });

  it('leave what’s typed to be filled in without them where their AI didn’t answer', async () => {
    const { onAnswer, onWriteTapped, render } = show({ own: READ });
    await button('Tidewater').click();
    await expect.element(button('Fill in what I typed')).not.toBeInTheDocument();
    await button('Write it').click();
    render({ own: READ, draft: from(['Tidewater'], 'failed') });

    await button('Fill in what I typed').click();
    await expect.element(page.getByText('Write your answer first.')).toBeVisible();
    await expect.element(box()).toHaveFocus();
    expect(onAnswer).not.toHaveBeenCalled();
    await userEvent.keyboard('Tidewater, for the night crossings.');
    await expect.element(page.getByText('Write your answer first.')).not.toBeInTheDocument();
    await button('Fill in what I typed').click();
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith('Tidewater, for the night crossings.');
    expect(onWriteTapped).toHaveBeenCalledOnce();
  });

  it('say “Filling” while what’s typed is filled in without them, as their AI writes nothing', async () => {
    const { onAnswer, render } = show({ own: READ });
    onAnswer.mockReturnValue(new Promise(() => undefined));
    await button('Tidewater').click();
    await button('Write it').click();
    render({ own: READ, draft: from(['Tidewater'], 'failed') });
    await box().fill('Tidewater, for the night crossings.');
    await button('Fill in what I typed').click();
    await expect.element(button('Filling')).toBeVisible();
    expect(button('Writing it').elements()).toEqual([]);
  });

  it('are read for as the card shows, the box there meanwhile, and come over it', async () => {
    const { onReadCard, render } = show({ own: { is: 'unread' } });
    await expect.element(page.getByText('Working out what they’re after')).toBeVisible();
    await expect.poll(() => onReadCard).toHaveBeenCalled();
    await expect.element(page.getByRole('textbox', { name: CHARTS })).toBeVisible();

    render({ own: { is: 'reading' } });
    await expect.element(page.getByText('Working out what they’re after')).toBeVisible();
    render({ own: READ });
    await expect.element(line()).toBeVisible();
    await expect.element(page.getByText('Working out what they’re after')).not.toBeInTheDocument();
  });

  it('stay off a card they’ve begun to write in, and nothing on it moves', async () => {
    const { render } = show({ own: { is: 'reading' } });
    await expect.element(page.getByText('Working out what they’re after')).toBeVisible();
    const topOf = () => button('Fill it in').element().getBoundingClientRect().top;
    const before = topOf();
    await box().fill('Tidewater, for');
    await expect.element(page.getByText('Working out what they’re after')).not.toBeInTheDocument();
    expect(topOf()).toBeCloseTo(before, 1);

    render({ own: READ });
    await expect.element(line()).not.toBeInTheDocument();
    await expect.element(box()).toHaveValue('Tidewater, for');
    expect(topOf()).toBeCloseTo(before, 1);
    // Not once they've emptied it either: they've gone past the taps.
    await box().fill('');
    await expect.element(line()).not.toBeInTheDocument();
  });

  it('aren’t offered over an answer or a draft of theirs', async () => {
    show({ own: READ, card: asking({ last: { words: 'Paper charts.' } }) });
    await expect.element(box()).toHaveValue('Paper charts.');
    await expect.element(line()).not.toBeInTheDocument();

    root?.unmount();
    document.body.replaceChildren();
    show({ own: READ, given: 'Paper charts.' });
    await expect.element(button('Keep it')).toBeVisible();
    await expect.element(line()).not.toBeInTheDocument();

    root?.unmount();
    document.body.replaceChildren();
    show({
      own: READ,
      draft: {
        id: 'e5',
        from: { id: 'how-1', name: 'My charts', shelf: 'how-i-work' },
        state: 'written',
        words: WRITTEN,
        broken: [],
      },
    });
    await expect.element(box()).toHaveValue(WRITTEN);
    await expect.element(line()).not.toBeInTheDocument();
    await expect.element(button('Change what I tapped')).not.toBeInTheDocument();
  });

  it('can be tapped and written from with the keyboard alone', async () => {
    const { onWriteTapped } = show({ own: READ });
    await expect.element(line()).toBeVisible();
    await userEvent.tab();
    await expect.element(button('Chart plotter')).toHaveFocus();
    await userEvent.keyboard(' ');
    await userEvent.tab();
    await userEvent.keyboard('{ArrowRight} ');
    await userEvent.tab();
    await expect.element(box()).toHaveFocus();
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');

    expect(onWriteTapped).toHaveBeenCalledExactlyOnceWith(['Chart plotter', 'Kelpscript'], '');
  });
});
