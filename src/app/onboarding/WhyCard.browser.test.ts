import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { endMotion, withMotion } from '../../ui/browser-test-motion';
import { expectColumns } from '../../ui/components/chips.fixture';
import {
  expectLandsInItsLines,
  followingOf,
  lastLineWritten,
  marksOf,
  overOf,
  stepsIn,
  writtenSlowly,
} from '../../ui/components/draft-landing.fixture';
import type { RecognitionClass } from '../../speech/hear';
import type { DraftBy } from '../panel/DraftNote';
import { WhyCard } from './WhyCard';

/*
 * The why card on its own, as a person uses it: taps and a line make a draft, which they can change
 * before it's handed on.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

type Write = (
  taps: string[],
  line: string,
  signal: AbortSignal,
) => Promise<{ words: string; by: DraftBy }>;

function show(takeFocus = false, saved?: boolean | 'form', write?: Write, wait?: number) {
  const onUse = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(
    createElement(WhyCard, {
      question: 'What are you looking for in your next role?',
      takeFocus,
      saved,
      write,
      ...(wait === undefined ? {} : { wait }),
      onUse,
    }),
  );
  return { onUse };
}

const card = () => page.getByRole('region', { name: 'One for you' });
const tap = (name: string) => userEvent.click(card().getByRole('button', { name }));
const write = () => userEvent.click(card().getByRole('button', { name: 'Write it' }));
const UNSEEN = 'rgba(0, 0, 0, 0)';

describe('the why card', () => {
  it('drafts the taps and the line, and hands on what goes in', async () => {
    const { onUse } = show();
    await tap('Impact');
    await tap('Growth');
    await expect
      .element(card().getByRole('button', { name: 'Growth' }))
      .toHaveAttribute('aria-pressed', 'true');
    await userEvent.fill(
      card().getByLabelText('In your own words (optional)'),
      'a team that ships weekly',
    );
    await write();
    // An impact asks what it's on first: written here with none picked.
    await expect
      .element(card().getByRole('radiogroup', { name: 'Impact on what?' }))
      .toBeInTheDocument();
    await write();
    const draft = card().getByLabelText('The answer');
    await expect.element(draft).toHaveFocus();
    await expect
      .element(draft)
      .toHaveValue(
        'I’m looking for room to grow and work that makes an impact. A team that ships weekly.',
      );
    await userEvent.click(card().getByRole('button', { name: 'Use this' }));
    expect(onUse).toHaveBeenCalledWith({
      words:
        'I’m looking for room to grow and work that makes an impact. A team that ships weekly.',
      keep: 'I’m looking for room to grow and work that makes an impact. A team that ships weekly.',
      taps: ['growth', 'impact'],
      edited: false,
    });
  });

  it('asks which mission after “Write it”, as a step of its own, and says it in the answer and in what goes in', async () => {
    const { onUse } = show();
    await tap('Growth');
    await tap('A mission I believe in');
    // Not under the chips as one is tapped: all of them and the line stay as they were.
    await expect.element(card().getByText('Which mission?')).not.toBeInTheDocument();
    await expect.element(card().getByRole('button', { name: 'Flexibility' })).toBeVisible();
    await write();
    // The card's next step: the one thing missing, alone, with focus on its first answer.
    const which = card().getByRole('radiogroup', { name: 'Which mission?' });
    await expect.element(which).toBeInTheDocument();
    expect(which.getByRole('radio').elements()).toHaveLength(6);
    await expect.element(which.getByRole('radio', { name: 'Health' })).toHaveFocus();
    // What it asks is the headline now.
    const headline = card().getByText('Which mission?').element();
    expect(getComputedStyle(headline).fontSize).toBe('20px');
    const over = card().getByText('What are you looking for in your next role?').element();
    expect(getComputedStyle(over).fontSize).toBe('15px');
    await expect.element(card().getByRole('button', { name: 'Growth' })).not.toBeInTheDocument();
    await expect
      .element(card().getByLabelText('In your own words (optional)'))
      .not.toBeInTheDocument();
    await userEvent.click(which.getByRole('radio', { name: 'Health' }));
    await write();
    await expect
      .element(card().getByLabelText('The answer'))
      .toHaveValue(
        'I’m looking for room to grow. I want to work on health care, a mission I believe in.',
      );
    await userEvent.click(card().getByRole('button', { name: 'Use this' }));
    expect(onUse).toHaveBeenCalledWith(
      expect.objectContaining({ taps: ['growth', 'mission', 'about:health'] }),
    );
  });

  it('writes it with none picked, and goes back to the taps as they were', async () => {
    show();
    await tap('Growth');
    await tap('Impact');
    await write();
    const which = card().getByRole('radiogroup', { name: 'Impact on what?' });
    await expect.element(which).toBeInTheDocument();
    // Back to the chips, the taps kept, focus on the first.
    await userEvent.click(card().getByRole('button', { name: 'Back' }));
    const growth = card().getByRole('button', { name: 'Growth' });
    await expect.element(growth).toHaveAttribute('aria-pressed', 'true');
    await expect.element(growth).toHaveFocus();
    await expect
      .element(card().getByRole('button', { name: 'Impact' }))
      .toHaveAttribute('aria-pressed', 'true');
    // On again, and written with nothing picked: an impact still says something.
    await write();
    await expect.element(which).toBeInTheDocument();
    await write();
    await expect
      .element(card().getByLabelText('The answer'))
      .toHaveValue('I’m looking for room to grow and work that makes an impact.');
  });

  it('asks nothing once the chip is untapped, and remembers what it was about if it’s tapped again', async () => {
    show();
    await tap('Impact');
    await write();
    await userEvent.click(
      card()
        .getByRole('radiogroup', { name: 'Impact on what?' })
        .getByRole('radio', { name: 'Climate' }),
    );
    await userEvent.click(card().getByRole('button', { name: 'Back' }));
    // Untapped, with something else tapped: "Write it" writes, with no step between.
    await tap('Impact');
    await tap('Growth');
    await write();
    await expect
      .element(card().getByLabelText('The answer'))
      .toHaveValue('I’m looking for room to grow.');
    // Back at the taps and tapped again, the step shows what they said it was on.
    await userEvent.click(card().getByRole('button', { name: 'Change my taps' }));
    await tap('Impact');
    await write();
    await expect
      .element(
        card()
          .getByRole('radiogroup', { name: 'Impact on what?' })
          .getByRole('radio', { name: 'Climate' }),
      )
      .toBeChecked();
  });

  it('says when the person changed the draft', async () => {
    const { onUse } = show();
    await tap('Flexibility');
    await write();
    await userEvent.fill(card().getByLabelText('The answer'), 'Hours I can plan around.');
    await userEvent.click(card().getByRole('button', { name: 'Use this' }));
    expect(onUse).toHaveBeenCalledWith({
      words: 'Hours I can plan around.',
      keep: 'Hours I can plan around.',
      taps: ['flexibility'],
      edited: true,
    });
  });

  it('goes back to the taps as they were', async () => {
    show();
    await tap('Remote work');
    await write();
    await userEvent.click(card().getByRole('button', { name: 'Change my taps' }));
    await expect.element(card().getByRole('button', { name: 'Growth' })).toHaveFocus();
    await expect
      .element(card().getByRole('button', { name: 'Remote work' }))
      .toHaveAttribute('aria-pressed', 'true');
  });

  it('says what it needs, rather than greying out its buttons', async () => {
    const { onUse } = show();
    await write();
    await expect.element(card().getByRole('alert')).toHaveTextContent('Tap one, or write a line.');
    await tap('Growth');
    await expect.element(card().getByRole('alert')).not.toBeInTheDocument();
    await write();
    await userEvent.fill(card().getByLabelText('The answer'), '   ');
    await userEvent.click(card().getByRole('button', { name: 'Use this' }));
    await expect
      .element(card().getByRole('alert'))
      .toHaveTextContent('Write something, or change your taps.');
    expect(onUse).not.toHaveBeenCalled();
  });

  it('takes focus on its first chip when told it’s the first thing left', async () => {
    show(true);
    await expect.element(card().getByRole('button', { name: 'Growth' })).toHaveFocus();
  });

  it('says its answer was saved for next time, or that it couldn’t be', async () => {
    show(false, true);
    await expect
      .element(card().getByRole('status'))
      .toHaveTextContent('Saved. fillfree will use this when a form asks what you want.');
    await expect.element(card().getByRole('button')).not.toBeInTheDocument();
    root?.unmount();
    document.body.replaceChildren();
    show(false, false);
    await expect
      .element(card().getByRole('status'))
      .toHaveTextContent('It’s in the form, but fillfree couldn’t save it for next time.');
    await expectReportIt('E119', 'onboarding');
    root?.unmount();
    document.body.replaceChildren();
    show(false, 'form');
    await expect
      .element(card().getByRole('status'))
      .toHaveTextContent(
        'It’s in the form. It’s about this job alone, so nothing is kept for next time.',
      );
  });

  it('pops its saved check as it says so, however late its card came in', async () => {
    await withMotion();
    show(false, true);
    // As the practice run's panel has it, the card coming in five staggers after the panel.
    document.body.lastElementChild?.setAttribute('data-at', '5');
    const status = card().getByRole('status');
    await expect
      .element(status)
      .toHaveTextContent('Saved. fillfree will use this when a form asks what you want.');
    const mark = status.element().firstElementChild;
    if (mark === null) throw new Error('no check');
    expect(getComputedStyle(mark).animationName).not.toBe('none');
    expect(getComputedStyle(mark).animationDelay).toBe('0s');
  });

  it('says it’s writing while the person’s AI writes the draft, then says who wrote it', async () => {
    let finish: (drafted: { words: string; by: DraftBy }) => void = () => undefined;
    const writeDraft = vi.fn(
      () =>
        new Promise<{ words: string; by: DraftBy }>((done) => {
          finish = done;
        }),
    );
    show(false, undefined, writeDraft);
    await tap('Remote work');
    await userEvent.fill(card().getByLabelText('In your own words (optional)'), 'near the coast');
    await write();
    await expect.element(card().getByRole('status')).toHaveTextContent('Writing it');
    expect(writeDraft).toHaveBeenCalledWith(['remote'], 'near the coast', expect.any(AbortSignal));
    finish({ words: 'Remote work, from somewhere near the coast.', by: 'ai' });
    await expect
      .element(card().getByLabelText('The answer'))
      .toHaveValue('Remote work, from somewhere near the coast.');
    await expect
      .element(
        card().getByText('Your AI wrote this from your taps. Change anything before you use it.'),
      )
      .toBeInTheDocument();
  });

  it('keeps the line tying a want to this job on this form only, unless they made it their own', async () => {
    const drafted = {
      words: 'I want to run a kitchen. Head chefs rotate here, which is that chance.',
      by: 'ai' as const,
      forJob: 'Head chefs rotate here, which is that chance.',
    };
    const { onUse } = show(false, undefined, () => Promise.resolve(drafted));
    await tap('Leading people');
    await write();
    await expect.element(card().getByLabelText('The answer')).toHaveValue(drafted.words);
    await userEvent.click(card().getByRole('button', { name: 'Use this' }));
    expect(onUse).toHaveBeenLastCalledWith(
      expect.objectContaining({ words: drafted.words, keep: 'I want to run a kitchen.' }),
    );
    // With the job's line changed, it's theirs, and kept whole.
    root?.unmount();
    document.body.replaceChildren();
    const again = show(false, undefined, () => Promise.resolve(drafted));
    await tap('Leading people');
    await write();
    await userEvent.fill(
      card().getByLabelText('The answer'),
      'I want to run a kitchen, and I like that head chefs rotate.',
    );
    await userEvent.click(card().getByRole('button', { name: 'Use this' }));
    expect(again.onUse).toHaveBeenLastCalledWith(
      expect.objectContaining({
        keep: 'I want to run a kitchen, and I like that head chefs rotate.',
      }),
    );
    // Only this job's line left, as the AI wrote it: nothing of theirs to keep.
    root?.unmount();
    document.body.replaceChildren();
    const only = show(false, undefined, () => Promise.resolve(drafted));
    await tap('Leading people');
    await write();
    await userEvent.fill(card().getByLabelText('The answer'), drafted.forJob);
    await userEvent.click(card().getByRole('button', { name: 'Use this' }));
    expect(only.onUse).toHaveBeenLastCalledWith(
      expect.objectContaining({ words: drafted.forJob, keep: undefined }),
    );
  });

  it('writes the draft itself when the person’s AI can’t, says so, and asks it again on a press', async () => {
    const answers = [
      () => Promise.reject(new Error('offline')),
      () => Promise.resolve({ words: 'Room to grow, near the coast.', by: 'ai' as const }),
    ];
    show(false, undefined, () => answers.shift()?.() ?? Promise.reject(new Error('Asked twice.')));
    await tap('Growth');
    await write();
    const answer = card().getByLabelText('The answer');
    await expect.element(answer).toHaveValue('I’m looking for room to grow.');
    await expect.element(card().getByText(/^Your AI couldn’t write this one\./)).toBeVisible();
    await expectReportIt('E231', 'form');

    await userEvent.click(card().getByRole('button', { name: 'Ask my AI again' }));
    await expect.element(answer).toHaveValue('Room to grow, near the coast.');
    expect(
      card()
        .getByText(/^Your AI couldn’t write this one\./)
        .elements(),
    ).toEqual([]);
  });

  it('offers their AI again only while the draft is as the card wrote it', async () => {
    show(false, undefined, () => Promise.reject(new Error('offline')));
    await tap('Growth');
    await write();
    const again = card().getByRole('button', { name: 'Ask my AI again' });
    await expect.element(again).toBeVisible();
    await userEvent.fill(card().getByLabelText('The answer'), 'Room to grow, and a boat.');
    await expect.element(again).not.toBeInTheDocument();
  });

  it('stops waiting for the person’s AI when asked, and writes the draft itself', async () => {
    let signalled: AbortSignal | undefined;
    show(false, undefined, (_taps, _line, signal) => {
      signalled = signal;
      return new Promise(() => undefined);
    });
    await tap('Growth');
    await write();
    await expect.element(card().getByRole('status')).toHaveTextContent('Writing it');
    await userEvent.click(card().getByRole('button', { name: 'Write it without AI' }));
    await expect
      .element(card().getByLabelText('The answer'))
      .toHaveValue('I’m looking for room to grow.');
    expect(signalled?.aborted).toBe(true);
    // Their own choice, so nothing went wrong.
    await expect
      .element(card().getByText('From your taps. Change anything before you use it.'))
      .toBeVisible();
  });

  it('writes the draft itself when the person’s AI takes too long', async () => {
    let signalled: AbortSignal | undefined;
    show(
      false,
      undefined,
      (_taps, _line, signal) => {
        signalled = signal;
        return new Promise(() => undefined);
      },
      50,
    );
    await tap('Flexibility');
    await write();
    await expect
      .element(card().getByLabelText('The answer'))
      .toHaveValue('I’m looking for flexibility.');
    expect(signalled?.aborted).toBe(true);
    await expect.element(card().getByText(/^Your AI couldn’t write this one\./)).toBeVisible();
  });

  it('sets “Say it” inside the end of the line’s box, which is the card’s width and keeps it as it listens', async () => {
    // A stand-in for the browser's recognition, on this device, that hears nothing.
    class Hears {
      lang = '';
      interimResults = false;
      continuous = true;
      onresult = null;
      onerror = null;
      onend = null;
      start() {
        return undefined;
      }
      stop() {
        return undefined;
      }
      abort() {
        return undefined;
      }
    }
    const host = document.createElement('div');
    host.style.width = '348px';
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(WhyCard, {
        question: 'What are you looking for in your next role?',
        speech: {
          Class: Hears as unknown as RecognitionClass,
          hearing: { kind: 'device' },
          agreed: false,
          onAgreed: () => undefined,
        },
        onUse: vi.fn(),
      }),
    );
    const box = card().getByRole('textbox', { name: 'In your own words (optional)' });
    const say = card().getByRole('button', { name: 'Say it' });
    await expect.element(say).toBeVisible();
    const [field, button] = [
      box.element().getBoundingClientRect(),
      say.element().getBoundingClientRect(),
    ];
    // The box is as wide as the question above it: beside the button it was 212 pixels, about
    // 22 characters.
    const question = card().getByText('What are you looking for in your next role?').element();
    expect(field.width).toBe(question.getBoundingClientRect().width);
    // The microphone is in its right end, as tall as the box, a full target.
    expect(button.right).toBe(field.right);
    expect(button.top).toBe(field.top);
    expect(button.height).toBe(field.height);
    expect(button.width).toBeGreaterThanOrEqual(44);
    // What's typed stops short of it.
    expect(parseFloat(getComputedStyle(box.element()).paddingRight)).toBeGreaterThanOrEqual(
      button.width,
    );

    await userEvent.click(say);
    await expect.element(card().getByRole('button', { name: 'Stop' })).toBeVisible();
    expect(box.element().getBoundingClientRect().width).toBe(field.width);
    // What it's doing shows under them (and is said from a live region no one sees).
    await expect
      .element(
        card()
          .getByText('Listening on this device… fillfree keeps your words, never the sound.', {
            exact: true,
          })
          .first(),
      )
      .toBeVisible();
  });

  it('a tap never moves a chip: each keeps its place and width, tapped or not', async () => {
    const host = document.createElement('div');
    host.style.width = '348px';
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(WhyCard, {
        question: 'What are you looking for in your next role?',
        onUse: vi.fn(),
      }),
    );
    const growth = card().getByRole('button', { name: 'Growth' });
    await expect.element(growth).toBeVisible();
    // The chips for what they want, all of them, wherever each wraps to.
    const chips = growth.element().parentElement;
    if (chips === null) throw new Error('No chips.');
    const places = () =>
      [...chips.querySelectorAll('button')].map((chip) => {
        const { x, y, width } = chip.getBoundingClientRect();
        return { name: chip.textContent, x, y, width };
      });
    // Untapped, the words are centred, the room for the check not seen.
    for (const chip of chips.querySelectorAll('button')) {
      const words = document.createRange();
      words.selectNodeContents(chip.lastChild ?? chip);
      const [said, box] = [words.getBoundingClientRect(), chip.getBoundingClientRect()];
      const off = said.left + said.width / 2 - (box.left + box.width / 2);
      expect(Math.abs(off), chip.textContent).toBeLessThan(0.1);
    }
    const before = places();
    await tap('Growth');
    await tap('A mission I believe in');
    // A pressed chip shrinks for a moment and eases back (`--press-scale`), which isn't a move: its
    // place is read once that's over. Firefox could still be easing when read at once.
    await Promise.allSettled(
      chips.getAnimations({ subtree: true }).map(({ finished }) => finished),
    );
    expect(places()).toEqual(before);
    // Tapped, it takes the colour a chosen answer takes, in each theme.
    const chosen = document.createElement('span');
    chosen.style.background = 'var(--primary)';
    card().element().append(chosen);
    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset['theme'] = theme;
      const colour = getComputedStyle(growth.element()).backgroundColor;
      expect(colour, theme).toBe(getComputedStyle(chosen).backgroundColor);
    }
    chosen.remove();
    delete document.documentElement.dataset['theme'];
  });

  it('sets its chips two to a row, in even columns', async () => {
    const host = document.createElement('div');
    host.style.width = '348px';
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(WhyCard, {
        question: 'What are you looking for in your next role?',
        onUse: vi.fn(),
      }),
    );
    const growth = card().getByRole('button', { name: 'Growth' });
    await expect.element(growth).toBeVisible();
    const chips = growth.element().parentElement;
    if (chips === null) throw new Error('No chips.');
    expectColumns(chips, 2);
  });

  it('sets “Write it” at its own width, with “I’ll type it myself” beside it on its line', async () => {
    const host = document.createElement('div');
    host.style.width = '348px';
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(WhyCard, {
        question: 'What are you looking for in your next role?',
        onUse: vi.fn(),
        onSkip: vi.fn(),
      }),
    );
    const write = card().getByRole('button', { name: 'Write it' });
    const skip = card().getByRole('button', { name: 'I’ll type it myself' });
    await expect.element(skip).toBeVisible();
    const [button, link] = [write.element(), skip.element()].map((element) =>
      element.getBoundingClientRect(),
    );
    if (button === undefined || link === undefined) throw new Error('No buttons.');
    // Its own width: its words and its padding, not what's left of the row.
    const words = write.element().scrollWidth;
    expect(button.width).toBeLessThanOrEqual(words + 1);
    expect(button.width).toBeLessThan(150);
    // The link right after it, their middles level, 16 pixels on, as a link beside a button is.
    expect(link.left - button.right).toBeCloseTo(16, 0);
    expect(Math.abs(link.top + link.height / 2 - (button.top + button.height / 2))).toBeLessThan(1);
  });

  /** The card in a room 300 pixels tall, less than its chips need, as a short panel gives it. */
  async function showInShortRoom() {
    // Only a short window leaves the practice panel so little for its card.
    const { innerWidth, innerHeight } = window;
    onTestFinished(() => page.viewport(innerWidth, innerHeight));
    await page.viewport(innerWidth, 640);
    const host = document.createElement('div');
    host.style.cssText = 'display: flex; flex-direction: column; width: 348px; height: 300px';
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(WhyCard, {
        question: 'What are you looking for in your next role?',
        onUse: vi.fn(),
      }),
    );
  }
  /** What scrolls the chips: the box their group is in. */
  const scroller = () => {
    const box = card().getByRole('button', { name: 'Growth' }).element()
      .parentElement?.parentElement;
    if (!box) throw new Error('The chips are in nothing.');
    return box;
  };
  /** Which of its edges are marked as having more past them. */
  const marked = () => ({
    above: scroller().hasAttribute('data-above'),
    below: scroller().hasAttribute('data-below'),
  });

  it('in less room than it needs, keeps its question and its button and scrolls its chips, marking the edge with more past it', async () => {
    await showInShortRoom();
    const button = card().getByRole('button', { name: 'Write it' });
    await expect.element(button).toBeVisible();
    await expect.poll(marked).toEqual({ above: false, below: true });
    // The card is the room's height, its button inside it, and the chips scroll.
    const outline = card().element().getBoundingClientRect();
    expect(outline.height).toBe(300);
    expect(button.element().getBoundingClientRect().bottom).toBeLessThan(outline.bottom);
    expect(scroller().scrollHeight).toBeGreaterThan(scroller().clientHeight);

    scroller().scrollTop = 40;
    await expect.poll(marked).toEqual({ above: true, below: true });
    scroller().scrollTop = scroller().scrollHeight;
    await expect.poll(marked).toEqual({ above: true, below: false });
  });

  it('in less room than it needs, what “Say it” says comes into view under the box', async () => {
    // A stand-in for the browser's recognition, on this device, that hears nothing.
    class Hears {
      lang = '';
      interimResults = false;
      continuous = true;
      onresult = null;
      onerror = null;
      onend = null;
      start() {
        return undefined;
      }
      stop() {
        return undefined;
      }
      abort() {
        return undefined;
      }
    }
    const host = document.createElement('div');
    host.style.cssText = 'display: flex; flex-direction: column; width: 348px; height: 300px';
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(WhyCard, {
        question: 'What are you looking for in your next role?',
        speech: {
          Class: Hears as unknown as RecognitionClass,
          hearing: { kind: 'device' },
          agreed: false,
          onAgreed: () => undefined,
        },
        onUse: vi.fn(),
      }),
    );
    const say = card().getByRole('button', { name: 'Say it' });
    await expect.element(say).toBeVisible();
    // The box is past the foot of what the card shows, so the microphone is pressed by keyboard.
    say.element().focus();
    await userEvent.keyboard('{Enter}');
    const status = card()
      .getByText('Listening on this device… fillfree keeps your words, never the sound.', {
        exact: true,
      })
      .first();
    await expect.element(status).toBeVisible();
    // Inside what the card shows of its chips: it was under the fold of what scrolls, unseen.
    const [shown, words] = [
      scroller().getBoundingClientRect(),
      status.element().getBoundingClientRect(),
    ];
    expect(words.top).toBeGreaterThanOrEqual(shown.top);
    expect(words.bottom).toBeLessThanOrEqual(shown.bottom);
  });

  it('in a room it only just fits, what “Say it” says ends at the box’s end, with room under it', async () => {
    class Hears {
      lang = '';
      interimResults = false;
      continuous = true;
      onresult = null;
      onerror = null;
      onend = null;
      start() {
        return undefined;
      }
      stop() {
        return undefined;
      }
      abort() {
        return undefined;
      }
    }
    const host = document.createElement('div');
    host.style.cssText = 'display: flex; flex-direction: column; width: 348px';
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(WhyCard, {
        question: 'What are you looking for in your next role?',
        speech: {
          Class: Hears as unknown as RecognitionClass,
          hearing: { kind: 'device' },
          agreed: false,
          onAgreed: () => undefined,
        },
        onUse: vi.fn(),
      }),
    );
    const say = card().getByRole('button', { name: 'Say it' });
    await expect.element(say).toBeVisible();
    // Its own height, to the pixel: all of it fits, until one more line shows under the box.
    host.style.height = `${String(Math.ceil(card().element().getBoundingClientRect().height))}px`;
    expect(marked()).toEqual({ above: false, below: false });
    await userEvent.click(say);
    const status = card()
      .getByText('Listening on this device… fillfree keeps your words, never the sound.', {
        exact: true,
      })
      .first();
    await expect.element(status).toBeVisible();
    // The box now scrolls, by that line, and is at its end: nothing more under it, so no
    // hairline there, and the line isn't against the box's edge (it stopped 5 pixels short,
    // the box having got that much shorter as it began to scroll).
    await expect.poll(marked).toEqual({ above: true, below: false });
    const [shown, words] = [
      scroller().getBoundingClientRect(),
      status.element().getBoundingClientRect(),
    ];
    expect(shown.bottom - words.bottom).toBeGreaterThanOrEqual(4);
  });

  it('still marks the edge when the chips come back from the draft', async () => {
    await showInShortRoom();
    await tap('Growth');
    await write();
    await userEvent.click(card().getByRole('button', { name: 'Change my taps' }));
    await expect.element(card().getByRole('button', { name: 'Growth' })).toBeVisible();
    await expect.poll(marked).toEqual({ above: false, below: true });
    scroller().scrollTop = scroller().scrollHeight;
    await expect.poll(marked).toEqual({ above: true, below: false });
  });

  it('writes a new draft in over its box a line at a time, then hands it to the box', async () => {
    await withMotion();
    show();
    // As the practice run's panel has it, the card coming in five staggers after the panel.
    document.body.lastElementChild?.setAttribute('data-at', '5');
    await tap('Growth');
    await userEvent.fill(
      card().getByLabelText('In your own words (optional)'),
      'a crew that plans each crossing together, from the tide tables to the last ferry home',
    );
    await write();
    const draft = card().getByLabelText('The answer');
    await expect.element(draft).toHaveFocus();
    const box = draft.element() as HTMLTextAreaElement;
    const over = overOf(box);
    if (over === null) throw new Error('nothing over the box');
    expect(over.textContent).toBe(box.value);
    expect(getComputedStyle(box).color).toBe(UNSEEN);
    const [drawn, under] = [over, box].map(
      (each) => each.getBoundingClientRect().toJSON() as object,
    );
    expect(drawn).toEqual(under);
    expectLandsInItsLines(box, over);
    const marks = marksOf(over);
    // The box's own caret unseen while the draft is written: the drawn one is its.
    expect(getComputedStyle(box).caretColor).toBe(UNSEEN);
    const carets = new Set<string>();
    // Every animation over the box held at `ms` after the draft came, however late its card did.
    const hold = (ms: number) => {
      for (const animation of over.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = ms;
      }
    };
    const written = (mark: Element) =>
      parseFloat(getComputedStyle(mark).getPropertyValue('--landed-typed'));
    const caret = (mark: Element) => getComputedStyle(mark, '::after');
    // Nothing written as it comes; then each line in turn, 8ms a letter, from 100ms, the caret at
    // the end of what's written, the line before done and its caret gone.
    hold(0);
    expect(marks.map(written)).toEqual(marks.map(() => 0));
    let from = 0;
    for (const [turn, mark] of marks.entries()) {
      const letters = mark.textContent.length;
      hold(100 + 8 * (from + letters / 2));
      from += letters;
      marks.forEach((each, index) => {
        if (index < turn) expect(written(each)).toBe(100);
        else if (index > turn) expect(written(each)).toBe(0);
        else expect(written(each)).toBeCloseTo(50, 0);
      });
      expect(caret(mark).opacity).toBe('1');
      carets.add(caret(mark).borderRightColor);
      const { m41: x } = new DOMMatrix(caret(mark).transform);
      expect(Math.abs(x + (1 - written(mark) / 100) * mark.offsetWidth)).toBeLessThan(1);
      if (turn > 0) expect(caret(marks[turn - 1] ?? document.body).opacity).toBe('0');
    }
    // All written, and their marks still on, 200ms on; then they wipe off together.
    hold(100 + 8 * from + 150);
    expect(marks.map(written)).toEqual(marks.map(() => 100));
    expect(
      new Set(marks.map((mark) => getComputedStyle(mark).getPropertyValue('--landed-wiped'))),
    ).toEqual(new Set(['0%']));
    const wipes = marks.map((mark) => getComputedStyle(mark).animationDelay.split(', ')[1]);
    expect(new Set(wipes)).toEqual(new Set([`${String((300 + 8 * from) / 1000)}s`]));
    endMotion(over);
    await expect.poll(() => overOf(box)).toBeNull();
    expect(getComputedStyle(box).color).not.toBe(UNSEEN);
    // The drawn caret in the box's words' own colour, as a field's caret is.
    expect(carets).toEqual(new Set([getComputedStyle(box).color]));
  });

  it('has its buttons out of reach until the draft is written in, or finished by a press on the card', async () => {
    await withMotion();
    writtenSlowly();
    const { onUse } = show();
    await tap('Growth');
    const drafted = async () => {
      await write();
      const draft = card().getByLabelText('The answer');
      await expect.element(draft).toHaveFocus();
      const box = draft.element();
      const [note, buttons] = followingOf(box);
      if (note === undefined || buttons === undefined) throw new Error('nothing after the box');
      expect(getComputedStyle(note).opacity).toBe('1');
      expect(buttons.inert).toBe(true);
      return { box, buttons };
    };
    const first = await drafted();
    await lastLineWritten(first.box);
    await expect.poll(() => first.buttons.inert).toBe(false);
    await userEvent.click(card().getByRole('button', { name: 'Change my taps' }));
    const second = await drafted();
    await userEvent.click(card().getByText('Use this', { exact: true }), { force: true });
    expect(overOf(second.box)).toBeNull();
    expect(second.buttons.inert).toBe(false);
    expect(onUse).not.toHaveBeenCalled();
  });

  it('brings each step in from the right, and the taps back from the left', async () => {
    await withMotion();
    const came = stepsIn();
    show();
    await tap('A mission I believe in');
    const which = card().getByRole('radiogroup', { name: 'Which mission?' });
    await write();
    await expect.element(which).toBeInTheDocument();
    await expect.poll(() => came).toEqual(['onward']);
    await userEvent.click(card().getByRole('button', { name: 'Back' }));
    await expect.poll(() => came).toEqual(['onward', 'back']);
    await write();
    await expect.element(which).toBeInTheDocument();
    await write();
    await expect.element(card().getByLabelText('The answer')).toHaveFocus();
    await expect.poll(() => came).toEqual(['onward', 'back', 'onward', 'onward']);
  });

  it('shows the box’s own caret as the draft’s last line is written, while its marks wipe off', async () => {
    await withMotion();
    writtenSlowly();
    show();
    await tap('Growth');
    await write();
    const draft = card().getByLabelText('The answer');
    await expect.element(draft).toHaveFocus();
    const box = draft.element();
    expect(getComputedStyle(box).caretColor).toBe(UNSEEN);
    await lastLineWritten(box);
    await expect.poll(() => getComputedStyle(box).caretColor).not.toBe(UNSEEN);
    expect(overOf(box)).not.toBeNull();
    expect(getComputedStyle(box).color).toBe(UNSEEN);
  });

  it('lands the draft the person’s AI wrote too, and a key hands it to the box at once', async () => {
    await withMotion();
    writtenSlowly();
    let finish: (drafted: { words: string; by: DraftBy }) => void = () => undefined;
    show(
      false,
      undefined,
      () =>
        new Promise((done) => {
          finish = done;
        }),
    );
    await tap('Remote work');
    await write();
    await expect.element(card().getByRole('status')).toHaveTextContent('Writing it');
    finish({ words: 'Remote work, from somewhere near the coast.', by: 'ai' });
    const draft = card().getByLabelText('The answer');
    await expect.element(draft).toHaveFocus();
    const box = draft.element();
    expect(overOf(box)?.textContent).toBe('Remote work, from somewhere near the coast.');
    await userEvent.keyboard('{End}');
    expect(overOf(box)).toBeNull();
    expect(getComputedStyle(box).color).not.toBe(UNSEEN);
  });

  it('with reduced motion, has the draft in its box at once', async () => {
    show();
    await tap('Growth');
    await write();
    const draft = card().getByLabelText('The answer');
    await expect.element(draft).toHaveFocus();
    expect(overOf(draft.element())).toBeNull();
    expect(getComputedStyle(draft.element()).color).not.toBe(UNSEEN);
  });

  it('in less room than it needs, the draft’s box gets shorter, and its buttons stay in the card', async () => {
    await showInShortRoom();
    await tap('Growth');
    await write();
    const draft = card().getByLabelText('The answer');
    await expect.element(draft).toBeVisible();
    const outline = card().element().getBoundingClientRect();
    expect(outline.height).toBe(300);
    const use = card().getByRole('button', { name: 'Use this' }).element().getBoundingClientRect();
    expect(use.bottom).toBeLessThan(outline.bottom);
    // Shorter than the four lines it has with room, never under two.
    const box = draft.element();
    const { lineHeight, paddingTop, paddingBottom } = getComputedStyle(box);
    const lines =
      (box.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom)) /
      parseFloat(lineHeight);
    expect(lines).toBeGreaterThanOrEqual(2);
    expect(lines).toBeLessThan(4);
    // It sizes with the card, so it has no grip of its own to drag.
    expect(getComputedStyle(box).resize).toBe('none');
    // Who wrote it is in the type a connect card's note is in, not the caption's 12 pixels.
    const note = card().getByText('From your taps. Change anything before you use it.').element();
    expect(getComputedStyle(note).fontSize).toBe('14px');
  });
});
