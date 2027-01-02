import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import type { Topic } from '../../engine/classify';
import { Profile } from '../../profiles/profile';
import type { Hook } from '../../research/hooks';
import { QueueItem } from '../../queue/item';
import type { QuestionKind } from '../../questions/kind-names';
import type { Why } from '../../tracker/record';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { KeptTapKind } from '../panel/seen';
import { tapFacts } from '../panel/tap-facts';
import { BeforeStart, type StartAsking } from './BeforeStart';
import type { CaptureAsked } from './start-questions';
import { fromMenu } from '../panel/more-menu.fixture';

/*
 * The tap cards asked before a made-up queue starts (DESIGN 7): the side panel's tap card, inside
 * the step's card, for how they work, about them, an opinion or a skill check that nothing
 * they've told answers.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DRILL = 'How do you approach a safety drill?';
const WHY = 'Why do you want to work here?';
const WINTER = 'What do you think about night crossings in winter?';

const waiting = (id: string, title: string) =>
  QueueItem.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    address: `https://job-boards.greenhouse.io/northwind/jobs/${id}`,
    title,
  });
const QUEUE = [waiting('1', 'Fleet Planner'), waiting('2', 'Harbour Pilot')];

/** A made-up deck officer, with one job on the resume and no tools named. */
const DECK_OFFICER = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Deck officer',
  contact: { fullName: 'Ola Brennan', email: 'ola.b@example.com' },
  experience: [
    {
      id: 'j1',
      company: 'Harbour Ferries',
      title: 'Deck officer',
      start: '2019-09',
      current: true,
    },
  ],
});

/**
 * A tap card's capture, with its questions as the step's read gives them, and what drew them to
 * its job where they said as they saved it.
 */
const capture = (
  question: string,
  kind: 'how-you-work' | 'opinion' | 'why',
  from: string[],
  why?: Why,
): CaptureAsked => ({
  question,
  kind,
  topic: 'question',
  tap: tapFacts(question, kind, { profile: DECK_OFFICER, entries: [], today: new Date(), why }),
  from,
});

/** A made-up ferry company's hook, from its posting. */
const FOUR_DAYS: Hook = {
  words: 'the four-day week',
  said: 'the four-day week',
  passage: 'Our crews work a four-day week',
  source: 'posting',
};

interface Shelved {
  kind: KeptTapKind;
  words: string;
  taps: readonly string[];
  profileId: string | null;
}

/**
 * The step over the tap cards given, read again after each is done with: each answer kept under
 * its question's words goes in `kept`, each put on a shelf in `shelved`, and each kind turned off
 * in `off`. A capture whose question has a kept answer isn't asked again, as a run then fills it.
 * `held` and `failing` hold or fail a why's keep as they do any other's; `blind` fails reading
 * its posting's hooks.
 */
function show(
  captures: readonly CaptureAsked[],
  {
    held = false,
    failing = 0,
    companies = new Map<string, string>(),
    blind = false,
  }: {
    held?: boolean;
    failing?: number;
    companies?: ReadonlyMap<string, string>;
    blind?: boolean;
  } = {},
) {
  // The first `failing` keeps fail, as a store that can't be written to would.
  let fails = failing;
  const kept: { question: string; topic: Topic; words: string }[] = [];
  // Where `held`, each keep waits for `release` before it's kept.
  const waiting: (() => void)[] = [];
  const release = () => {
    for (const keep of waiting.splice(0)) keep();
  };
  const keepBy = (push: () => number) =>
    fails-- > 0
      ? Promise.reject(new Error('The answer couldn’t be kept.'))
      : held
        ? new Promise((done) => {
            waiting.push(() => {
              done(push());
            });
          })
        : Promise.resolve(push());
  const shelved: Shelved[] = [];
  const off: QuestionKind[] = [];
  // A why kept for one application, by its ID; and the postings whose hooks were read.
  const answered: { id: string; question: string; words: string }[] = [];
  const postings: string[] = [];
  const asking: StartAsking = {
    asks: () =>
      Promise.resolve({
        cards: [],
        asked: [],
        pieces: [],
        captures: captures.filter(
          ({ kind, question, from }) =>
            !off.includes(kind) &&
            !kept.some((answer) => answer.question === question) &&
            !answered.some(({ id }) => from.includes(id)),
        ),
        profile: DECK_OFFICER,
      }),
    save: () => Promise.resolve(),
    keep: (answer) => keepBy(() => kept.push(answer)),
    settle: () => Promise.resolve(),
    telling: {
      keep: () => Promise.resolve({ id: 'story-1' }),
      shelve: (given) => Promise.resolve(shelved.push(given)),
      turnOff: (kind) => Promise.resolve(off.push(kind)),
      answerFor: (id, answer) => keepBy(() => answered.push({ id, ...answer })),
      hooksAt: (address) => {
        postings.push(address);
        return blind
          ? Promise.reject(new Error('The posting couldn’t be read.'))
          : Promise.resolve([FOUR_DAYS]);
      },
    },
  };
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(BeforeStart, { waiting: QUEUE, companies, asking }));
  });
  return {
    kept,
    shelved,
    off,
    answered,
    postings,
    release,
    step: page.getByRole('region', { name: /^Before fillfree starts/ }),
  };
}

const button = (name: string) => page.getByRole('button', { name, exact: true });

it('has its choices quiet on the step’s card, as they are in the panel', async () => {
  show([capture(WHY, 'why', ['1'])]);
  const choice = button('The mission');
  await expect.element(choice).toBeVisible();
  expect(getComputedStyle(choice.element()).backgroundColor).toBe('rgb(241, 243, 251)');
});

describe('the tap cards asked before a queue starts', () => {
  it('asks a tap card inside the step’s card, and keeps its answer for the runs and on its shelf', async () => {
    const { kept, shelved, step } = show([capture(DRILL, 'how-you-work', ['1', '2'])]);

    await expect.element(step.getByRole('heading', { level: 4 })).toHaveTextContent(DRILL);
    await expect.element(step.getByText('How do you treat it?')).toBeVisible();
    await expect.element(step.getByText('Asked by Fleet Planner and Harbour Pilot.')).toBeVisible();
    // Under the step's own heading, not the panel's card title.
    await expect.element(page.getByText('One for you')).not.toBeInTheDocument();
    await expect.element(button('Skip this question')).toBeVisible();
    await expect.element(button('I’ll type it myself')).not.toBeInTheDocument();

    await page.getByRole('radio', { name: 'A habit' }).click();
    await page
      .getByLabelText('In a line, how you do it')
      .fill('I walk the muster list the night before.');
    await button('Write it').click();
    const draft = page.getByLabelText('The answer');
    await expect.element(draft).toBeVisible();
    const words = (draft.element() as HTMLTextAreaElement).value;
    expect(words).toContain('It’s a habit for me.');
    expect(words).toContain('I walk the muster list the night before.');
    await button('Use this').click();

    await expect.element(step).not.toBeInTheDocument();
    expect(kept).toEqual([{ question: DRILL, topic: 'question', words }]);
    expect(shelved).toEqual([{ kind: 'how-you-work', words, taps: ['A habit'], profileId: 'p1' }]);
  });

  it('keeps an answer once, however many times “Use this” is pressed while it’s kept', async () => {
    const { kept, shelved, step, release } = show([capture(DRILL, 'how-you-work', ['1'])], {
      held: true,
    });
    await page.getByRole('radio', { name: 'A habit' }).click();
    await button('Write it').click();

    await button('Use this').click();
    await button('Use this').click();
    release();

    await expect.element(step).not.toBeInTheDocument();
    expect(kept).toHaveLength(1);
    expect(shelved).toHaveLength(1);
  });

  it('can be used again where keeping it failed', async () => {
    const { kept, step } = show([capture(WINTER, 'opinion', ['2'])], { failing: 1 });
    await page.getByLabelText('Your view, in a line').fill('Slower, with a second lookout on.');
    await button('Write it').click();

    await button('Use this').click();
    await expect.element(page.getByLabelText('The answer')).toBeVisible();
    expect(kept).toEqual([]);
    await button('Use this').click();

    await expect.element(step).not.toBeInTheDocument();
    expect(kept).toHaveLength(1);
  });

  it('keeps an opinion for the runs alone, as it has no shelf', async () => {
    const { kept, shelved, step } = show([capture(WINTER, 'opinion', ['2'])]);

    await page.getByLabelText('Your view, in a line').fill('Slower, with a second lookout on.');
    await button('Write it').click();
    await button('Use this').click();

    await expect.element(step).not.toBeInTheDocument();
    expect(kept).toEqual([
      { question: WINTER, topic: 'question', words: 'Slower, with a second lookout on.' },
    ]);
    expect(shelved).toEqual([]);
  });

  it('asks a why card with its posting’s hooks, and keeps the answer for its application alone', async () => {
    const { kept, shelved, answered, postings, step } = show(
      [capture(WHY, 'why', ['2']), capture(WHY, 'why', ['1'])],
      { companies: new Map([['2', 'Northwind Ferries']]) },
    );

    await expect.element(step.getByRole('heading', { level: 4 })).toHaveTextContent(WHY);
    // "Here" is the company, where it's known.
    await expect
      .element(step.getByText('Asked by Harbour Pilot at Northwind Ferries.'))
      .toBeVisible();
    const hook = page.getByRole('checkbox', { name: 'the four-day week', exact: true });
    await expect.element(hook).toBeVisible();
    expect(postings).toEqual(['https://job-boards.greenhouse.io/northwind/jobs/2']);
    await page.getByRole('button', { name: 'The people' }).click();
    await page.getByText('the four-day week', { exact: true }).click();
    await button('Write it').click();
    const words = (page.getByLabelText('The answer').element() as HTMLTextAreaElement).value;
    expect(words).toContain('the four-day week');
    await button('Use this').click();

    // The next application's why is its own card, with its own posting's hooks.
    await expect.element(step.getByText('Asked by Fleet Planner.')).toBeVisible();
    expect(answered).toEqual([{ id: '2', question: WHY, words }]);
    expect(kept).toEqual([]);
    expect(shelved).toEqual([]);
    expect(postings).toEqual([
      'https://job-boards.greenhouse.io/northwind/jobs/2',
      'https://job-boards.greenhouse.io/northwind/jobs/1',
    ]);
  });

  it('keeps a why once, however many times “Use this” is pressed while it’s kept', async () => {
    const { answered, step, release } = show([capture(WHY, 'why', ['2'])], { held: true });
    await page.getByRole('button', { name: 'The people' }).click();
    await button('Write it').click();

    await button('Use this').click();
    await button('Use this').click();
    release();

    await expect.element(step).not.toBeInTheDocument();
    expect(answered).toHaveLength(1);
  });

  it('asks a why card with no hooks where its posting can’t be read', async () => {
    const { answered, postings, step } = show([capture(WHY, 'why', ['2'])], { blind: true });
    await expect.element(step.getByRole('heading', { level: 4 })).toHaveTextContent(WHY);
    await expect
      .poll(() => postings)
      .toEqual(['https://job-boards.greenhouse.io/northwind/jobs/2']);
    await expect.element(page.getByText('Reading their job posting')).not.toBeInTheDocument();
    expect(page.getByRole('checkbox').elements()).toEqual([]);

    await page.getByRole('button', { name: 'The people' }).click();
    await button('Write it').click();
    await button('Use this').click();

    await expect.element(step).not.toBeInTheDocument();
    expect(answered).toHaveLength(1);
  });

  it('opens a why card with what drew them as they saved its job', async () => {
    const saved = { drew: ['The people', 'The pay'], line: 'A friend crews on the night boat.' };
    const { answered, step } = show([capture(WHY, 'why', ['2'], saved)], { blind: true });

    await expect.element(step.getByRole('heading', { level: 4 })).toHaveTextContent(WHY);
    const chip = (name: string) => page.getByRole('button', { name, exact: true });
    await expect.element(chip('The people')).toHaveAttribute('aria-pressed', 'true');
    await expect.element(chip('The pay')).toHaveAttribute('aria-pressed', 'true');
    await expect.element(chip('Remote')).toHaveAttribute('aria-pressed', 'false');
    await expect
      .element(page.getByRole('toolbar', { name: WHY }))
      .toHaveAccessibleDescription(
        'Tapped as you saved the job. The pay stays out of your answer.',
      );
    expect(step.element().textContent).not.toContain('What drew you to it?');
    await expect
      .element(page.getByLabelText('In your own words (optional)'))
      .toHaveValue('A friend crews on the night boat.');
    await button('Write it').click();
    const words = 'What draws me here is the people. A friend crews on the night boat.';
    await expect.element(page.getByLabelText('The answer')).toHaveValue(words);
    await button('Use this').click();

    await expect.element(step).not.toBeInTheDocument();
    expect(answered).toEqual([{ id: '2', question: WHY, words }]);
  });

  it('goes on to the next with “Skip this question”, keeping nothing', async () => {
    const { kept, step } = show([
      capture(DRILL, 'how-you-work', ['1']),
      capture(WINTER, 'opinion', ['2']),
    ]);

    await button('Skip this question').click();

    const next = step.getByRole('heading', { level: 4 });
    await expect.element(next).toHaveTextContent(WINTER);
    await expect.element(next).toHaveFocus();
    expect(kept).toEqual([]);
  });

  it('asks no more cards of a kind once they say not to ask it again', async () => {
    const { off, step } = show([
      capture(DRILL, 'how-you-work', ['1']),
      capture(WINTER, 'opinion', ['2']),
    ]);

    await fromMenu('Don’t ask me how I work again');

    await expect.element(step.getByRole('heading', { level: 4 })).toHaveTextContent(WINTER);
    expect(off).toEqual(['how-you-work']);
  });
});
