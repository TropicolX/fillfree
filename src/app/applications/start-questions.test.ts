import { describe, expect, it } from 'vitest';
import type { Answers } from '../../engine/plan';
import type { Field } from '../../page/snapshot/fields';
import { QueueItem } from '../../queue/item';
import type { Asked } from '../../queue/questions';
import { heardOn, type Heard } from '../../questions/heard';
import { asksOf, startQuestions } from './start-questions';

/* What a made-up queue asks before it starts: on "answer once" cards, or in a form's own words. */

const waiting = (id: string) =>
  QueueItem.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    address: `https://job-boards.greenhouse.io/northwind/jobs/${id}`,
    title: `Fleet Planner ${id}`,
  });

const field = (label: string, more: Partial<Field> = {}): Field => ({
  id: label,
  kind: 'text',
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

const asked = (
  label: string,
  topic: Asked['topic'],
  from: string[],
  why: Asked['why'] = 'never-guessed',
): Asked => ({
  field: field(label),
  topic,
  why,
  required: true,
  from,
  // Kept under its words, as a field its form asks in words of its own is.
  keptAs: label,
});

const NOTHING_SAID: Answers = { profile: undefined, saved: [], workIn: null };

describe('what a queue asks before it starts', () => {
  it('puts each "answer once" question on its card once, with every application asking it in any words', () => {
    const queue = ['1', '2', '3'].map(waiting);

    const asks = asksOf(
      [
        asked('Salary expectations', 'salary', ['3']),
        asked('When could you start?', 'start-date', ['2']),
        asked('Expected compensation', 'salary', ['1', '3']),
        asked('Have you ever been convicted of a criminal offence?', 'criminal-record', ['1']),
        // An answer saved, that won't fit this form's choices: the form's own to ask.
        asked('Are you willing to relocate?', 'relocation', ['2'], 'no-fit'),
      ],
      queue,
      [],
    );

    // In "answer once"'s order, each with the applications in the queue's.
    expect(asks.cards).toEqual([
      { topic: 'start', from: ['2'] },
      { topic: 'salary', from: ['1', '3'] },
    ]);
    expect(asks.asked.map(({ field: { label } }) => label)).toEqual([
      'Have you ever been convicted of a criminal offence?',
      'Are you willing to relocate?',
    ]);
  });

  it('asks on a card only where nothing is saved for it, and leaves a past job’s question to come up as it runs', () => {
    const queue = ['1', '2'].map(waiting);
    const starting = {
      ...asked('Starting Salary', 'salary', ['1']),
      field: field('Starting Salary', { group: 'Work experience 1' }),
    };

    const asks = asksOf(
      [
        // Saved already, as a range that this form's choices don't hold: the form's own to ask.
        asked('Desired salary band', 'salary', ['2']),
        // A past job's pay: nothing saved can fill it, so it waits for its run.
        starting,
        asked('When could you start?', 'start-date', ['1']),
      ],
      queue,
      ['salary'],
    );

    expect(asks.cards).toEqual([{ topic: 'start', from: ['1'] }]);
    expect(asks.asked.map(({ field: { label } }) => label)).toEqual(['Desired salary band']);
  });

  it('asks in a form’s words only what a kept answer can fill, from its choices or as words', () => {
    const yesNo = [
      { label: 'Yes', value: 'yes', chosen: false },
      { label: 'No', value: 'no', chosen: false },
    ];
    const record = {
      ...asked('Have you ever been convicted of a criminal offence?', 'criminal-record', ['1']),
      field: field('Have you ever been convicted of a criminal offence?', {
        kind: 'select',
        options: yesNo,
      }),
    };
    const consent = {
      ...asked('I agree to a background check', 'background-check', ['1']),
      field: field('I agree to a background check', { kind: 'checkbox' }),
    };
    const alike = { ...asked('Pronouns', 'pronouns', ['1']), keptAs: undefined };

    const asks = asksOf(
      [record, asked('Mobile number', 'phone', ['1'], 'missing'), consent, alike],
      [waiting('1')],
      [],
    );

    expect(asks.asked.map(({ field: { label }, ask }) => [label, ask.with])).toEqual([
      ['Have you ever been convicted of a criminal offence?', 'buttons'],
      ['Mobile number', 'words'],
    ]);
  });

  it('reads each job’s form once while the page is open, and again one that couldn’t be read', async () => {
    const reads: string[] = [];
    let boardDown = true;
    const read = startQuestions({
      formOf: (address) => {
        reads.push(address.slice(-1));
        if (address.endsWith('2') && boardDown) return Promise.resolve(undefined);
        return Promise.resolve([field('When could you start?')]);
      },
      answers: () => Promise.resolve(NOTHING_SAID),
      whereIs: () => Promise.resolve(undefined),
      saved: () => Promise.resolve([]),
    });
    const queue = ['1', '2'].map(waiting);

    expect((await read(queue)).cards).toEqual([{ topic: 'start', from: ['1'] }]);
    boardDown = false;
    expect((await read(queue)).cards).toEqual([{ topic: 'start', from: ['1', '2'] }]);

    expect(reads).toEqual(['1', '2', '2']);
  });

  it('reads what the person has said once a read, and asks each board where its job is once a page', async () => {
    const asked: string[] = [];
    const read = startQuestions({
      formOf: () => Promise.resolve([field('When could you start?')]),
      answers: () => Promise.resolve(asked.push('answers')).then(() => NOTHING_SAID),
      whereIs: (address) => {
        asked.push(`where is ${address.slice(-1)}`);
        return Promise.resolve(address.endsWith('1') ? ['NO'] : undefined);
      },
      saved: () => Promise.resolve([]),
    });
    const queue = ['1', '2'].map(waiting);

    await read(queue);
    await read(queue);

    // Two reads, as after an answer: each board asked once, a "don't know" kept as well.
    expect(asked).toEqual(['answers', 'where is 1', 'where is 2', 'answers']);
  });

  it('asks nothing once the answer is saved, as the forms are planned again with it', async () => {
    let said = NOTHING_SAID;
    const read = startQuestions({
      formOf: () => Promise.resolve([field('When could you start?')]),
      answers: () => Promise.resolve(said),
      whereIs: () => Promise.resolve(undefined),
      saved: () => Promise.resolve(said.saved),
    });

    expect((await read([waiting('1')])).cards).toHaveLength(1);
    said = { ...NOTHING_SAID, saved: [{ topic: 'start', choice: 'now', date: null }] };

    expect(await read([waiting('1')])).toEqual({ cards: [], asked: [] });
  });
  it('asks no one how they heard of a job fillfree found, as its run says so itself', async () => {
    const heard = heardOn('greenhouse');
    const read = (heardOf?: (item: QueueItem) => Promise<Heard | undefined>) =>
      startQuestions({
        formOf: () => Promise.resolve([field('How did you hear about this job?')]),
        answers: () => Promise.resolve(NOTHING_SAID),
        whereIs: () => Promise.resolve(undefined),
        saved: () => Promise.resolve([]),
        ...(heardOf === undefined ? {} : { heardOf }),
      });
    const found = QueueItem.parse({ ...waiting('1'), jobId: 'job-1' });

    // A job fillfree found: nothing to ask.
    expect(
      (await read(({ jobId }) => Promise.resolve(jobId === undefined ? undefined : heard))([found]))
        .asked,
    ).toEqual([]);
    // One the person lined up themselves, or with nothing to say where it was found: theirs.
    expect((await read(() => Promise.resolve(undefined))([found])).asked).toHaveLength(1);
    expect((await read()([waiting('2')])).asked).toHaveLength(1);
  });
});
