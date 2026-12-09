import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { AnswerOnce } from './AnswerOnce';

/*
 * "Answer once" as it opens: what was saved, what was left for a form and where the person can
 * work are each read on their own, and can land in any order.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** A promise that settles only when the test says so. */
function held<T>() {
  let settle: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

/** Lets what the stores just answered reach the page. */
const settle = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 50);
  });

type Props = Parameters<typeof AnswerOnce>[0];

it('lists what’s still to answer only once all it depends on is read, so it never changes under them', async () => {
  const workIn = held<null>();
  const later = held<string[]>();
  const settings = {
    get: (key: string) =>
      key === 'workIn'
        ? workIn.promise
        : key === 'answersAskLater'
          ? later.promise
          : Promise.resolve(null),
    update: () => Promise.resolve(),
  } as unknown as Props['settings'];
  const bank = {
    standingAnswers: () => Promise.resolve([]),
    saveStanding: () => Promise.resolve(),
    saveWorkRights: () => Promise.resolve(),
  } as unknown as Props['bank'];
  const profiles = { get: () => Promise.resolve(undefined) } as unknown as Props['profiles'];
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(AnswerOnce, {
        bar: null,
        bank,
        settings,
        profiles,
        onFinished: () => undefined,
        onContinue: () => undefined,
      }),
    );
  });
  const still = () => host.querySelector('[aria-label="Still to answer"]');

  // What was saved is in first; what was left and where they can work aren't yet.
  await settle();
  expect(still()).toBeNull();

  // A question left for a form, and nowhere said yet: the countries come first, that one not at all.
  later.settle(['moving']);
  workIn.settle(null);
  await settle();
  const rows = [...(still()?.querySelectorAll('li') ?? [])].map((row) => row.textContent);
  expect(rows[0]).toBe('Right to work');
  expect(rows).not.toContain('Moving for a job');
  expect(still()?.querySelector('[aria-current="step"]')?.textContent).toBe('Right to work');
});

it('marks the question the card asks as a row on the highlighter, and the rest as quiet words, not choices', async () => {
  const settings = {
    get: (key: string) =>
      key === 'workIn'
        ? Promise.resolve(['US'])
        : key === 'answersAskLater'
          ? Promise.resolve([])
          : Promise.resolve(null),
    update: () => Promise.resolve(),
  } as unknown as Props['settings'];
  const bank = {
    standingAnswers: () => Promise.resolve([]),
    saveStanding: () => Promise.resolve(),
    saveWorkRights: () => Promise.resolve(),
  } as unknown as Props['bank'];
  const profiles = { get: () => Promise.resolve(undefined) } as unknown as Props['profiles'];
  const host = document.createElement('div');
  host.style.width = '1040px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(AnswerOnce, {
        bar: null,
        bank,
        settings,
        profiles,
        onFinished: () => undefined,
        onContinue: () => undefined,
      }),
    );
  });
  await settle();
  const rows = [...host.querySelectorAll('[aria-label="Still to answer"] li')];
  const [now, next] = rows;
  if (now === undefined || next === undefined) throw new Error('No rows.');
  expect(now.getAttribute('aria-current')).toBe('step');
  // Its words on the highlighter, in a row as a saved one is.
  expect(now.querySelector('[data-size="label"]')?.textContent).toBe(now.textContent);
  const panel = document.createElement('span');
  panel.style.background = 'var(--panel)';
  document.body.append(panel);
  expect(getComputedStyle(now, '::before').backgroundColor).toBe(
    getComputedStyle(panel).backgroundColor,
  );
  // The rest: words with no box, no ring and no fill, starting where the row's do.
  expect(getComputedStyle(next).borderTopColor).toBe('rgba(0, 0, 0, 0)');
  expect(getComputedStyle(next).backgroundColor).toBe('rgba(0, 0, 0, 0)');
  expect(getComputedStyle(next, '::before').content).toBe('none');
  expect(next.children).toHaveLength(0);
  /** Where a row's words start, from its edge: their first letter, not the highlighter's box. */
  const start = (row: Element) => {
    const words = document.createTreeWalker(row, NodeFilter.SHOW_TEXT).nextNode();
    if (words === null) throw new Error('No words.');
    const range = document.createRange();
    range.selectNodeContents(words);
    return range.getBoundingClientRect().left - row.getBoundingClientRect().left;
  };
  expect(Math.abs(start(next) - start(now))).toBeLessThanOrEqual(1);
});
