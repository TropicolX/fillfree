import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import type { FieldOption } from '../../page/snapshot/fields';
import { fakeRecognition } from '../../speech/fake-recognition';
import { overOf, writtenSlowly } from '../../ui/components/draft-landing.fixture';
import type { Speech } from '../../ui/components/SayIt';
import { lookOf, takenIn } from '../../ui/components/taken.fixture';
import { contrast } from '../../ui/browser-test-contrast';
import { withMotion } from '../../ui/browser-test-motion';
import type { Checked } from '../../writing/checked';
import { AskCard } from './AskCard';
import { ANSWER_FIRST, PICK_FIRST, type Ask, type Card } from './cards';

/* The card the side panel asks a question in, on its own, as a person uses it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const YES = choice('Yes');
const NO = choice('No');
const SPONSORSHIP = 'Will you now or in the future need sponsorship to work here?';

const asking = (ask: Ask, more: Partial<Card> = {}): Card => ({
  id: 'e7',
  question: SPONSORSHIP,
  about: '',
  hint: '',
  why: 'fillfree never guesses this.',
  ask,
  ...more,
});

function show(
  asked: Card,
  {
    takeFocus = false,
    problemWith = () => undefined,
    onAnswer = vi.fn(() => Promise.resolve()),
    given,
    speech,
    onTone,
  }: {
    takeFocus?: boolean;
    problemWith?: (words: string) => string | undefined;
    onAnswer?: (answer: string | FieldOption) => Promise<void>;
    given?: string;
    speech?: Speech;
    onTone?: (words: string, signal: AbortSignal) => Promise<Checked | undefined>;
  } = {},
) {
  const onSkip = vi.fn();
  const onOpen = vi.fn();
  const onAttach = vi.fn(() => Promise.resolve());
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  const draw = (shown: Card) => {
    root?.render(
      createElement(AskCard, {
        card: shown,
        takeFocus,
        problemWith,
        onAnswer,
        onSkip,
        onOpen,
        onAttach,
        onTick: () => Promise.resolve(),
        onUntick: () => Promise.resolve(),
        onSearch: () => Promise.resolve(),
        ...(given === undefined ? {} : { given }),
        speech,
        onTone,
      }),
    );
  };
  draw(asked);
  /** The same card drawn again, as the panel does when what it knows of the question changes. */
  const again = (shown: Card) => {
    flushSync(() => {
      draw(shown);
    });
  };
  return { onAnswer, onSkip, onOpen, onAttach, again };
}

const card = () => page.getByRole('region', { name: /^One for you/ });
const press = (name: string) => userEvent.click(card().getByRole('button', { name }));

describe('the card that asks a question', () => {
  it('keeps the form’s hint nearer its question than the answers are', async () => {
    const HINT = 'You can change this later.';
    show(asking({ with: 'buttons', choices: [YES, NO] }, { hint: HINT }));
    await expect.element(card().getByText(HINT)).toBeVisible();
    const question = card().getByRole('heading').element().getBoundingClientRect();
    const hint = card().getByText(HINT).element().getBoundingClientRect();
    expect(hint.top - question.bottom).toBeCloseTo(12, 0);
  });

  it('keeps “Skip” near its foot, its words as far from the edge as the card’s others, a whole target to press', async () => {
    show(asking({ with: 'buttons', choices: [YES, NO] }));
    const skip = card().getByRole('button', { name: 'Skip' });
    await expect.element(skip).toBeVisible();
    const words = document.createRange();
    words.selectNodeContents(skip.element());
    const at = words.getBoundingClientRect();
    const title = card().getByText('One for you').element().getBoundingClientRect();
    const edge = card().element().getBoundingClientRect();
    expect(Math.abs(edge.bottom - at.bottom - (title.top - edge.top))).toBeLessThan(5);
    const why = card().getByText('fillfree never guesses this.').element().getBoundingClientRect();
    expect(at.top - why.bottom).toBeLessThan(20);
    expect(skip.element().getBoundingClientRect().height).toBe(44);
    // All of the target is its own: the row's reach into the padding cuts none of it.
    const middle = edge.left + 12;
    expect(document.elementFromPoint(middle, edge.bottom - 6)).toBe(skip.element());
  });

  it('asks in the form’s own words, with its choices as buttons, and hands on the one pressed', async () => {
    const taking = Promise.withResolvers<undefined>();
    const onAnswer = vi.fn(() => taking.promise);
    show(asking({ with: 'buttons', choices: [YES, NO] }), { onAnswer });

    await expect.element(card().getByRole('heading', { name: SPONSORSHIP })).toBeVisible();
    await expect.element(card().getByText('fillfree never guesses this.')).toBeVisible();
    const answers = card().getByRole('group', { name: SPONSORSHIP });
    expect(answers.getByRole('button').elements()).toHaveLength(2);
    // Nothing to type, so nothing to press but an answer or "Skip".
    await expect
      .element(card().getByRole('button', { name: 'Fill it in' }))
      .not.toBeInTheDocument();

    await press('No');
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(NO);
    // While the answer is on its way into the form, the card takes no other, and the one pressed
    // shows as taken, filled at once with reduced motion.
    const [yes, no] = answers.getByRole('button').elements();
    await expect.element(card().getByRole('button', { name: 'Yes' })).toBeDisabled();
    await expect.element(card().getByRole('button', { name: 'Skip' })).toBeDisabled();
    expect(no && lookOf(no)).toEqual(takenIn(card().element()));
    expect(yes && lookOf(yes).fill).not.toBe(takenIn(card().element()).fill);
    // The form has it; where the card stays, it asks again as it was.
    taking.resolve(undefined);
    await expect.element(card().getByRole('button', { name: 'Yes' })).toBeEnabled();
    expect(no && lookOf(no).fill).not.toBe(takenIn(card().element()).fill);
  });

  it('edges an answer to press at 3:1 on the card and on the answer, as a tap card’s chips are', async () => {
    show(asking({ with: 'buttons', choices: [YES, NO] }));
    const answer = card().getByRole('button', { name: 'Yes' });
    await expect.element(answer).toBeVisible();
    const { borderTopColor, backgroundColor } = getComputedStyle(answer.element());
    const behind = getComputedStyle(card().element()).backgroundColor;
    expect(contrast(borderTopColor, behind)).toBeGreaterThanOrEqual(3);
    expect(contrast(borderTopColor, backgroundColor)).toBeGreaterThanOrEqual(3);
  });

  it('fills the answer pressed in from the left, then hands it on, the others faded', async () => {
    await withMotion();
    const taking = Promise.withResolvers<undefined>();
    let sent = 0;
    const onAnswer = vi.fn(() => {
      sent = performance.now();
      return taking.promise;
    });
    show(asking({ with: 'buttons', choices: [YES, NO] }), { onAnswer });
    const no = card().getByRole('button', { name: 'No' });
    await expect.element(no).toBeVisible();
    let pressed = Infinity;
    no.element().addEventListener('pointerup', () => {
      pressed = performance.now();
    });

    await press('No');
    // Its fill sweeps in (--moment-pick, 360ms) before it goes in.
    await expect.poll(() => onAnswer.mock.calls.length).toBe(1);
    expect(sent - pressed).toBeGreaterThanOrEqual(350);
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(NO);
    await expect.poll(() => lookOf(no.element())).toEqual(takenIn(card().element()));
    expect(getComputedStyle(no.element()).opacity).toBe('1');
    const yes = card().getByRole('button', { name: 'Yes' });
    expect(Number(getComputedStyle(yes.element()).opacity)).toBeLessThan(1);
    taking.resolve(undefined);
    await expect.element(yes).toBeEnabled();
  });

  it('sends nothing where the card goes while the answer pressed fills', async () => {
    await withMotion();
    const { onAnswer } = show(asking({ with: 'buttons', choices: [YES, NO] }));
    await press('No');
    root?.unmount();
    root = undefined;
    await new Promise((done) => setTimeout(done, 500));
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('sets its choices one a row when any is too long to share one, and two a row when none is', async () => {
    const lefts = () =>
      new Set(
        card()
          .getByRole('group')
          .getByRole('button')
          .elements()
          .map((each) => Math.round(each.getBoundingClientRect().left)),
      ).size;
    show(asking({ with: 'buttons', choices: [YES, NO] }));
    await expect.element(card().getByRole('button', { name: 'Yes' })).toBeVisible();
    expect(lefts()).toBe(2);
    root?.unmount();
    document.body.replaceChildren();

    show(
      asking({
        with: 'buttons',
        choices: [YES, NO, choice('I am not sure yet, and would like to talk about it')],
      }),
    );
    await expect.element(card().getByRole('button', { name: 'Yes' })).toBeVisible();
    expect(lefts()).toBe(1);
  });

  it('takes words: pressed with none, says to write them first, and Enter sends a line', async () => {
    const { onAnswer } = show(
      asking({ with: 'words', lines: 'one', type: 'url' }, { question: 'GitHub', why: '' }),
    );
    const box = card().getByRole('textbox', { name: 'GitHub' });
    // Pressed before anything's typed, it says what it waits for, where they're to type it.
    await press('Fill it in');
    await expect.element(box).toHaveAccessibleDescription(ANSWER_FIRST);
    await expect.element(box).toHaveAttribute('aria-invalid', 'true');
    await expect.element(box).toHaveFocus();
    expect(onAnswer).not.toHaveBeenCalled();

    await userEvent.fill(box, 'github.com/linnea-example');
    await expect.element(card().getByText(ANSWER_FIRST)).not.toBeInTheDocument();
    await userEvent.type(box, '{Enter}');

    expect(onAnswer).toHaveBeenCalledExactlyOnceWith('github.com/linnea-example');
  });

  it('asks a date in the browser’s own date box, and sends it as the box gives it', async () => {
    const { onAnswer } = show(
      asking(
        { with: 'words', lines: 'one', type: 'date' },
        { question: 'When did you last sail?', why: '' },
      ),
    );
    const box = card().getByLabelText('When did you last sail?');
    await expect.element(box).toHaveAttribute('type', 'date');

    await userEvent.fill(box, '2026-11-03');
    await press('Fill it in');

    expect(onAnswer).toHaveBeenCalledExactlyOnceWith('2026-11-03');
  });

  it('says beside the box why the form can’t take the words, sends nothing, and keeps them', async () => {
    const { onAnswer } = show(
      asking(
        { with: 'words', lines: 'several', type: 'text', longest: 6 },
        { question: 'Call sign', hint: 'As on your licence.' },
      ),
      {
        problemWith: (words) =>
          words.length > 6 ? 'This field takes 6 characters at most. Yours is 11.' : undefined,
      },
    );
    const box = card().getByRole('textbox', { name: 'Call sign' });
    await expect.element(card().getByText('As on your licence.')).toBeVisible();

    await userEvent.fill(box, 'GOLF-KILO-9');
    // How much of the room is used shows as they type.
    await expect.element(card().getByText('11 of 6 characters')).toBeVisible();
    await press('Fill it in');
    await expect
      .element(card().getByText('This field takes 6 characters at most. Yours is 11.'))
      .toBeVisible();
    expect(onAnswer).not.toHaveBeenCalled();
    await expect.element(box).toHaveValue('GOLF-KILO-9');

    // Changing the words takes the message away, and words that fit go in.
    await userEvent.fill(box, 'GK9');
    await expect
      .element(card().getByText('This field takes 6 characters at most. Yours is 11.'))
      .not.toBeInTheDocument();
    await press('Fill it in');
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith('GK9');
  });

  it('offers many choices as a list, and fills in the one picked', async () => {
    const ports = [
      'Aberdeen',
      'Belfast',
      'Bristol',
      'Cardiff',
      'Dover',
      'Hull',
      'Leith',
      'Oban',
      'Poole',
    ].map(choice);
    const { onAnswer } = show(
      asking(
        { with: 'list', choices: ports },
        { question: 'Which port are you nearest?', why: '' },
      ),
    );
    // Pressed with nothing picked, it says to pick one, on the list.
    const list = card().getByRole('button', { name: /Which port are you nearest\?/ });
    await press('Fill it in');
    await expect.element(card().getByText(PICK_FIRST)).toBeVisible();
    await expect.element(list).toHaveFocus();
    expect(onAnswer).not.toHaveBeenCalled();

    await userEvent.click(list);
    await userEvent.click(page.getByRole('option', { name: 'Dover' }));
    await expect.element(card().getByText(PICK_FIRST)).not.toBeInTheDocument();
    await press('Fill it in');

    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(ports[4]);
  });

  it('says what a question is part of, and leaves it for the page on “Skip”', async () => {
    const { onAnswer, onSkip } = show(
      asking(
        { with: 'words', lines: 'one', type: 'text' },
        { question: 'Line 2', about: 'Home address' },
      ),
    );
    await expect.element(card().getByText('Home address')).toBeVisible();

    await press('Skip');

    expect(onSkip).toHaveBeenCalledOnce();
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('starts afresh for another field worded the same: nothing typed for the first is in its box', async () => {
    const line2 = (id: string, about: string) =>
      asking(
        { with: 'words', lines: 'one', type: 'text' },
        { id, question: 'Line 2', about, why: '' },
      );
    const { onAnswer } = show(line2('e7', 'Home address'));
    const box = card().getByRole('textbox', { name: 'Line 2' });
    await userEvent.fill(box, 'Flat 4');
    await expect.element(box).toHaveValue('Flat 4');

    // The next card asks the same words of another field.
    root?.render(
      createElement(AskCard, {
        card: line2('e9', 'Mailing address'),
        takeFocus: true,
        problemWith: () => undefined,
        onAnswer,
        onSkip: () => undefined,
        onOpen: () => undefined,
        onAttach: () => Promise.resolve(),
        onTick: () => Promise.resolve(),
        onUntick: () => Promise.resolve(),
        onSearch: () => Promise.resolve(),
      }),
    );

    await expect.element(card().getByText('Mailing address')).toBeVisible();
    await expect.element(card().getByRole('textbox', { name: 'Line 2' })).toHaveValue('');
    await expect.element(card().getByRole('heading', { name: 'Line 2' })).toHaveFocus();
  });

  it('offers to show the choices of a list that keeps them off the page, saying what that does there', async () => {
    const { onOpen, onAnswer } = show(asking({ with: 'opening' }, { question: 'Country' }));

    await expect
      .element(card().getByText('fillfree opens the list on the page to read them.'))
      .toBeVisible();
    await press('Show its choices');

    expect(onOpen).toHaveBeenCalledOnce();
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('takes a file the form asks for, of the kinds it takes, and hands it on', async () => {
    const why =
      'fillfree has no file of your resume yet. Choose it here, and fillfree keeps it for the next form too.';
    const { onAttach, onAnswer } = show(
      asking({ with: 'file', accept: '.pdf, .docx' }, { question: 'Resume', why }),
    );
    await expect.element(card().getByText(why)).toBeVisible();
    await expect.element(card().getByRole('button', { name: 'Choose a file' })).toBeVisible();
    // The chooser behind the button offers the kinds the form takes.
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input?.accept).toBe('.pdf,.docx');

    if (input === null) throw new Error('The card has no file chooser.');
    const file = new File(['%PDF-1.7'], 'linnea-haverkamp.pdf', { type: 'application/pdf' });
    await userEvent.upload(input, file);

    expect(onAttach).toHaveBeenCalledExactlyOnceWith(file);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('says what was answered when it’s an answer gone back to, and its way out is to keep it', async () => {
    const { onAnswer, onSkip } = show(asking({ with: 'buttons', choices: [YES, NO] }), {
      given: 'No',
    });
    // What they answered, in place of why the question is theirs.
    await expect
      .element(card().getByText('You answered “No”. Choose again, or keep it.'))
      .toBeVisible();
    await expect.element(card().getByText('fillfree never guesses this.')).not.toBeInTheDocument();
    await expect.element(card().getByRole('button', { name: 'Skip' })).not.toBeInTheDocument();

    await press('Yes');
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(YES);
    await press('Keep it');
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it('starts a box with the words answered before, to be changed', async () => {
    const { onAnswer } = show(
      asking({ with: 'words', lines: 'one', type: 'text' }, { question: 'Preferred name' }),
      { given: 'Linnea' },
    );
    const box = card().getByRole('textbox', { name: 'Preferred name' });
    await expect.element(box).toHaveValue('Linnea');
    await expect
      .element(card().getByText('What you answered is in the box. Change it, or keep it.'))
      .toBeVisible();

    await userEvent.fill(box, 'Linn');
    await press('Fill it in');

    expect(onAnswer).toHaveBeenCalledExactlyOnceWith('Linn');
  });

  it('gives its question focus when it follows another card, and not when it’s the first', async () => {
    show(asking({ with: 'buttons', choices: [YES, NO] }));
    await expect.element(card().getByRole('heading')).toBeVisible();
    await expect.element(card().getByRole('heading')).not.toHaveFocus();
    root?.unmount();
    document.body.replaceChildren();

    show(asking({ with: 'buttons', choices: [YES, NO] }), { takeFocus: true });
    await expect.element(card().getByRole('heading')).toHaveFocus();
  });
});

describe('a card whose question an earlier form asked', () => {
  it('says what was answered then under its choices, and takes whichever is pressed', async () => {
    const { onAnswer } = show(
      asking({ with: 'buttons', choices: [YES, NO] }, { last: { words: 'No', choice: 1 } }),
    );
    // What they answered then, in place of why the question is theirs, and ahead of the
    // choices: read first, so the one that says it is found by name.
    const then = card().getByText('Last time you answered “No”.');
    await expect.element(then).toBeVisible();
    await expect.element(card().getByText('fillfree never guesses this.')).not.toBeInTheDocument();
    const answers = card().getByRole('group', { name: SPONSORSHIP }).element();
    expect(
      then.element().compareDocumentPosition(answers) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Nothing goes into the form until they press, and the other answer is as good as the old.
    expect(onAnswer).not.toHaveBeenCalled();

    await press('Yes');
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(YES);
  });

  it('starts a box with what was typed then, to fill in as it is or change first', async () => {
    const { onAnswer } = show(
      asking(
        { with: 'words', lines: 'one', type: 'url' },
        { question: 'GitHub', why: '', last: { words: 'github.com/linnea-example' } },
      ),
    );
    await expect
      .element(card().getByRole('textbox', { name: 'GitHub' }))
      .toHaveValue('github.com/linnea-example');
    await expect
      .element(
        card().getByText(
          'What you answered last time is in the box. Change it, or fill it in as it is.',
        ),
      )
      .toBeVisible();
    expect(onAnswer).not.toHaveBeenCalled();

    await press('Fill it in');
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith('github.com/linnea-example');
  });

  it('starts a box with an answer to a question asked another way, saying which question', async () => {
    const then = 'Why do you want to work at Harbour Ferries?';
    const words = 'Coastal Crossings runs the crossing I grew up on.';
    const { onAnswer } = show(
      asking(
        { with: 'words', lines: 'several', type: 'text' },
        {
          question: 'What draws you to Coastal Crossings?',
          why: '',
          last: { words, asked: then },
        },
      ),
    );
    await expect
      .element(card().getByRole('textbox', { name: 'What draws you to Coastal Crossings?' }))
      .toHaveValue(words);
    await expect
      .element(
        card().getByText(
          `Your answer to “${then}” is in the box. Change it, or fill it in as it is.`,
        ),
      )
      .toBeVisible();
    expect(onAnswer).not.toHaveBeenCalled();

    await press('Fill it in');
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(words);
  });

  it('puts an answer to a question asked another way in the box when it comes after the card', async () => {
    const then = 'Why do you want to work at Harbour Ferries?';
    const words = 'Coastal Crossings runs the crossing I grew up on.';
    const asked = asking(
      { with: 'words', lines: 'several', type: 'text' },
      { question: 'What draws you to Coastal Crossings?' },
    );
    const { onAnswer, again } = show(asked);
    const box = card().getByRole('textbox', { name: 'What draws you to Coastal Crossings?' });
    await expect.element(box).toHaveValue('');
    // Their AI matches the two once the card is up: the answer goes into the empty box, and the
    // card says which question it answered.
    again({ ...asked, last: { words, asked: then } });
    await expect.element(box).toHaveValue(words);
    await expect
      .element(
        card().getByText(
          `Your answer to “${then}” is in the box. Change it, or fill it in as it is.`,
        ),
      )
      .toBeVisible();

    await press('Fill it in');
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(words);
  });

  it('drops “Write your answer first.” once an answer asked another way fills the box', async () => {
    const asked = asking(
      { with: 'words', lines: 'several', type: 'text' },
      { question: 'What draws you to Coastal Crossings?' },
    );
    const { again } = show(asked);
    const box = card().getByRole('textbox', { name: 'What draws you to Coastal Crossings?' });
    await press('Fill it in');
    await expect.element(box).toHaveAccessibleDescription(ANSWER_FIRST);

    const words = 'Coastal Crossings runs the crossing I grew up on.';
    again({ ...asked, last: { words, asked: 'Why do you want to work at Harbour Ferries?' } });
    await expect.element(box).toHaveValue(words);
    await expect.element(card().getByText(ANSWER_FIRST)).not.toBeInTheDocument();
    await expect.element(box).not.toHaveAttribute('aria-invalid');
  });

  it('drops “Pick one first.” once an answer asked another way picks from the list', async () => {
    const asked = asking(
      { with: 'list', choices: ['Dover', 'Hull', 'Leith'].map(choice) },
      { question: 'Which port are you nearest?', why: '' },
    );
    const { again } = show(asked);
    await press('Fill it in');
    await expect.element(card().getByText(PICK_FIRST)).toBeVisible();

    again({ ...asked, last: { words: 'Hull', choice: 1 } });
    await expect
      .element(card().getByRole('button', { name: /Which port are you nearest\?/ }))
      .toHaveTextContent('Hull');
    await expect.element(card().getByText(PICK_FIRST)).not.toBeInTheDocument();
  });

  it('keeps what they typed before an answer asked another way comes, and doesn’t say it’s in', async () => {
    const asked = asking(
      { with: 'words', lines: 'several', type: 'text' },
      { question: 'What draws you to Coastal Crossings?' },
    );
    const { again } = show(asked);
    const box = card().getByRole('textbox', { name: 'What draws you to Coastal Crossings?' });
    await userEvent.fill(box, 'The early crossings.');
    again({
      ...asked,
      last: {
        words: 'Coastal Crossings runs the crossing I grew up on.',
        asked: 'Why do you want to work at Harbour Ferries?',
      },
    });
    // Their words stay, and the card says why the question is theirs, as it did.
    await expect.element(box).toHaveValue('The early crossings.');
    await expect.element(card().getByText('fillfree never guesses this.')).toBeVisible();
    await expect.element(card().getByText(/is in the box/)).not.toBeInTheDocument();
  });

  it('starts a list on the choice that says the same, and on none where none does', async () => {
    const ports = [
      'Aberdeen',
      'Belfast',
      'Bristol',
      'Cardiff',
      'Dover',
      'Hull',
      'Leith',
      'Oban',
      'Poole',
    ].map(choice);
    const nearest = { question: 'Which port are you nearest?', why: '' };
    const { onAnswer } = show(
      asking({ with: 'list', choices: ports }, { ...nearest, last: { words: 'dover', choice: 4 } }),
    );
    await expect.element(card().getByText('Last time you answered “dover”.')).toBeVisible();

    await press('Fill it in');
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(ports[4]);
    root?.unmount();
    document.body.replaceChildren();

    // An answer this form's list doesn't offer is still said, with nothing picked for them.
    const again = show(
      asking({ with: 'list', choices: ports }, { ...nearest, last: { words: 'Stranraer' } }),
    );
    await expect.element(card().getByText('Last time you answered “Stranraer”.')).toBeVisible();
    await press('Fill it in');
    await expect.element(card().getByText(PICK_FIRST)).toBeVisible();
    expect(again.onAnswer).not.toHaveBeenCalled();
  });
});

describe('a delicate question’s card, with a tone (SPEC 2.4)', () => {
  const GAP = 'Please explain any gaps in your employment history.';
  const THEIRS = 'I took eight months off to look after my dad after his operation.';
  const BRIEF = 'I took eight months off to care for my dad.';
  const delicate = () =>
    asking(
      { with: 'words', lines: 'several', type: 'text' },
      { question: GAP, tone: 'brief and positive' },
    );
  const box = () => card().getByRole('textbox', { name: GAP });
  const line = () => card().getByRole('status');
  /** Their AI's tone, answering when the test says. */
  const toning = () => {
    const said = Promise.withResolvers<Checked | undefined>();
    const onTone = vi.fn<(words: string, signal: AbortSignal) => Promise<Checked | undefined>>(
      () => said.promise,
    );
    return { said, onTone };
  };

  it('says their words again in its tone at a press, and puts nothing in until they fill it in', async () => {
    const { said, onTone } = toning();
    const { onAnswer } = show(delicate(), { onTone });
    await userEvent.fill(box(), THEIRS);
    await press('Make it brief and positive');

    expect(onTone).toHaveBeenCalledExactlyOnceWith(THEIRS, expect.any(AbortSignal));
    // While it's said again, their words stay, the box takes nothing typed, and nothing goes in.
    await expect.element(line()).toHaveTextContent('Making it brief and positive');
    await expect.element(box()).toHaveValue(THEIRS);
    await expect.element(box()).toHaveAttribute('readonly');
    await expect.element(card().getByRole('button', { name: 'Fill it in' })).toBeDisabled();

    said.resolve({ ok: true, words: BRIEF, broken: [] });
    await expect.element(box()).toHaveValue(BRIEF);
    await expect
      .element(line())
      .toHaveTextContent(
        'Your AI made it brief and positive from what you wrote. Check it says only what’s true.',
      );
    expect(onAnswer).not.toHaveBeenCalled();
    await press('Fill it in');
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(BRIEF);
  });

  it('puts their words back as they wrote them on “Back to my words”', async () => {
    const { said, onTone } = toning();
    show(delicate(), { onTone });
    await userEvent.fill(box(), THEIRS);
    await press('Make it brief and positive');
    said.resolve({ ok: true, words: BRIEF, broken: [] });
    await expect.element(box()).toHaveValue(BRIEF);

    await press('Back to my words');
    await expect.element(box()).toHaveValue(THEIRS);
    await expect.element(line()).not.toBeInTheDocument();
    await expect
      .element(card().getByRole('button', { name: 'Make it brief and positive' }))
      .toBeVisible();
  });

  it('writes its words in over theirs, and puts theirs back at once', async () => {
    await withMotion();
    writtenSlowly();
    const { said, onTone } = toning();
    show(delicate(), { onTone });
    await userEvent.fill(box(), THEIRS);
    await press('Make it brief and positive');
    said.resolve({ ok: true, words: BRIEF, broken: [] });
    await expect.element(box()).toHaveValue(BRIEF);
    expect(overOf(box().element())?.textContent).toBe(BRIEF);
    await expect.element(card().getByRole('button', { name: 'Fill it in' })).toBeDisabled();

    await press('Back to my words');
    await expect.element(box()).toHaveValue(THEIRS);
    expect(overOf(box().element())).toBeNull();
    await expect.element(card().getByRole('button', { name: 'Fill it in' })).toBeEnabled();
  });

  it('keeps their words where what comes back isn’t taken, or nothing does, and says which', async () => {
    // Only their AI not answering is an error, with a code: the others are the check at work.
    for (const [back, says, code] of [
      [
        { ok: false, why: 'a name they never gave' },
        'Your AI’s version said more than you did, so your words are as you wrote them.',
        undefined,
      ],
      [
        { ok: false, why: 'a list' },
        'fillfree couldn’t use your AI’s version, so your words are as you wrote them.',
        undefined,
      ],
      [undefined, 'Your AI didn’t answer, so your words are as you wrote them.', 'E230'],
    ] as const) {
      const { said, onTone } = toning();
      show(delicate(), { onTone });
      await userEvent.fill(box(), THEIRS);
      await press('Make it brief and positive');
      said.resolve(back);

      await expect.element(line()).toHaveTextContent(says);
      if (code === undefined)
        expect(page.getByRole('link', { name: 'Report it' }).all()).toEqual([]);
      else await expectReportIt(code, 'form');
      await expect.element(box()).toHaveValue(THEIRS);
      // Another try is a press away.
      await expect
        .element(card().getByRole('button', { name: 'Make it brief and positive' }))
        .toBeEnabled();
      root?.unmount();
      document.body.replaceChildren();
    }
  });

  it('asks for their own words first where the box has none, and asks their AI nothing', async () => {
    const { onTone } = toning();
    show(delicate(), { onTone });
    await press('Make it brief and positive');

    await expect
      .element(card().getByText('Write what’s true first, in your own words.'))
      .toBeVisible();
    await expect.element(box()).toHaveFocus();
    expect(onTone).not.toHaveBeenCalled();
  });

  it('says no more of words they’ve cleared, once pressed again with the box empty', async () => {
    const { said, onTone } = toning();
    show(delicate(), { onTone });
    await userEvent.fill(box(), THEIRS);
    await press('Make it brief and positive');
    said.resolve({ ok: false, why: 'a name they never gave' });
    await expect.element(line()).toBeInTheDocument();

    await userEvent.clear(box());
    await press('Make it brief and positive');
    await expect
      .element(card().getByText('Write what’s true first, in your own words.'))
      .toBeVisible();
    await expect.element(line()).not.toBeInTheDocument();
    expect(onTone).toHaveBeenCalledTimes(1);
  });

  it('lets its request go as the card goes', async () => {
    const { onTone } = toning();
    show(delicate(), { onTone });
    await userEvent.fill(box(), THEIRS);
    await press('Make it brief and positive');
    const signal = onTone.mock.calls[0]?.[1];

    root?.unmount();
    root = undefined;
    expect(signal?.aborted).toBe(true);
  });

  it('offers no tone where it’s left out: no AI writes there', async () => {
    show(delicate());
    await expect.element(box()).toBeVisible();
    await expect
      .element(card().getByRole('button', { name: 'Make it brief and positive' }))
      .not.toBeInTheDocument();
  });
});

describe('an open answer said rather than typed', () => {
  const OPEN = 'What draws you to working on the water?';

  it('takes it said into the box they can fix, and puts it in the form', async () => {
    const { Class, hears } = fakeRecognition();
    const { onAnswer } = show(
      asking({ with: 'words', lines: 'several', type: 'text' }, { question: OPEN, why: '' }),
      { speech: { Class, hearing: { kind: 'device' }, agreed: false, onAgreed: () => undefined } },
    );

    await userEvent.click(card().getByRole('button', { name: 'Say it' }));
    hears('The sea air and the early starts');
    const box = card().getByRole('textbox');
    await expect.element(box).toHaveValue('The sea air and the early starts');
    await userEvent.click(card().getByRole('button', { name: 'Stop' }));
    await userEvent.fill(box, 'The sea air, and the early starts.');
    await userEvent.click(card().getByRole('button', { name: 'Fill it in' }));

    expect(onAnswer).toHaveBeenCalledWith('The sea air, and the early starts.');
  });

  it('says the answer is going in where that takes a while, and sends it once', async () => {
    const taking = Promise.withResolvers<undefined>();
    const onAnswer = vi.fn(async () => {
      await taking.promise;
    });
    show(asking({ with: 'words', lines: 'one', type: 'text' }, { question: OPEN, why: '' }), {
      onAnswer,
    });
    const box = card().getByRole('textbox');
    await userEvent.fill(box, 'The sea air.');
    await userEvent.keyboard('{Enter}');
    const filling = card().getByRole('button', { name: 'Filling' });
    await expect.element(filling).toHaveTextContent('Filling');
    await expect.element(filling).toHaveAttribute('aria-disabled', 'true');
    await filling.click({ force: true });
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith('The sea air.');
    taking.resolve(undefined);
    await expect.element(card().getByRole('button', { name: 'Fill it in' })).toBeEnabled();
  });

  it('stops listening once the answer is going in, so nothing rewrites it', async () => {
    const { Class, hears } = fakeRecognition();
    // The form takes its time: the answer is going in for the rest of the test.
    const onAnswer = vi.fn(() => new Promise<void>(() => undefined));
    show(asking({ with: 'words', lines: 'several', type: 'text' }, { question: OPEN, why: '' }), {
      onAnswer,
      speech: { Class, hearing: { kind: 'device' }, agreed: false, onAgreed: () => undefined },
    });

    await userEvent.click(card().getByRole('button', { name: 'Say it' }));
    hears('The sea air');
    const box = card().getByRole('textbox');
    await expect.element(box).toHaveValue('The sea air');
    await userEvent.click(card().getByRole('button', { name: 'Fill it in' }));
    hears('and something said after');

    expect(onAnswer).toHaveBeenCalledWith('The sea air');
    await expect.element(box).toHaveValue('The sea air');
    await expect.element(card().getByRole('button', { name: 'Say it' })).toBeDisabled();
  });

  it('has no microphone for a line that asks a fact', async () => {
    const { Class } = fakeRecognition();
    show(asking({ with: 'words', lines: 'one', type: 'email' }, { question: 'Email', why: '' }), {
      speech: { Class, hearing: { kind: 'device' }, agreed: false, onAgreed: () => undefined },
    });

    await expect.element(card().getByRole('textbox')).toBeVisible();
    expect(document.body.querySelector('[aria-label="Say it"]')).toBeNull();
  });
});
