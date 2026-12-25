import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { fakeRecognition } from '../../speech/fake-recognition';
import { withMotion } from '../../ui/browser-test-motion';
import {
  expectLandsInItsLines,
  lastLineWritten,
  marksOf,
  overOf,
  writtenSlowly,
} from '../../ui/components/draft-landing.fixture';
import type { Speech } from '../../ui/components/SayIt';
import { AskCard } from './AskCard';
import type { Card } from './cards';
import type { Draft, Version } from './seen';

/* The draft on a question's own card (DESIGN 6, "A draft on the question's card"), as a person sees it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const WRITTEN = 'I asked the skipper to swap the night shifts, and we sailed on time.';
const TOLD = 'The ferry rota left the harbour short, so I swapped the shifts round.';

const asking = (question = DISAGREED): Card => ({
  id: 'e5',
  question,
  about: '',
  hint: '',
  why: 'fillfree never guesses this.',
  ask: { with: 'words', lines: 'several', type: 'text' },
});

const draft = (more: Partial<Draft> = {}): Draft => ({
  id: 'e5',
  from: { id: 'story-7', name: 'Swapped the ferry rota', shelf: 'stories' },
  state: 'written',
  words: WRITTEN,
  broken: [],
  ...more,
});

/** The card with a draft, and a way to show it again as the draft moves on. */
function show(
  first: Draft | undefined,
  asked = asking(),
  given?: string,
  /** Offers "Not quite me", and the microphone. */
  offers: { notQuite?: true; speech?: Speech } = {},
) {
  const onAnswer = vi.fn(() => Promise.resolve());
  const onSkip = vi.fn();
  const onWriteDraft = vi.fn();
  const onSwapDraft = vi.fn();
  const onNotQuite = vi.fn();
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  const render = (now: Draft | undefined) => {
    root?.render(
      createElement(AskCard, {
        card: asked,
        takeFocus: false,
        problemWith: () => undefined,
        onAnswer,
        onSkip,
        onOpen: vi.fn(),
        onAttach: () => Promise.resolve(),
        onTick: () => Promise.resolve(),
        onUntick: () => Promise.resolve(),
        onSearch: () => Promise.resolve(),
        ...(now === undefined ? {} : { draft: now }),
        onWriteDraft,
        onSwapDraft,
        ...(offers.notQuite === undefined ? {} : { onNotQuite }),
        speech: offers.speech,
        ...(given === undefined ? {} : { given }),
      }),
    );
  };
  render(first);
  return { onAnswer, onSkip, onWriteDraft, onSwapDraft, onNotQuite, render };
}

const box = () => page.getByRole('textbox');
const fillIn = () => page.getByRole('button', { name: 'Fill it in' });
const notQuiteMe = () => page.getByRole('button', { name: 'Not quite me' });

describe('the draft on a question’s card', () => {
  it('asks for it once as the card shows it waiting, and says it’s writing, the box shut meanwhile', async () => {
    const { onWriteDraft, onSkip, render } = show(draft({ state: 'waiting', words: '' }));
    await expect.element(page.getByRole('status')).toHaveTextContent('Writing it from your story…');
    // Asked for from an effect, which runs after the card is drawn: on a busy machine, after the
    // words above are read.
    await expect.poll(() => onWriteDraft).toHaveBeenCalledOnce();

    render(draft({ state: 'writing', words: '' }));
    await expect.element(page.getByRole('status')).toHaveTextContent('Writing it from your story…');
    await expect.element(box()).toHaveAttribute('readonly');
    await expect.element(box()).toHaveValue('');
    await expect.element(fillIn()).toBeDisabled();
    await expect.element(page.getByText(/^From your story/)).not.toBeInTheDocument();
    expect(onWriteDraft).toHaveBeenCalledOnce();

    // Skip still lets the question go, and the request with it.
    await page.getByRole('button', { name: 'Skip' }).click();
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it('keeps the box as it was where a draft from the resume ends with none, and says why', async () => {
    const resume: Draft['from'] = {
      id: 'resume:0',
      name: 'Deck officer at Harbour Ferries',
      shelf: 'stories',
    };
    // Typed while their press waited for the page, before the draft was asked for.
    const { render } = show(undefined);
    await userEvent.fill(box(), 'I rebuilt the rota.');
    render(draft({ from: resume, state: 'writing', words: '' }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Writing it from your resume…');
    render(draft({ from: resume, state: 'failed', words: '' }));

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your AI didn’t answer. Write it in the box, or try again.');
    await expectReportIt('E229', 'form');
    await expect.element(box()).toHaveValue('I rebuilt the rota.');
    await expect.element(box()).not.toHaveAttribute('readonly');
    await expect.element(fillIn()).toBeEnabled();

    render(draft({ from: resume, state: 'writing', words: '' }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Writing it from your resume…');
    render(draft({ from: resume, state: 'unanswered', words: '' }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your resume doesn’t say enough for this one.');
    await expect.element(box()).toHaveValue('I rebuilt the rota.');
    // Nothing came, so nothing is said of where it came from.
    await expect.element(page.getByText(/^From your/)).not.toBeInTheDocument();
  });

  it('puts the draft in the box as it comes, says where it’s from, and fills it in as they leave it', async () => {
    const { onAnswer, render } = show(draft({ state: 'writing', words: '' }));
    render(draft());

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your AI wrote this. Change anything before you fill it in.');
    await expect.element(box()).toHaveValue(WRITTEN);
    await expect.element(box()).not.toHaveAttribute('readonly');
    await expect.element(page.getByText('From your story: Swapped the ferry rota.')).toBeVisible();

    await userEvent.fill(box(), `${WRITTEN} Nobody missed a crossing.`);
    await fillIn().click();
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(`${WRITTEN} Nobody missed a crossing.`);
  });

  it('has strokes of the highlighter in the empty box while it’s written', async () => {
    const { render } = show(draft({ state: 'waiting', words: '' }));
    await expect.element(box()).toHaveValue('');
    const strokes = () => box().element().parentElement?.querySelector('[data-strokes]') ?? null;
    const lines = [...(strokes()?.children ?? [])].map((line) => line.getBoundingClientRect());
    expect(lines).toHaveLength(4);
    const area = box().element().getBoundingClientRect();
    const type = getComputedStyle(box().element());
    const left = area.left + parseFloat(type.borderLeftWidth) + parseFloat(type.paddingLeft);
    for (const line of lines) {
      expect(line.left).toBeCloseTo(left, 0);
      expect(line.right).toBeLessThan(area.right);
      expect(line.bottom).toBeLessThan(area.bottom);
      expect(line.height).toBeGreaterThan(0);
    }
    // Only seen: the card's line says it's being written.
    expect(strokes()?.getAttribute('aria-hidden')).toBe('true');

    render(draft({ state: 'writing', words: '' }));
    expect(strokes()).not.toBeNull();
    // With reduced motion it's there at once, and they're gone.
    render(draft());
    await expect.element(box()).toHaveValue(WRITTEN);
    expect(strokes()).toBeNull();
  });

  it('has no strokes over words of theirs, nor where no draft is on its way', async () => {
    const strokes = () => document.querySelector('[data-strokes]');
    const { render } = show(undefined);
    await expect.element(box()).toBeVisible();
    expect(strokes()).toBeNull();
    await userEvent.fill(box(), 'I rebuilt the rota.');
    render(draft({ state: 'writing', words: '' }));
    await expect.element(page.getByRole('status')).toHaveTextContent('Writing it from your story…');
    expect(strokes()).toBeNull();
    render(draft({ state: 'failed', words: '' }));
    await userEvent.clear(box());
    expect(strokes()).toBeNull();
  });

  it('has no strokes go as a draft is written over words of theirs', async () => {
    await withMotion();
    writtenSlowly();
    const { render } = show(undefined);
    await userEvent.fill(box(), 'I rebuilt the rota.');
    render(draft({ state: 'writing', words: '' }));
    await expect.element(page.getByRole('status')).toHaveTextContent('Writing it from your story…');
    render(draft());
    await expect.element(box()).toHaveValue(WRITTEN);
    expect(overOf(box().element())).not.toBeNull();
    expect(document.querySelector('[data-strokes]')).toBeNull();
  });

  it('has its strokes where its lines come, and go as it’s written over them', async () => {
    await withMotion();
    writtenSlowly();
    const { render } = show(draft({ state: 'writing', words: '' }));
    const strokes = () => document.querySelector('[data-strokes]');
    await expect.poll(() => strokes()?.getAttribute('data-strokes')).toBe('waiting');
    const middles = (lines: Iterable<Element> = []) =>
      [...lines].map((line) => {
        const { top, bottom } = line.getBoundingClientRect();
        // In the box, which the longer line over it moves down.
        return (top + bottom) / 2 - box().element().getBoundingClientRect().top;
      });
    const waited = middles(strokes()?.children);
    // Longer than its strokes are many.
    const long = `${WRITTEN} ${WRITTEN} ${WRITTEN}`;
    render(draft({ words: long }));
    await expect.element(box()).toHaveValue(long);
    const over = overOf(box().element());
    const written = middles(over === null ? [] : marksOf(over));
    expect(waited).toHaveLength(4);
    waited.forEach((middle, at) => {
      expect(Math.abs(middle - (written[at] ?? NaN))).toBeLessThanOrEqual(1);
    });
    expect(strokes()?.getAttribute('data-strokes')).toBe('going');
    await Promise.all((strokes()?.getAnimations() ?? []).map(({ finished }) => finished));
    const gone = strokes();
    if (gone !== null) expect(getComputedStyle(gone).opacity).toBe('0');
    await lastLineWritten(box().element() as HTMLTextAreaElement);
    await expect.poll(strokes).toBeNull();
  });

  it('writes the draft in over its box a line at a time, and is ready once its last line is', async () => {
    await withMotion();
    writtenSlowly();
    const { onAnswer, render } = show(draft({ state: 'writing', words: '' }), asking(), undefined, {
      notQuite: true,
    });
    await expect.element(fillIn()).toBeDisabled();
    render(draft());
    await expect.element(box()).toHaveValue(WRITTEN);
    const area = box().element() as HTMLTextAreaElement;
    const over = overOf(area);
    if (over === null) throw new Error('nothing over the box');
    const [drawn, under] = [over, area].map(
      (each) => each.getBoundingClientRect().toJSON() as object,
    );
    expect(drawn).toEqual(under);
    expect(getComputedStyle(over).borderTopColor).toBe('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(area).color).toBe('rgba(0, 0, 0, 0)');
    expectLandsInItsLines(area, over);
    // What it's from is said from the first; the ways to use it wait.
    await expect.element(page.getByText('From your story: Swapped the ferry rota.')).toBeVisible();
    await expect.element(fillIn()).toBeDisabled();
    await expect.element(notQuiteMe()).toBeDisabled();
    await expect.element(page.getByRole('button', { name: 'Skip' })).toBeEnabled();

    await lastLineWritten(area);
    await expect.element(fillIn()).toBeEnabled();
    await expect.element(notQuiteMe()).toBeEnabled();
    expect(overOf(area)).not.toBeNull();
    await userEvent.click(fillIn());
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(WRITTEN);
  });

  it('writes it in the box’s own lines at every width, a line as wide as the box too', async () => {
    await withMotion();
    writtenSlowly();
    const { render } = show(draft({ state: 'writing', words: '' }));
    await expect.element(fillIn()).toBeDisabled();
    render(draft({ words: `${WRITTEN} ${WRITTEN} ${WRITTEN}` }));
    await expect.poll(() => overOf(box().element())).not.toBeNull();
    const area = box().element() as HTMLTextAreaElement;
    const host = area.closest('section')?.parentElement;
    for (let width = 280; width <= 340; width += 4) {
      if (host != null) host.style.width = `${String(width)}px`;
      // The draft follows its box as the browser says it has a new size, before it's next drawn.
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const over = overOf(area);
      if (over === null) throw new Error('nothing over the box');
      expectLandsInItsLines(area, over);
    }
  });

  it('finishes the writing at a press, on “Fill it in” too, and fills nothing in with it', async () => {
    await withMotion();
    writtenSlowly();
    const { onAnswer, onNotQuite, render } = show(
      draft({ state: 'writing', words: '' }),
      asking(),
      undefined,
      { notQuite: true },
    );
    const pressed = [
      page.getByRole('heading'),
      page.getByText('Not quite me', { exact: true }),
      page.getByText('Fill it in', { exact: true }),
    ];
    for (const on of pressed) {
      render(draft({ state: 'writing', words: '' }));
      await expect.element(box()).toHaveAttribute('readonly');
      render(draft());
      await expect.element(box()).not.toHaveAttribute('readonly');
      expect(overOf(box().element())).not.toBeNull();
      await userEvent.click(on, { force: true });
      expect(overOf(box().element())).toBeNull();
      await expect.element(fillIn()).toBeEnabled();
      await expect.element(notQuiteMe()).toBeVisible();
    }
    expect(onNotQuite).not.toHaveBeenCalled();
    expect(onAnswer).not.toHaveBeenCalled();
    await userEvent.click(fillIn());
    expect(onAnswer).toHaveBeenCalledOnce();
  });

  it('writes it in clear of the microphone in the end of its box', async () => {
    await withMotion();
    writtenSlowly();
    const { Class } = fakeRecognition();
    const { render } = show(draft({ state: 'writing', words: '' }), asking(), undefined, {
      speech: { Class, hearing: { kind: 'device' }, agreed: false, onAgreed: () => undefined },
    });
    await expect.element(box()).toHaveAttribute('readonly');
    render(draft());
    await expect.element(box()).toHaveValue(WRITTEN);
    const area = box().element() as HTMLTextAreaElement;
    const over = overOf(area);
    if (over === null) throw new Error('nothing over the box');
    expect(parseFloat(getComputedStyle(area).paddingRight)).toBeGreaterThan(40);
    expectLandsInItsLines(area, over);
  });

  it('has words they’ve read or left already in its box at once', async () => {
    await withMotion();
    const { render } = show(draft());
    await expect.element(box()).toHaveValue(WRITTEN);
    expect(overOf(box().element())).toBeNull();
    // Their own words, where nothing was written.
    render(draft({ state: 'writing', words: '' }));
    await expect.element(box()).toHaveAttribute('readonly');
    render(draft({ state: 'own', words: TOLD }));
    await expect.element(box()).toHaveValue(TOLD);
    expect(overOf(box().element())).toBeNull();
    // One of two versions, picked.
    const version = { broken: [], end: 'short sentences' } as unknown as Version;
    const two: [Version, Version] = [
      { ...version, words: WRITTEN },
      { ...version, words: TOLD },
    ];
    render(draft({ state: 'two', words: '', two }));
    await expect.element(page.getByRole('group', { name: 'First version' })).toBeVisible();
    render(draft());
    await expect.element(box()).toHaveValue(WRITTEN);
    expect(overOf(box().element())).toBeNull();
    await expect.element(fillIn()).toBeEnabled();
    // A story swapped back to, as they left it.
    render(draft({ state: 'writing', words: '', swap: 'another' }));
    await expect.element(box()).toHaveAttribute('readonly');
    render(draft({ swap: 'best', box: 'I swapped the shifts, and we sailed.' }));
    await expect.element(box()).toHaveValue('I swapped the shifts, and we sailed.');
    expect(overOf(box().element())).toBeNull();
    await expect.element(fillIn()).toBeEnabled();
  });

  it('puts a draft for a box of one line in at once, ready', async () => {
    await withMotion();
    const oneLine: Card = { ...asking(), ask: { with: 'words', lines: 'one', type: 'text' } };
    const { render } = show(draft({ state: 'writing', words: '' }), oneLine);
    render(draft());
    await expect.element(box()).toHaveValue(WRITTEN);
    await expect.element(fillIn()).toBeEnabled();
  });

  it('says a rule the draft breaks under the box, checked again as they type, and still fills it in', async () => {
    const { onAnswer } = show(draft(), asking(`${DISAGREED} (10 words max)`));
    const help = page.getByText('14 words, over 10. Change it before you fill it in.');
    await expect.element(help).toBeVisible();
    await expect.element(fillIn()).toBeEnabled();

    await userEvent.clear(box());
    await userEvent.type(box(), 'I swapped the night shifts round.');
    await expect.element(help).not.toBeInTheDocument();
    await expect.element(page.getByText(/Change it before you fill it in/)).not.toBeInTheDocument();
    await fillIn().click();
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith('I swapped the night shifts round.');
  });

  it('says a rule the hint under the question sets, as one the question sets', async () => {
    show(draft(), { ...asking(), hint: 'Please keep it to 10 words max.' });
    await expect
      .element(page.getByText('14 words, over 10. Change it before you fill it in.'))
      .toBeVisible();
  });

  it('offers their own words where nothing was written, and names another shelf as what they told it', async () => {
    show(draft({ state: 'own', words: TOLD }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your story is in the box. Change it, or fill it in as it is.');
    await expect.element(box()).toHaveValue(TOLD);

    root?.unmount();
    document.body.replaceChildren();
    show(
      draft({
        state: 'own',
        words: 'I write the plan down before the shift starts.',
        from: { id: 'how-1', name: '', shelf: 'how-i-work' },
      }),
      asking('What’s your working style?'),
    );
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('What you told me is in the box. Change it, or fill it in as it is.');
    // With no name, nothing under the box: the line over it has said whose words they are.
    await expect.element(page.getByText(/^From what you told me/)).not.toBeInTheDocument();
  });

  it('says nothing of where their own words are from where the story’s name is how they open', async () => {
    const first = {
      id: 'story-8',
      name: 'The ferry rota left the harbour short',
      shelf: 'stories' as const,
    };
    show(draft({ state: 'own', words: TOLD, from: first, covers: ['helping someone'] }));
    await expect.element(box()).toHaveValue(TOLD);
    await expect
      .element(
        page.getByText('Saved to your stories. It also fits questions about helping someone.'),
      )
      .toBeVisible();
    await expect.element(page.getByText(/^From your story/)).not.toBeInTheDocument();
  });

  it('writes it from what they told it on another shelf, and keeps a name’s own stop', async () => {
    show(
      draft({
        state: 'writing',
        words: '',
        from: { id: 'how-1', name: 'Plan first', shelf: 'how-i-work' },
      }),
      asking('What’s your working style?'),
    );
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Writing it from what you told me…');

    root?.unmount();
    document.body.replaceChildren();
    show(draft({ from: { id: 'story-8', name: 'Kept the crossing on time…', shelf: 'stories' } }));
    await expect
      .element(page.getByText('From your story: Kept the crossing on time…'))
      .toBeVisible();
  });

  it('says a rule’s words from a capital, as a sentence of the help', async () => {
    show(draft(), asking('What tools do you use on watch? Please answer in bullet points.'));
    await expect
      .element(page.getByText('Not in bullet points. Change it before you fill it in.'))
      .toBeVisible();
  });

  it('shows what was answered on a card gone back to, not the draft', async () => {
    const { onWriteDraft } = show(
      draft({ state: 'waiting', words: '' }),
      asking(),
      'I swapped the shifts.',
    );
    await expect
      .element(page.getByText('What you answered is in the box. Change it, or keep it.'))
      .toBeVisible();
    await expect.element(box()).toHaveValue('I swapped the shifts.');
    await expect.element(page.getByRole('status')).not.toBeInTheDocument();
    expect(onWriteDraft).not.toHaveBeenCalled();
  });

  it('says what else a story just told covers on a line of its own, once it’s written', async () => {
    const covers = ['a tight deadline', 'taking the lead'];
    const { render } = show(draft({ state: 'writing', words: '', covers }));
    await expect.element(page.getByText('Writing it from your story…')).toBeVisible();
    expect(document.body.textContent).not.toContain('Saved to your stories');

    render(draft({ covers }));
    const from = page.getByText('From your story: Swapped the ferry rota.');
    const also = page.getByText(
      'Saved to your stories. It also fits questions about a tight deadline and taking the lead.',
    );
    await expect.element(also).toBeVisible();
    // Under where it's from, on a line of its own.
    expect(from.element().nextElementSibling).toBe(also.element());

    // Their own words, without an AI, have it too; one theme is said alone.
    render(draft({ state: 'own', words: 'The rota was short.', covers: ['helping someone'] }));
    await expect
      .element(
        page.getByText('Saved to your stories. It also fits questions about helping someone.'),
      )
      .toBeVisible();

    // On the question's own theme alone, it's still kept.
    render(draft({ covers: [] }));
    await expect.element(page.getByText('Saved to your stories.', { exact: true })).toBeVisible();
  });
});

describe('“Use another story” on a question’s card', () => {
  const another = () => page.getByRole('button', { name: 'Use another story' });
  const HANDOVER = 'I ran the night handover myself, and the crossing went on time.';
  const next = (more: Partial<Draft> = {}) =>
    draft({
      from: { id: 'story-9', name: 'Ran the night handover', shelf: 'stories' },
      words: HANDOVER,
      swap: 'another',
      ...more,
    });

  it('is a link beside “Skip” only where another story fits, and swaps with the box as they left it', async () => {
    const { onSwapDraft, render } = show(draft());
    await expect.element(page.getByRole('button', { name: 'Skip' })).toBeVisible();
    await expect.element(another()).not.toBeInTheDocument();

    render(draft({ swap: 'best' }));
    await expect.element(another()).toBeVisible();
    // Beside "Skip", before it, in the card's foot.
    const skip = page.getByRole('button', { name: 'Skip' }).element();
    expect(another().element().parentElement).toBe(skip.parentElement);
    expect(another().element().nextElementSibling).toBe(skip);

    await userEvent.fill(box(), `${WRITTEN} Nobody missed a crossing.`);
    await another().click();
    expect(onSwapDraft).toHaveBeenCalledExactlyOnceWith(`${WRITTEN} Nobody missed a crossing.`);
  });

  it('says it’s writing from another story with the box empty, and waits meanwhile, keeping its focus', async () => {
    const { onSwapDraft, onWriteDraft, render } = show(draft({ swap: 'best' }));
    await expect.element(another()).toBeVisible();
    another().element().focus();
    await userEvent.keyboard('{Enter}');
    expect(onSwapDraft).toHaveBeenCalledOnce();

    render(next({ state: 'waiting', words: '' }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Writing it from another story…');
    await expect.poll(() => onWriteDraft).toHaveBeenCalledOnce();
    render(next({ state: 'writing', words: '' }));
    await expect.element(box()).toHaveValue('');
    await expect.element(another()).toHaveAttribute('data-pending');
    expect(document.activeElement).toBe(another().element());
    await userEvent.keyboard('{Enter}');
    expect(onSwapDraft).toHaveBeenCalledOnce();

    render(next());
    await expect.element(box()).toHaveValue(HANDOVER);
    await expect.element(page.getByText('From your story: Ran the night handover.')).toBeVisible();
    await expect.element(another()).not.toHaveAttribute('data-pending');
  });

  it('puts a story swapped back to in the box as they left it, and one told as it was without an AI', async () => {
    const { render } = show(next());
    render(draft({ box: `${WRITTEN} Nobody missed a crossing.`, swap: 'best' }));
    await expect.element(box()).toHaveValue(`${WRITTEN} Nobody missed a crossing.`);

    render(next({ state: 'own', words: TOLD }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your story is in the box. Change it, or fill it in as it is.');
    await expect.element(box()).toHaveValue(TOLD);
  });
});
