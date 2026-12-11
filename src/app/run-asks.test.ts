import { describe, expect, it } from 'vitest';
import { BankEntry } from '../bank/entry';
import type { Step } from '../engine/plan';
import type { Field } from '../page/snapshot/fields';
import { QueueItem } from '../queue/item';
import type { Told } from './applications/start-questions';
import { runAsks } from './run-asks';

/* What a made-up queued run stops for: what nothing asked before the start, on its page. */

const FAILED = 'Tell us about a time something you shipped failed.';
const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const DRILL = 'How do you approach a safety drill?';

const ITEM = QueueItem.parse({
  id: '1',
  createdAt: 1,
  updatedAt: 1,
  address: 'https://jobs.lever.co/northwind/4c1d9a7e-52b3-4f60-8e1a-7d3c2b1a0f9e/apply',
  title: 'Fleet Planner',
});

const field = (label: string, more: Partial<Field> = {}): Field => ({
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
  ...more,
});

/** A story with no piece for what a disagreement question asks. */
const UNTOLD = BankEntry.parse({
  id: 'story-7',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'Swapped the ferry rota',
  where: null,
  words: 'The skipper wanted the night rota kept, I wanted it swapped, and we tried mine.',
  questionKinds: ['a-time-when', 'disagreement'],
});

/** An open question of the page, left to the model by its plan. */
const open = (label: string, required = true): Step => ({
  field: field(label, { required }),
  topic: 'question',
  by: 'model',
});

/** A stop for the question an open step asks, by its field, as the field's ID is its words here. */
const stopFor = (words: string) => ({ id: words, words });

/** The stops over `told`, the step having read `read` from the job's board. */
const stops = (
  told: Told | (() => Promise<Told>) = { entries: [], notAsked: [] },
  read?: readonly Field[],
  {
    item = ITEM,
    keepCapture = () => Promise.resolve(),
  }: { item?: QueueItem; keepCapture?: () => Promise<unknown> } = {},
) =>
  runAsks({
    item,
    told: typeof told === 'function' ? told : () => Promise.resolve(told),
    profile: () => Promise.resolve(undefined),
    read: () => Promise.resolve(read),
    keepCapture,
  });

describe('what a queued run stops for', () => {
  it('stops for a required question its stories can’t answer, that nothing asked before', async () => {
    expect(await stops()([open(FAILED), open(DRILL, false)])).toEqual([stopFor(FAILED)]);
  });

  it('stops for none the step read from the board, though it’s still unanswered', async () => {
    // Skipped there, or left: it's the run's.
    expect(await stops(undefined, [field(FAILED)])([open(FAILED)])).toEqual([]);
    // Read in other marks: the same question.
    expect(await stops(undefined, [field(`${FAILED.slice(0, -1)}:`)])([open(FAILED)])).toEqual([]);
  });

  it('stops for a piece an entry lacks, as the step would have asked it', async () => {
    expect(await stops({ entries: [UNTOLD], notAsked: [] })([open(DISAGREED)])).toEqual([
      stopFor(DISAGREED),
    ]);
  });

  it('asks no capture card where the step read the application’s form: it chose one there, or none', async () => {
    // The form it read doesn't hold the page's question, which still has no card of its own.
    expect(await stops(undefined, [field(DRILL)])([open(FAILED)])).toEqual([]);
    // A piece an entry lacks still stops the run.
    expect(
      await stops({ entries: [UNTOLD], notAsked: [] }, [field(DRILL)])([open(DISAGREED)]),
    ).toEqual([stopFor(DISAGREED)]);
  });

  it('asks an application one capture card, at the stop that asks it first, and keeps that on its row', async () => {
    let kept = 0;
    const ask = stops(undefined, undefined, {
      keepCapture: () => {
        kept += 1;
        return Promise.resolve();
      },
    });

    expect(await ask([open(FAILED), open(DISAGREED)])).toEqual([stopFor(FAILED)]);
    expect(kept).toBe(1);
    // Its card answered, the next question would have been the card's: it isn't.
    expect(await ask([open(DISAGREED)])).toEqual([]);
    // Nor in a run carried on, which reads it from the row.
    const carried = QueueItem.parse({ ...ITEM, captureAsked: true });
    expect(await stops(undefined, undefined, { item: carried })([open(DISAGREED)])).toEqual([]);
    expect(
      await stops({ entries: [UNTOLD], notAsked: [] }, undefined, { item: carried })([
        open(DISAGREED),
      ]),
    ).toEqual([stopFor(DISAGREED)]);
    expect(kept).toBe(1);
    // Where the row can't keep it, the run still stops for this one.
    expect(
      await stops(undefined, undefined, {
        keepCapture: () => Promise.reject(new Error('The queue can’t be written.')),
      })([open(FAILED)]),
    ).toEqual([stopFor(FAILED)]);
  });

  it('stops for none of a kind turned off, nor where what they’ve told can’t be read', async () => {
    expect(await stops({ entries: [], notAsked: ['a-time-when'] })([open(FAILED)])).toEqual([]);
    expect(
      await stops(() => Promise.reject(new Error('The bank can’t be read.')))([open(FAILED)]),
    ).toEqual([]);
  });

  it('reads the form the step read once a run, and counts nothing read where it can’t be', async () => {
    let reads = 0;
    const ask = runAsks({
      item: ITEM,
      told: () => Promise.resolve({ entries: [], notAsked: [] }),
      profile: () => Promise.resolve(undefined),
      read: () => {
        reads += 1;
        return Promise.reject(new Error('The board didn’t answer.'));
      },
      keepCapture: () => Promise.resolve(),
    });

    expect(await ask([open(FAILED)])).toEqual([stopFor(FAILED)]);
    expect(await ask([open(DRILL, false)])).toEqual([]);
    expect(reads).toBe(1);
  });
});
