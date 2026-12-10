import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { BankEntry } from '../../bank/entry';
import type { Step } from '../../engine/plan';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { QueueItem } from '../../queue/item';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import type { OneTapAnswer } from '../panel/seen';
import { BeforeStart, type StartAsking } from './BeforeStart';
import { toldAsksOf, type PieceAsked } from './start-questions';

/*
 * The pieces their entries lack, asked before a made-up queue starts (DESIGN 7): each open question
 * a story of theirs would answer but for one piece asks it on the step, a tap each.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const PROUD = 'Tell us about a time you were proud of your work.';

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

const field = (label: string): Field => ({
  id: label,
  kind: 'longText',
  label,
  group: '',
  hint: '',
  value: '',
  options: [],
  required: true,
  locked: false,
  limits: {},
});
const open = (label: string): Step => ({ field: field(label), topic: 'question', by: 'model' });

/** Their story of a disagreement, kept without where it happened. */
const ROTA = BankEntry.parse({
  id: 'story-7',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'Swapped the ferry rota',
  words: 'The skipper wanted the night rota kept, I wanted it swapped, and we tried mine.',
  questionKinds: ['a-time-when', 'disagreement'],
});

/** Their story of a refit, with a figure they never confirmed. */
const REFIT = BankEntry.parse({
  id: 'story-8',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'The winter refit',
  where: { kind: 'job', name: 'Harbour Ferries' },
  words: 'I ran the winter refit with 40 people and we finished a week early.',
  facts: [{ id: 'f1', text: 'led 40 people', confirmed: false }],
  questionKinds: ['a-time-when', 'proud'],
});

/** The pieces both applications' open questions ask of the stories, as the step reads them. */
const piecesOf = (entries: readonly BankEntry[]): PieceAsked[] =>
  toldAsksOf(
    [
      { id: '1', steps: [open(DISAGREED), open(PROUD)] },
      { id: '2', steps: [open(DISAGREED)] },
    ],
    QUEUE,
    { entries, notAsked: [] },
    DECK_OFFICER,
  ).pieces;

/**
 * The step over the pieces given, each gone once settled; a settle fails where `failing` says, and
 * what's settled is kept in `settled`.
 */
function show(pieces: readonly PieceAsked[], failing: () => boolean = () => false) {
  const settled: [string, OneTapAnswer][] = [];
  const done = new Set<string>();
  const asking: StartAsking = {
    asks: () =>
      Promise.resolve({
        cards: [],
        asked: [],
        pieces: pieces.filter(({ oneTap }) => !done.has(oneTap.id)),
        captures: [],
      }),
    save: () => Promise.resolve(),
    keep: () => Promise.resolve(),
    settle: ({ oneTap }, answer) => {
      if (failing()) return Promise.reject(new Error('The bank could not be written.'));
      settled.push([oneTap.from.id, answer]);
      done.add(oneTap.id);
      return Promise.resolve();
    },
  };
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    // On the Applications page, as the dashboard gives it (`SHOWN_ON`).
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(BeforeStart, { waiting: QUEUE, asking }),
      ),
    );
  });
  return { settled, step: page.getByRole('region', { name: /^Before fillfree starts/ }) };
}

const button = (name: string) => page.getByRole('button', { name, exact: true });

describe('the pieces asked before a queue starts', () => {
  it('asks the piece a story lacks once for both applications, and keeps a tap on the story', async () => {
    const { settled, step } = show(piecesOf([ROTA]));

    await expect.element(step.getByRole('heading', { level: 4 })).toHaveTextContent(DISAGREED);
    await expect
      .element(step.getByText('I can write this from your story “Swapped the ferry rota”.'))
      .toBeVisible();
    await expect.element(step.getByText('Where was it?', { exact: true })).toBeVisible();
    await expect.element(step.getByText('Asked by Fleet Planner and Harbour Pilot.')).toBeVisible();
    await expect.element(step.getByText('Press 1 to 5')).toBeVisible();

    await button('Harbour Ferries').click();

    await expect.element(step).not.toBeInTheDocument();
    expect(settled).toEqual([['story-7', { piece: 'where', choice: 'job:Harbour Ferries' }]]);
  });

  it('asks a fact to confirm in its words, and says so where a tap couldn’t be kept', async () => {
    let fails = true;
    const { settled, step } = show(piecesOf([REFIT]), () => fails);

    await expect.element(step.getByText('Is this right: led 40 people?')).toBeVisible();
    await expect.element(step.getByText('Asked by Fleet Planner.')).toBeVisible();
    await button('Yes').click();

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t keep your answer. Try again.');
    await expectReportIt('E120', 'applications');
    expect(settled).toEqual([]);

    fails = false;
    await button('Yes').click();

    await expect.element(step).not.toBeInTheDocument();
    expect(settled).toEqual([['story-8', { piece: 'fact', right: true }]]);
  });

  it('goes on to the next with “Skip this question”, which keeps nothing', async () => {
    const { settled, step } = show(piecesOf([ROTA, REFIT]));
    await expect.element(step.getByRole('heading', { level: 4 })).toHaveTextContent(DISAGREED);

    await button('Skip this question').click();

    const next = step.getByRole('heading', { level: 4 });
    await expect.element(next).toHaveTextContent(PROUD);
    await expect.element(next).toHaveFocus();
    expect(settled).toEqual([]);
  });
});
