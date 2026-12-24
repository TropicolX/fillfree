import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { PRACTICE_QUESTIONS } from '../../questions/practice';
import { withMotion } from '../../ui/browser-test-motion';
import { WayIn, type Way } from './WayIn';

/* A way in's presses, moved as the side panel's are, and what it makes (DESIGN 7, "A way in moves,
   and shows what it makes"). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const [FIRST = '', SECOND = '', THIRD = ''] = PRACTICE_QUESTIONS;
const LEADS = 'Two leads wanted different dates, so I put both plans side by side.';
const RADAR = 'The radar broke, so I ran the crossing by hand.';

/** What's heard in a story told: its two halves. */
const halves = (words: string) => Promise.resolve(words.replace('.', '').split(', so '));

/** A way in, in a page `wide`, over a bank that keeps what it's given at once. */
function show({
  way = { from: 'practice', questions: [FIRST, SECOND, THIRD] },
  hear = halves,
  wide = 1100,
}: {
  way?: Way;
  hear?: (words: string) => Promise<readonly string[]>;
  wide?: number;
} = {}) {
  const host = document.createElement('div');
  host.style.width = `${String(wide)}px`;
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(WayIn, {
        way,
        speech: undefined,
        stocking: {
          profile: () => Promise.resolve(undefined),
          find: () => Promise.resolve([]),
          hear,
          keep: () => Promise.resolve(),
        },
        onDone: () => undefined,
      }),
    );
  });
  // Whatever brought it in is over, so what moves is what the test presses.
  for (const each of document.getAnimations()) each.finish();
}

const asked = (question: string) => page.getByRole('heading', { name: question });
const box = () => page.getByRole('textbox', { name: 'What happened?' });
const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
/** Presses it with no wait for the page to settle. */
const pressNow = (name: string) => {
  const button = page.getByRole('button', { name, exact: true }).element();
  if (button instanceof HTMLElement) button.click();
};
const heard = () => page.getByRole('list', { name: 'What I heard' });
const kept = () => page.getByRole('region', { name: 'Kept this time' });

/** Tells the question asked `words`, and keeps what was heard. */
async function tellAndKeep(words: string) {
  await userEvent.fill(box(), words);
  await press('Next');
  await press('These are right');
}

/** The nearest part `element` is in that's on its way, and what it starts from. */
function comingFrom(element: Element): Keyframe | undefined {
  for (let part: Element | null = element; part !== null; part = part.parentElement) {
    const [move] = part.getAnimations();
    if (move !== undefined) return (move.effect as KeyframeEffect).getKeyframes()[0];
  }
  return undefined;
}

/** What the page says as `during` runs, every change of it. */
async function saidDuring(during: () => Promise<void>): Promise<string[]> {
  const said: string[] = [];
  const seen = new MutationObserver(() => said.push(document.body.textContent));
  seen.observe(document.body, { childList: true, subtree: true, characterData: true });
  await during();
  seen.disconnect();
  return said;
}

/** The filled segments of its bar, and how many it has. */
const bar = () => {
  const segments = [...document.querySelectorAll('h2 [data-state]')];
  return [
    segments.filter((each) => each.getAttribute('data-state') === 'done').length,
    segments.length,
  ];
};

describe('a way in’s presses', () => {
  it('bring what was heard in from the right under its question, which stays, and the box back from the left', async () => {
    await withMotion();
    show();
    await userEvent.fill(box(), LEADS);

    await press('Next');
    expect(comingFrom(heard().element())).toMatchObject({
      transform: 'translateX(12px)',
      opacity: '0.4',
    });
    expect(comingFrom(asked(FIRST).element())).toBeUndefined();
    for (const each of document.getAnimations()) each.finish();

    await page.getByRole('button', { name: /^Remove Two leads/u }).click();
    await page.getByRole('button', { name: /^Remove I put/u }).click();
    await press('These are right');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Nothing kept from that. Change it, or skip this one.');
    expect(comingFrom(box().element())).toMatchObject({ transform: 'translateX(-12px)' });
  });

  it('bring the next question in whole from the right, its story kept beside it', async () => {
    await withMotion();
    show();
    await userEvent.fill(box(), LEADS);
    await press('Next');
    for (const each of document.getAnimations()) each.finish();

    await press('These are right');
    await expect.element(asked(SECOND)).toHaveFocus();
    expect(comingFrom(asked(SECOND).element())).toMatchObject({ transform: 'translateX(12px)' });
    expect(comingFrom(box().element())).toMatchObject({ transform: 'translateX(12px)' });
    // The story comes up in the empty room beside it.
    expect(comingFrom(kept().element())).toMatchObject({ transform: 'translateY(4px)' });
  });

  it('keep the page’s height till the links under a card that got shorter are in place', async () => {
    await withMotion();
    show();
    const skip = page.getByRole('button', { name: 'Skip this one' });
    const foot = () => document.body.firstElementChild?.getBoundingClientRect().bottom ?? 0;
    await userEvent.fill(box(), LEADS);

    await press('Next');
    // Held where they start, the links are still on the page's own ground.
    for (const each of document.getAnimations()) {
      each.pause();
      each.currentTime = 0;
    }
    expect(foot()).toBeGreaterThanOrEqual(skip.element().getBoundingClientRect().bottom);
    const held = foot();

    for (const each of document.getAnimations()) each.finish();
    await expect.poll(foot).toBeLessThan(held);
    expect(foot()).toBeGreaterThanOrEqual(skip.element().getBoundingClientRect().bottom);
  });

  it('say a story is being read back only where that takes a while', async () => {
    const reading = 'Reading your story back…';
    show();
    await userEvent.fill(box(), LEADS);
    const said = await saidDuring(async () => {
      await press('Next');
      await expect.element(heard()).toBeVisible();
    });
    expect(said.filter((each) => each.includes(reading))).toEqual([]);

    root?.unmount();
    let answer: ((facts: readonly string[]) => void) | undefined;
    show({ hear: () => new Promise((done) => (answer = done)) });
    await userEvent.fill(box(), LEADS);
    await press('Next');
    await expect.element(page.getByText(reading)).toBeVisible();
    answer?.(['put both plans side by side']);
    await expect.element(heard()).toBeVisible();
  });

  it('leave the box where it is where nothing was heard, and once they’ve gone on, what’s heard late', async () => {
    show({ hear: () => Promise.resolve([]) });
    await userEvent.fill(box(), LEADS);
    const before = box().element();
    await press('Next');
    await expect.element(page.getByRole('alert')).toBeVisible();
    expect(box().element()).toBe(before);

    root?.unmount();
    let answer: ((facts: readonly string[]) => void) | undefined;
    show({ hear: () => new Promise((done) => (answer = done)) });
    await userEvent.fill(box(), LEADS);
    // Before the wait is said.
    pressNow('Next');
    pressNow('Skip this one');
    answer?.(['put both plans side by side']);
    await expect.element(asked(SECOND)).toHaveFocus();
    await new Promise((done) => setTimeout(done, 200));
    await expect.element(heard()).not.toBeInTheDocument();
    await expect.element(box()).toHaveValue('');
  });
});

describe('what a way in shows of itself', () => {
  it('fills a segment a question asked, told or skipped, and has none with one question', async () => {
    show();
    expect(bar()).toEqual([0, 3]);
    await tellAndKeep(LEADS);
    await expect.element(asked(SECOND)).toHaveFocus();
    expect(bar()).toEqual([1, 3]);
    await expect.element(page.getByRole('status').filter({ hasText: 'Kept.' })).toBeVisible();
    await press('Skip this one');
    await expect.element(asked(THIRD)).toHaveFocus();
    expect(bar()).toEqual([2, 3]);
    await expect.element(page.getByText('Kept.', { exact: true })).not.toBeInTheDocument();

    root?.unmount();
    show({ way: { from: 'theme', theme: 'mistake', question: SECOND } });
    expect(bar()).toEqual([0, 0]);
  });

  it('lists each story kept, the newest first, beside the card where there’s room and under it where not', async () => {
    show();
    await expect.element(kept()).not.toBeInTheDocument();
    await tellAndKeep(LEADS);
    await expect.element(asked(SECOND)).toHaveFocus();
    await tellAndKeep(RADAR);
    await expect.element(asked(THIRD)).toHaveFocus();
    const rows = kept().getByRole('listitem').elements();
    expect(rows.map((row) => row.textContent)).toEqual([
      'The radar broke2 facts',
      'Two leads wanted different dates2 facts',
    ]);
    // Words, as opening one would leave the round.
    expect(kept().getByRole('link').elements()).toEqual([]);

    const title = () => kept().getByRole('heading').element().getBoundingClientRect();
    const question = asked(THIRD).element().getBoundingClientRect();
    const skip = page.getByRole('button', { name: 'Skip this one' });
    expect(title().left).toBeGreaterThan(question.right);
    expect(title().top).toBeLessThan(question.bottom);

    const host = document.body.firstElementChild;
    if (host instanceof HTMLElement) host.style.width = '700px';
    await expect.poll(() => title().top > skip.element().getBoundingClientRect().bottom).toBe(true);
  });

  it('keeps the card where it is as “Kept.” comes and goes, in a narrow window', async () => {
    show({ wide: 428 });
    const top = () => asked(SECOND).element().getBoundingClientRect().top;
    await tellAndKeep(LEADS);
    await expect.element(page.getByText('Kept.', { exact: true })).toBeVisible();
    const said = top();
    await press('Next');
    await expect.element(page.getByText('Kept.', { exact: true })).not.toBeInTheDocument();
    expect(top()).toBe(said);
  });
});
