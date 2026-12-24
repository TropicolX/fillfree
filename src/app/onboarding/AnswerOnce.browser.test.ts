import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Standing, type StandingTopic } from '../../bank/standing';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { AnswerOnce } from './AnswerOnce';
import { QUESTIONS } from './answer-once-questions';
import styles from './answer-once.module.css';

/*
 * "Answer once" as it opens: what was saved, what was left for a form and where the person can
 * work are each read on their own, and can land in any order.
 */

let root: Root | undefined;

afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  await page.viewport(414, 896);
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

it('keeps the column on the left as the card’s answers are read, so it doesn’t move when the card comes in', async () => {
  const workIn = held<null>();
  const settings = {
    get: (key: string) =>
      key === 'workIn'
        ? workIn.promise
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
  const columns = host.querySelector(`.${styles['columns'] ?? ''}`);
  const column = host.querySelector(`.${styles['saved'] ?? ''}`);
  if (columns === null || column === null) throw new Error('No column.');
  const left = () => column.getBoundingClientRect().left - columns.getBoundingClientRect().left;
  const theCard = () => host.querySelector('[aria-labelledby="the-question"]');

  // On its own: no card yet, and the column at the left, not across at the right.
  await settle();
  expect(theCard()).toBeNull();
  expect(left()).toBe(0);

  // The card comes in on its right, and the column is where it was.
  workIn.settle(null);
  await settle();
  const card = theCard();
  if (card === null) throw new Error('No card.');
  expect(left()).toBe(0);
  expect(card.getBoundingClientRect().left).toBeGreaterThan(column.getBoundingClientRect().right);
});

it('lists the questions as rows of one card, the one the card asks on the highlighter, the rest quiet words, not choices', async () => {
  // A window as wide as the step it draws: the title's size follows the window (DESIGN 5), and in
  // the test's 414px one its fractional size set the rows a hundred-thousandth apart in Firefox.
  await page.viewport(1280, 900);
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
  // Its words on the highlighter.
  expect(now.querySelector('[data-size="label"]')?.textContent).toBe(now.textContent);
  // One card holds the rows: the list is the panel, ringed, and the rows have no box of their own,
  // each a target high, one under the other with a hairline rule between and no gap.
  const swatch = document.createElement('span');
  swatch.style.background = 'var(--panel)';
  swatch.style.color = 'var(--control-border)';
  swatch.style.minHeight = 'var(--target)';
  document.body.append(swatch);
  const list = now.parentElement;
  if (list === null) throw new Error('No list.');
  expect(getComputedStyle(list).backgroundColor).toBe(getComputedStyle(swatch).backgroundColor);
  expect(getComputedStyle(list).borderTopColor).toBe(getComputedStyle(swatch).color);
  for (const row of rows) {
    expect(getComputedStyle(row).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(row, '::before').content).toBe('none');
    expect(row.getBoundingClientRect().height).toBe(
      Number.parseFloat(getComputedStyle(swatch).minHeight),
    );
  }
  expect(getComputedStyle(now).borderTopWidth).toBe('0px');
  expect(getComputedStyle(next).borderTopWidth).toBe('1px');
  expect(getComputedStyle(next).borderTopColor).toBe(getComputedStyle(swatch).color);
  expect(next.getBoundingClientRect().top).toBe(now.getBoundingClientRect().bottom);
  // The rest: quiet words after a dot, no box of theirs to tap, starting where the row's do.
  expect(next.children).toHaveLength(1);
  expect(next.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  expect(next.firstElementChild?.querySelector('circle')).not.toBeNull();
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

it('holds each tick’s place with a dot, so an answer’s tick lands on its question’s', async () => {
  await page.viewport(1280, 900);
  await opened([answerTo('elsewhere')], []);
  const middle = (element: Element | null | undefined) => {
    if (element === null || element === undefined) throw new Error('No mark.');
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const row = element.closest('li')?.getBoundingClientRect();
    return { x: (left + right) / 2 - (row?.left ?? 0), y: (top + bottom) / 2 - (row?.top ?? 0) };
  };
  const tick = middle(document.querySelector('[aria-labelledby="saved-answers"] li svg'));
  const dots = [...document.querySelectorAll('[aria-label="Still to answer"] li svg')];
  expect(dots.length).toBeGreaterThan(1);
  for (const dot of dots) {
    expect(Math.abs(middle(dot).x - tick.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(middle(dot).y - tick.y)).toBeLessThanOrEqual(1);
  }
});

/** The step with these answers saved and these questions left, where they can work already said. */
async function opened(saved: readonly Standing[], later: readonly string[]) {
  const settings = {
    get: (key: string) =>
      Promise.resolve(key === 'workIn' ? [] : key === 'answersAskLater' ? later : null),
    update: () => Promise.resolve(later),
  } as unknown as Props['settings'];
  const bank = {
    standingAnswers: () => Promise.resolve(saved),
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
  await settle();
  return { title: () => host.querySelector('h1')?.textContent };
}

const ONE_PRESS: Partial<Record<StandingTopic, string>> = {
  elsewhere: 'ask',
  moving: 'yes',
  start: 'now',
  salary: 'per-job',
};

/** An answer to a question: "Prefer not to say" where it can be. */
const answerTo = (topic: StandingTopic) =>
  Standing.parse({
    topic,
    choice: ONE_PRESS[topic] ?? 'not-say',
  });
const topics = QUESTIONS.map(({ topic }) => topic);

it('says the answers are saved once nothing is left to ask, and goes on saying it as one is changed', async () => {
  const { title } = await opened(topics.filter((topic) => topic !== 'moving').map(answerTo), []);
  await expect
    .element(page.getByRole('heading', { name: 'Would you move for a job?' }))
    .toBeVisible();
  expect(title()).toBe('answer once, never again.');

  // The last one answered: the title turns once its answer has landed in the list.
  await userEvent.keyboard('1');
  await expect.poll(title, { timeout: 3_000 }).toBe('your answers are saved.');
  await expect
    .element(page.getByText(/^fillfree never guesses these\. You can change/u))
    .toBeVisible();

  await userEvent.click(page.getByRole('button', { name: /^Change /u }).first());
  await expect.element(page.getByRole('button', { name: 'Keep my answer' })).toBeVisible();
  expect(title()).toBe('your answers are saved.');
});

it('doesn’t say answers are saved where every question was left for a form', async () => {
  const { title } = await opened([], topics);
  await expect.element(page.getByRole('heading', { name: 'That’s all of them.' })).toBeVisible();
  expect(title()).toBe('answer once, never again.');
});
