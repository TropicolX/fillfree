import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import type { StoryFields } from '../../bank/entry';
import { Profile } from '../../profiles/profile';
import { QueueItem } from '../../queue/item';
import type { QuestionKind } from '../../questions/kind-names';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { BeforeStart, type StartAsking } from './BeforeStart';
import type { CaptureAsked } from './start-questions';
import { fromMenu, inMenu } from '../panel/more-menu.fixture';

/*
 * The story cards asked before a made-up queue starts (DESIGN 7): the side panel's story card, inside
 * the step's card, for a question nothing they've told answers.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const FAILED = 'Tell us about a time something you shipped failed.';
const DISAGREED = 'Tell us about a time you disagreed with a teammate.';

const waiting = (id: string, title: string) =>
  QueueItem.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    address: `https://job-boards.greenhouse.io/northwind/jobs/${id}`,
    title,
  });
const QUEUE = [waiting('1', 'Fleet Planner'), waiting('2', 'Harbour Pilot')];

/** A made-up deck officer, with one job on the resume. */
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

const capture = (question: string, from: string[]): CaptureAsked => ({
  question,
  kind: 'a-time-when',
  topic: 'question',
  from,
});

/**
 * The step over the story cards given, read again after each is done with: each story kept goes
 * in `kept` as its latest keep left it, by the ID it was kept under, and each kind turned off in
 * `off`.
 */
function show(captures: readonly CaptureAsked[], { canHear = false } = {}) {
  const kept = new Map<string, StoryFields>();
  const off: QuestionKind[] = [];
  let made = 0;
  const asking: StartAsking = {
    asks: () =>
      Promise.resolve({
        cards: [],
        asked: [],
        pieces: [],
        captures: captures.filter(({ kind }) => !off.includes(kind)),
        profile: DECK_OFFICER,
        ...(canHear ? { canHear: true as const } : {}),
      }),
    save: () => Promise.resolve(),
    keep: () => Promise.resolve(),
    settle: () => Promise.resolve(),
    telling: {
      keep: (story, id) => {
        made += id === undefined ? 1 : 0;
        const at = id ?? `story-${String(made)}`;
        kept.set(at, story);
        return Promise.resolve({ id: at });
      },
      hear: () => Promise.resolve([]),
      shelve: () => Promise.resolve(),
      answerFor: () => Promise.resolve(),
      turnOff: (kind) => Promise.resolve(off.push(kind)),
    },
  };
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(BeforeStart, { waiting: QUEUE, asking }));
  });
  return { kept, off, step: page.getByRole('region', { name: /^Before fillfree starts/ }) };
}

const button = (name: string) => page.getByRole('button', { name, exact: true });

describe('the story cards asked before a queue starts', () => {
  it('asks the story card inside the step’s card, and keeps what it’s told as one story', async () => {
    const { kept, step } = show([capture(FAILED, ['1', '2'])]);

    await expect.element(step.getByRole('heading', { level: 4 })).toHaveTextContent(FAILED);
    await expect.element(step.getByText('Which comes to mind?')).toBeVisible();
    await expect.element(step.getByText('Asked by Fleet Planner and Harbour Pilot.')).toBeVisible();
    // Under the step's own heading, not the panel's card title.
    await expect.element(page.getByText('One for you')).not.toBeInTheDocument();
    await expect.element(button('Skip this step')).toBeVisible();
    await expect.element(button('Skip')).not.toBeInTheDocument();
    // Its rarer ways in the menu ending the question's line.
    expect(await inMenu()).toEqual(['Skip this question', 'Don’t ask me for stories again']);

    await button('Something you shipped that broke').click();
    await button('Harbour Ferries').click();
    await page
      .getByLabelText('Tell me what happened, like you’d tell a friend.')
      .fill(
        'The night timetable went out with the wrong tide times, and I pulled it within the hour.',
      );
    await button('Next').click();
    // Whatever's left to ask of it is skipped.
    while (step.getByRole('button', { name: 'Skip this step', exact: true }).query()) {
      await button('Skip this step').click();
    }

    await expect.element(step).not.toBeInTheDocument();
    expect([...kept.keys()]).toEqual(['story-1']);
    expect(kept.get('story-1')).toMatchObject({
      words:
        'The night timetable went out with the wrong tide times, and I pulled it within the hour.',
      where: { kind: 'job', name: 'Harbour Ferries' },
    });
  });

  it('goes on to the next with “Skip this question”, keeping what it was told so far', async () => {
    const { kept, step } = show([capture(FAILED, ['1']), capture(DISAGREED, ['2'])]);
    await button('Something you shipped that broke').click();

    await fromMenu('Skip this question');

    const next = step.getByRole('heading', { level: 4 });
    await expect.element(next).toHaveTextContent(DISAGREED);
    await expect.element(next).toHaveFocus();
    await expect.element(step.getByText('Asked by Harbour Pilot.')).toBeVisible();
    expect([...kept.values()]).toHaveLength(1);
  });

  it('asks no more story cards once they say not to ask this kind again', async () => {
    const { off, step } = show([capture(FAILED, ['1']), capture(DISAGREED, ['2'])]);

    await fromMenu('Don’t ask me for stories again');

    await expect.element(step).not.toBeInTheDocument();
    expect(off).toEqual(['a-time-when']);
  });

  it('has their AI check the story only where one is connected, as the side panel does', async () => {
    const { step } = show([capture(FAILED, ['1'])]);
    await expect.element(step.getByText('Step 1 of 4', { exact: true })).toBeVisible();
    root?.unmount();
    document.body.replaceChildren();

    const heard = show([capture(FAILED, ['1'])], { canHear: true });
    await expect.element(heard.step.getByText('Step 1 of 5', { exact: true })).toBeVisible();
  });
});
