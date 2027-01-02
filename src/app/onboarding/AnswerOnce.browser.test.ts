import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Standing, type StandingTopic } from '../../bank/standing';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import stamps from '../../ui/components/stamp.module.css';
import { AnswerOnce } from './AnswerOnce';
import { QUESTIONS } from './answer-once-questions';
import savedAnswers from './saved-answers.module.css';

/*
 * "Your answers" as it opens, as it's answered, and as an answer is changed. What was saved, what
 * was left for a form and where the person can work are each read on their own, and can land in any
 * order.
 */

let root: Root | undefined;

beforeEach(async () => {
  await page.viewport(1_280, 900);
});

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

interface Stores {
  saved?: readonly Standing[];
  workIn?: Promise<readonly string[] | null>;
  later?: Promise<readonly string[]>;
  /** What keeping an answer does. */
  keep?: () => Promise<void>;
  /** What keeping what’s left for a form does. */
  leave?: () => Promise<void>;
}

/** The step over stores that answer with these: nothing saved, nothing left, nowhere to work in. */
function show({
  saved = [],
  workIn = Promise.resolve([]),
  later = Promise.resolve([]),
  keep = () => Promise.resolve(),
  leave = () => Promise.resolve(),
}: Stores = {}) {
  const left: (readonly string[])[] = [];
  const settings = {
    get: (key: string) =>
      key === 'workIn' ? workIn : key === 'answersAskLater' ? later : Promise.resolve(null),
    update: async (_: string, change: (stored: readonly string[]) => readonly string[]) => {
      await leave();
      const now = change(await later);
      left.push(now);
      return now;
    },
  } as unknown as Props['settings'];
  const bank = {
    standingAnswers: () => Promise.resolve(saved),
    saveStanding: keep,
    saveWorkRights: keep,
  } as unknown as Props['bank'];
  const profiles = { get: () => Promise.resolve(undefined) } as unknown as Props['profiles'];
  const went: boolean[] = [];
  const shown = createRoot(document.body.appendChild(document.createElement('div')));
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(AnswerOnce, {
        bar: null,
        own: undefined,
        bank,
        settings,
        profiles,
        onFinished: () => undefined,
        onContinue: (all) => went.push(all),
      }),
    );
  });
  return { went, left };
}

const sheet = () => page.getByRole('region', { name: /^Saved answers/u });
const title = () => document.querySelector('h1')?.textContent;
/** Each line of the sheet, as it reads. */
const lines = () =>
  sheet()
    .getByRole('listitem')
    .elements()
    .map((line) => line.textContent.trim());
const askedLines = () =>
  sheet()
    .getByRole('listitem')
    .elements()
    .filter((line) => line.getAttribute('aria-current') === 'step')
    .map((line) => line.textContent.trim());
/** "4 of 13", without the number it's turning over from. */
const count = () =>
  [...document.querySelectorAll('#saved-answers > :last-child, #saved-answers > :last-child > *')]
    .filter((part) => part.childElementCount === 0 && part.ariaHidden !== 'true')
    .map((part) => part.textContent)
    .join();

const ONE_PRESS: Partial<Record<StandingTopic, string>> = {
  elsewhere: 'ask',
  moving: 'yes',
  start: 'now',
  salary: 'per-job',
};

/** An answer to a question: "Prefer not to say" where it can be. */
const answerTo = (topic: StandingTopic) =>
  Standing.parse({ topic, choice: ONE_PRESS[topic] ?? 'not-say' });
const topics = QUESTIONS.map(({ topic }) => topic);
const allBut = (left: StandingTopic) => topics.filter((topic) => topic !== left).map(answerTo);

describe('the sheet of saved answers', () => {
  it('comes only once all it depends on is read, so it never changes under them', async () => {
    const workIn = held<null>();
    const later = held<string[]>();
    show({ workIn: workIn.promise, later: later.promise });

    // What was saved is in first; what was left and where they can work aren't yet.
    await settle();
    await expect.element(sheet()).not.toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: 'Skip the rest' }))
      .not.toBeInTheDocument();
    expect(title()).toBe('answer once, never again.');

    // A question left for a form, and nowhere said yet: the countries come first.
    later.settle(['moving']);
    workIn.settle(null);
    await expect.element(sheet()).toBeVisible();
    expect(lines().slice(0, 4)).toEqual([
      'Right to work Not answered yet',
      'Everywhere else Not answered yet',
      'Moving for a job Ask me',
      'Start date Not answered yet',
    ]);
    expect(askedLines()).toEqual(['Right to work Not answered yet']);
    expect(count()).toBe('0 of 13');
  });

  it('says what it waits for once that’s long, and not a moment after', async () => {
    const workIn = held<null>();
    show({ workIn: workIn.promise });
    const waits = page.getByRole('status').filter({ hasText: 'Getting your answers' });
    expect(waits.elements()).toEqual([]);
    await expect.element(waits).toBeVisible();
    workIn.settle(null);
    await expect.element(sheet()).toBeVisible();
    expect(waits.elements()).toEqual([]);
  });

  it('has a line to each question from the start, each as tall as the last, and an answer lands on its own', async () => {
    show({ workIn: Promise.resolve(['SE']), saved: [answerTo('elsewhere')] });
    await expect.element(sheet()).toBeVisible();
    const heights = () =>
      sheet()
        .getByRole('listitem')
        .elements()
        .map((line) => Math.round(line.getBoundingClientRect().height));
    const before = heights();
    expect(new Set(before).size).toBe(1);
    expect(askedLines()).toEqual(['Moving for a job Not answered yet']);
    const at = sheet().getByText('Moving for a job').element().getBoundingClientRect().top;

    await userEvent.keyboard('1');
    await expect.poll(count).toBe('2 of 13');
    expect(heights()).toEqual(before);
    expect(sheet().getByText('Moving for a job').element().getBoundingClientRect().top).toBe(at);
    await expect.poll(askedLines).toEqual(['Start date Not answered yet']);
  });

  it('is white paper in dark too, and lies over their own', async () => {
    document.documentElement.dataset['theme'] = 'dark';
    try {
      show();
      await expect.element(sheet()).toBeVisible();
      expect(getComputedStyle(sheet().element()).backgroundColor).toBe('rgb(255, 255, 255)');
    } finally {
      delete document.documentElement.dataset['theme'];
    }
  });

  it('asks under it in a narrow window, flat, every line a target high', async () => {
    await page.viewport(900, 900);
    show();
    await expect.element(sheet()).toBeVisible();
    const { top, height } = sheet().element().getBoundingClientRect();
    const question = page.getByRole('heading', { level: 2 }).first().element();
    expect(question.getBoundingClientRect().bottom).toBeLessThan(top);
    expect(getComputedStyle(sheet().element()).rotate).toBe('none');
    expect(height).toBeGreaterThan(13 * 44);
  });
});

describe('with nothing left to ask', () => {
  it('says the answers are saved once the last one has landed, stamped, and goes on', async () => {
    const { went } = show({ saved: allBut('moving') });
    await expect
      .element(page.getByRole('heading', { name: 'Would you move for a job?' }))
      .toBeVisible();
    expect(title()).toBe('answer once, never again.');

    await userEvent.keyboard('1');
    await expect.poll(title, { timeout: 3_000 }).toBe('your answers are saved.');
    await expect
      .element(page.getByText(/^fillfree never guesses these\. You can change/u))
      .toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();
    expect(went).toEqual([true]);
  });

  it('goes on saying it as one is changed, and gives the keyboard back to its line', async () => {
    show({ saved: topics.map(answerTo) });
    await expect.poll(title).toBe('your answers are saved.');
    const change = page.getByRole('button', { name: 'Change Moving for a job' });
    await change.click();
    await expect
      .element(page.getByRole('heading', { name: 'Would you move for a job?' }))
      .toHaveFocus();
    await expect.element(page.getByText('You said: Open to it.')).toBeVisible();
    expect(title()).toBe('your answers are saved.');
    // The way on waits for the one being changed.
    await expect.element(page.getByRole('button', { name: 'Continue' })).not.toBeInTheDocument();

    await page.getByRole('button', { name: 'Keep my answer' }).click();
    await expect.element(change).toHaveFocus();
    await expect.element(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  });

  it('stamps the sheet as the last answer lands, and leaves the stamp still once one is changed after', async () => {
    const stamp = () =>
      sheet()
        .element()
        .querySelector<HTMLElement>(`.${stamps['stamp'] ?? ''}`);
    show({ saved: allBut('moving') });
    await expect.element(sheet()).toBeVisible();
    expect(stamp()).toBeNull();
    await userEvent.keyboard('1');
    await expect.poll(stamp, { timeout: 3_000 }).not.toBeNull();
    expect(stamp()?.dataset['still']).toBeUndefined();

    await page.getByRole('button', { name: 'Change Moving for a job' }).click();
    expect(stamp()?.dataset['still']).toBe('');
    await page.getByRole('button', { name: 'Keep my answer' }).click();
    expect(stamp()?.dataset['still']).toBe('');
  });

  it('says it’ll ask where every question was left for a form, and a line answers one all the same', async () => {
    show({ workIn: Promise.resolve(null), later: Promise.resolve(['work', ...topics]) });
    await expect.poll(title).toBe('asked when they come up.');
    expect(count()).toBe('0 of 13');
    // Nothing's saved, so nothing's stamped as done.
    expect(
      sheet()
        .element()
        .querySelector(`.${stamps['stamp'] ?? ''}`),
    ).toBeNull();
    await page.getByRole('button', { name: 'Answer Moving for a job' }).click();
    await expect
      .element(page.getByRole('heading', { name: 'Would you move for a job?' }))
      .toBeVisible();
  });
});

describe('questions left for a form', () => {
  it('leaves everywhere else with where they can work, but not where they’ve said', async () => {
    const { left } = show({ workIn: Promise.resolve(null) });
    await page.getByRole('button', { name: 'Ask me when it comes up' }).click();
    await expect.poll(() => left).toEqual([['work', 'elsewhere']]);
    root?.unmount();
    document.body.replaceChildren();

    const said = show({ workIn: Promise.resolve(null), saved: [answerTo('elsewhere')] });
    await page.getByRole('button', { name: 'Ask me when it comes up' }).click();
    await expect.poll(() => said.left).toEqual([['work']]);
  });

  it('leaves every one still open with “Skip the rest”, and goes on', async () => {
    const { left, went } = show({ workIn: Promise.resolve(null), saved: [answerTo('moving')] });
    await page.getByRole('button', { name: 'Skip the rest' }).click();
    await expect.poll(() => went).toEqual([true]);
    expect(left).toEqual([['work', ...topics.filter((topic) => topic !== 'moving')]]);
  });

  it('goes on all the same where that can’t be kept, the step not finished', async () => {
    const { went } = show({ leave: () => Promise.reject(new Error('full')) });
    await page.getByRole('button', { name: 'Skip the rest' }).click();
    await expect.poll(() => went).toEqual([false]);
  });
});

describe('an answer being saved', () => {
  it('is saved once, whatever is pressed meanwhile, then lands on its line', async () => {
    await withMotion();
    const saving = held<undefined>();
    const kept: number[] = [];
    show({
      saved: allBut('moving'),
      keep: () => {
        kept.push(1);
        return saving.promise;
      },
    });
    await expect.element(page.getByRole('button', { name: 'Open to it' })).toBeVisible();
    await userEvent.keyboard('1');
    await userEvent.keyboard('2');
    await settle();
    expect(kept).toHaveLength(1);
    expect(count()).toBe('12 of 13');

    saving.settle(undefined);
    const words = sheet()
      .getByRole('listitem')
      .filter({ hasText: 'Moving for a job' })
      .getByText('Open to it');
    await expect.element(words).toHaveClass(savedAnswers['lands'] ?? '');
  });
});

describe('an answer that isn’t saved', () => {
  it('keeps what was picked, says so under it, and is saved at the next try', async () => {
    let isFull = true;
    show({
      saved: allBut('moving'),
      keep: () => (isFull ? Promise.reject(new Error('full')) : Promise.resolve()),
    });
    await page.getByRole('button', { name: 'Open to it' }).click();
    const notSaved = page.getByText('Not saved.');
    await expect.element(notSaved).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Open to it' }))
      .toHaveAttribute('data-picked', 'true');
    expect(count()).toBe('12 of 13');

    isFull = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(count).toBe('13 of 13');
    await expect.element(notSaved).not.toBeInTheDocument();
  });
});
