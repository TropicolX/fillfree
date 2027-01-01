import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import type { Hook } from '../../research/hooks';
import { backOnline, goOnline } from '../../ui/components/offline.fixture';
import { TapCard, type Tapped } from './TapCard';
import { HOOKS, whyAsks, whyDraft } from './why-here';

/* A why card whose draft their AI writes, a made-up AI answering when the test says. */

let root: Root | undefined;

afterEach(() => {
  backOnline();
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const QUESTION = 'What draws you to working on the water?';
const OFFERED: readonly Hook[] = [
  {
    words: 'the four-day week',
    said: 'the four-day week',
    passage: 'Our crews work a four-day week',
    source: 'posting',
  },
];
const THEIRS = 'The four-day week stands out to me, and I grew up on the island ferries.';
/** A draft as long as their AI writes them, longer than the box's four rows hold. */
const LONG =
  'I want to work at Harbour Ferries because of the people. I grew up on the island ferries, so ' +
  'the crossings and the crews who run them have been part of my life for as long as I can ' +
  'remember. Your four-day week also stands out to me, as it leaves time to study for my next ' +
  'ticket. I would like to learn the water from people who know it this well.';

/** A request to their AI, answered or failed when the test says, with what it was asked. */
interface Asked {
  tapped: Tapped;
  line: string;
  signal: AbortSignal;
  answer: (words: string | undefined) => void;
  fail: () => void;
}

function show() {
  const asked: Asked[] = [];
  const used: { words: string; drafted: string }[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(TapCard, {
        kind: 'why',
        question: QUESTION,
        asks: whyAsks().asks,
        write: (tapped: Tapped, line: string) => whyDraft(tapped, line, OFFERED),
        writeByAi: (tapped, line, _said, signal) =>
          new Promise<string | undefined>((answer, fail) => {
            asked.push({
              tapped,
              line,
              signal,
              answer,
              fail: () => {
                fail(new Error('No answer.'));
              },
            });
          }),
        hooks: OFFERED,
        onUse: ({ words, drafted }) => used.push({ words, drafted }),
        onType: () => undefined,
      }),
    );
  });
  return { asked, used, host };
}

/** Taps what drew them and the company's hook, writes a line, and presses "Write it". */
async function writeIt() {
  await userEvent.click(page.getByRole('button', { name: 'The people' }));
  // A box is pressed by its words, as a person does: its input is hidden.
  await userEvent.click(page.getByText('the four-day week', { exact: true }));
  await userEvent.fill(
    page.getByLabelText('In your own words (optional)'),
    ' I grew up on the island ferries. ',
  );
  await userEvent.click(page.getByRole('button', { name: 'Write it' }));
}

const own = () =>
  whyDraft(
    { drew: ['The people'], [HOOKS]: ['the four-day week'] },
    'I grew up on the island ferries.',
    OFFERED,
  );

describe('a why card their AI writes', () => {
  it('says it’s writing, with the keyboard kept on the card, then that their AI wrote it', async () => {
    const { asked, used } = show();
    await writeIt();

    await expect.element(page.getByRole('status')).toHaveTextContent('Writing it');
    await expect.element(page.getByRole('heading', { name: QUESTION })).toHaveFocus();
    expect(page.getByRole('button', { name: 'Write it', exact: true }).query()).toBeNull();
    expect(page.getByRole('button', { name: 'I’ll type it myself' }).query()).toBeNull();
    expect(asked.map(({ tapped, line }) => ({ tapped, line }))).toEqual([
      {
        tapped: { drew: ['The people'], [HOOKS]: ['the four-day week'] },
        line: 'I grew up on the island ferries.',
      },
    ]);

    asked[0]?.answer(THEIRS);
    const answer = page.getByLabelText('The answer');
    await expect.element(answer).toHaveValue(THEIRS);
    await expect.element(answer).toHaveFocus();
    await expect
      .element(
        page.getByText('Your AI wrote this from your taps. Change anything before you use it.'),
      )
      .toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Use this' }));
    expect(used).toEqual([{ words: THEIRS, drafted: THEIRS }]);
  });

  it('writes its own from the taps where they’d rather not wait, and stops their AI', async () => {
    const { asked } = show();
    await writeIt();
    await userEvent.click(page.getByRole('button', { name: 'Write it without AI' }));

    const answer = page.getByLabelText('The answer');
    await expect.element(answer).toHaveValue(own());
    await expect
      .element(page.getByText('From your taps. Change anything before you use it.'))
      .toBeVisible();
    expect(asked[0]?.signal.aborted).toBe(true);

    // What their AI sends after is too late: the draft is theirs to change now.
    asked[0]?.answer(THEIRS);
    await new Promise((done) => setTimeout(done, 50));
    await expect.element(answer).toHaveValue(own());
  });

  it('writes its own where their AI gives nothing or fails, and asks it again on the next “Write it”', async () => {
    const { asked } = show();
    await writeIt();
    asked[0]?.answer(undefined);
    await expect.element(page.getByLabelText('The answer')).toHaveValue(own());
    await expect
      .element(page.getByText('From your taps. Change anything before you use it.'))
      .toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Change my taps' }));
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    expect(asked).toHaveLength(2);
    asked[1]?.fail();
    await expect.element(page.getByLabelText('The answer')).toHaveValue(own());
  });

  it('says so where their AI couldn’t write it, and asks it again while the draft is as it was', async () => {
    const { asked } = show();
    await writeIt();
    asked[0]?.fail();
    const answer = page.getByLabelText('The answer');
    await expect.element(answer).toHaveValue(own());
    await expect.element(page.getByText(/^Your AI couldn’t write this one\./u)).toBeVisible();
    await expectReportIt('E231', 'form');

    const again = page.getByRole('button', { name: 'Ask my AI again' });
    await userEvent.click(again);
    await expect.element(page.getByRole('status')).toHaveTextContent('Writing it');
    expect(answer.elements()).toEqual([]);
    expect(asked).toHaveLength(2);
    expect(asked[1]?.line).toBe('I grew up on the island ferries.');
    asked[1]?.fail();
    await expect.element(again).toBeVisible();

    // Changed, it's their own words, which asking again would take away.
    await userEvent.fill(answer, 'The people, and the water.');
    await expect.element(again).not.toBeInTheDocument();
    await userEvent.fill(answer, own());
    await userEvent.click(again);
    asked[2]?.answer(THEIRS);
    await expect.element(answer).toHaveValue(THEIRS);
    await expect.element(page.getByText(/^Your AI couldn’t/u)).not.toBeInTheDocument();
  });

  it('says their AI answers once they’re back online, over each press that asks it', async () => {
    const { asked } = show();
    await writeIt();
    asked[0]?.fail();
    goOnline(false);
    const words = 'Your AI answers once you’re back online.';
    await expect
      .element(page.getByRole('button', { name: 'Ask my AI again' }))
      .toHaveAccessibleDescription(words);
    await userEvent.click(page.getByRole('button', { name: 'Change my taps' }));
    await expect
      .element(page.getByRole('button', { name: 'Write it' }))
      .toHaveAccessibleDescription(words);
  });

  it('shows all of a long draft, and all of it again as the panel narrows', async () => {
    const { asked, host } = show();
    host.style.width = '480px';
    await writeIt();
    asked[0]?.answer(LONG);
    const answer = page.getByLabelText('The answer');
    await expect.element(answer).toHaveValue(LONG);
    const box = answer.element();
    expect(box.scrollHeight).toBeLessThanOrEqual(box.clientHeight);
    const wide = box.clientHeight;

    // Its width is watched, not the window's: the box answers as it's drawn anew.
    host.style.width = '320px';
    await expect.poll(() => box.clientHeight).toBeGreaterThan(wide);
    expect(box.scrollHeight).toBeLessThanOrEqual(box.clientHeight);

    // And no taller than it needs, as the panel widens again.
    host.style.width = '480px';
    await expect.poll(() => box.clientHeight).toBe(wide);
  });

  it('stops growing at most of the window, past which the draft scrolls', async () => {
    const { asked } = show();
    await writeIt();
    const longest = Array.from({ length: 8 }, () => LONG).join(' ');
    asked[0]?.answer(longest);
    const answer = page.getByLabelText('The answer');
    await expect.element(answer).toHaveValue(longest);
    const box = answer.element();
    expect(box.getBoundingClientRect().height).toBeLessThanOrEqual(window.innerHeight * 0.6 + 1);
    expect(box.scrollHeight).toBeGreaterThan(box.clientHeight);
  });

  it('asks their AI nothing with nothing to write from, and stops it as the card goes', async () => {
    const { asked } = show();
    await userEvent.click(page.getByRole('button', { name: 'Write it' }));
    await expect.element(page.getByRole('alert')).toHaveTextContent('Tap one, or write a line.');
    expect(asked).toEqual([]);

    await writeIt();
    expect(asked[0]?.signal.aborted).toBe(false);
    root?.unmount();
    root = undefined;
    expect(asked[0]?.signal.aborted).toBe(true);
  });
});
