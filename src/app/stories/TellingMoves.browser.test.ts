import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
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
  find = [],
  wide = 1100,
}: {
  way?: Way;
  hear?: (words: string) => Promise<readonly string[]>;
  /** The stories found in what's pasted. */
  find?: readonly string[];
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
          find: () => Promise.resolve(find),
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
const listensFor = () => page.getByRole('region', { name: 'What interviewers listen for' });
/** Each of a story's parts on the list, with its marker, and whether that came with a pop. */
const parts = () =>
  listensFor()
    .getByRole('listitem')
    .elements()
    .map((part) => {
      const marker = part.querySelector('[data-mark]');
      const pops = marker
        ?.getAnimations({ subtree: true })
        .some(({ playState }) => playState === 'running');
      return `${marker?.getAttribute('data-mark') ?? ''}${pops ? ', popping' : ''}`;
    });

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

/**
 * Presses it, with whatever that moves held where it starts, from the change that starts it: a move
 * lasts a moment, and a busy browser can be past it before it's read. Once read, it's let go.
 */
async function pressAndHold(name: string): Promise<() => void> {
  const hold = () => {
    for (const each of document.getAnimations()) each.pause();
  };
  const changes = new MutationObserver(hold);
  changes.observe(document.body, { attributes: true, childList: true, subtree: true });
  const letGo = () => {
    changes.disconnect();
    for (const each of document.getAnimations()) each.finish();
  };
  onTestFinished(() => {
    changes.disconnect();
  });
  await press(name);
  return letGo;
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

    const letGo = await pressAndHold('Next');
    expect(comingFrom(heard().element())).toMatchObject({
      transform: 'translateX(12px)',
      opacity: '0.4',
    });
    expect(comingFrom(asked(FIRST).element())).toBeUndefined();
    letGo();

    await page.getByRole('button', { name: /^Remove Two leads/u }).click();
    await page.getByRole('button', { name: /^Remove I put/u }).click();
    await pressAndHold('These are right');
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

    await pressAndHold('These are right');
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

    const letGo = await pressAndHold('Next');
    // The links are still on the page's own ground.
    expect(foot()).toBeGreaterThanOrEqual(skip.element().getBoundingClientRect().bottom);
    const held = foot();

    letGo();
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
    expect(title().top).toBeLessThan(skip.element().getBoundingClientRect().top);

    const host = document.body.firstElementChild;
    if (host instanceof HTMLElement) host.style.width = '690px';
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

describe('what interviewers listen for, beside the question', () => {
  it('ticks each part as it’s told, and moves nothing', async () => {
    await withMotion();
    show();
    expect(parts()).toEqual(['next', 'open', 'open', 'open']);
    const tall = listensFor().element().getBoundingClientRect().height;

    await userEvent.fill(box(), 'Two leads');
    expect(parts()).toEqual(['next', 'open', 'open', 'open']);
    await userEvent.fill(box(), 'Two leads wanted different dates');
    expect(parts()).toEqual(['covered, popping', 'next', 'open', 'covered, popping']);
    for (const each of document.getAnimations()) each.finish();
    await userEvent.fill(box(), LEADS);
    // Only the one just told pops.
    expect(parts()).toEqual(['covered', 'covered, popping', 'next', 'covered']);
    expect(listensFor().element().getBoundingClientRect().height).toBe(tall);
    await expect
      .element(listensFor().getByRole('listitem').nth(2))
      .toHaveTextContent('How it ended: not yetSay how it turned out.');
    await expect
      .element(listensFor().getByRole('listitem').nth(1))
      .toHaveTextContent('Your part: it has itSay what you did, with “I”.');

    // What they told is still what's listed while it's checked, and the next question begins again.
    for (const each of document.getAnimations()) each.finish();
    await press('Next');
    await expect.element(heard()).toBeVisible();
    expect(parts()).toEqual(['covered', 'covered', 'next', 'covered']);
    await press('These are right');
    await expect.element(asked(SECOND)).toBeVisible();
    expect(parts()).toEqual(['next', 'open', 'open', 'open']);
  });

  it('is there of a story that came written, with no pop', async () => {
    await withMotion();
    show({ way: { from: 'writing' }, find: [LEADS, RADAR] });
    await userEvent.fill(page.getByRole('textbox'), `${LEADS}\n\n${RADAR}`);
    await press('Find the stories');
    await expect.element(listensFor()).toBeVisible();
    expect(parts()).toEqual(['covered', 'covered', 'next', 'covered']);
  });

  it('says it once: on the list where there’s room, and in the box’s hint where not', async () => {
    const hint = /^What was going on, what you did, and how it ended\./;
    show();
    const seen = () => page.getByText(hint).element().getBoundingClientRect().height > 1;
    await expect.element(listensFor()).toBeVisible();
    expect(seen()).toBe(false);
    // Hidden from sight alone: the box is still described by it.
    await expect.element(box()).toHaveAccessibleDescription(hint);

    const host = document.body.firstElementChild;
    if (host instanceof HTMLElement) host.style.width = '690px';
    await expect.element(listensFor()).not.toBeInTheDocument();
    expect(seen()).toBe(true);
    // Nor any room kept for the list, under the links.
    const links = page.getByRole('button', { name: 'Skip this one' }).element();
    const foot = host?.getBoundingClientRect().bottom ?? 0;
    expect(foot - links.getBoundingClientRect().bottom).toBeLessThan(24);
    await expect.element(box()).toHaveAccessibleDescription(hint);
  });
});
