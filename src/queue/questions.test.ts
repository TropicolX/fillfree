import { describe, expect, it } from 'vitest';
import { postingAt } from '../boards/posting';
import { questionsOf } from '../boards/questions';
import type { Answers } from '../engine/plan';
import { Profile } from '../profiles/profile';
import { QueueItem } from './item';
import { beforeStarting } from './questions';

/* The queue's questions before it starts, over made-up jobs as Greenhouse's public API gives them. */

const yesNo = [
  { label: 'Yes', value: 1 },
  { label: 'No', value: 0 },
];
const question = (
  label: string,
  required: boolean,
  name: string,
  type: string,
  values = yesNo,
) => ({
  label,
  required,
  fields: [{ name, type, values }],
});
const SPONSORSHIP = 'Will you now or in the future need sponsorship to work in Sweden?';
const GENDER = question('Gender', false, 'gender', 'multi_value_single_select', [
  { label: 'Female', value: 1 },
  { label: 'Male', value: 2 },
]);

/** Two of a board's jobs, each with its form, asking some of the same questions. */
const FORMS: Record<string, unknown> = {
  '101': {
    questions: [
      question('First Name', true, 'first_name', 'input_text', []),
      question(SPONSORSHIP, true, 'question_1', 'multi_value_single_select'),
      question('What draws you to working on the water?', true, 'question_2', 'textarea', []),
      // A test, which they do on the page: never asked before (SPEC 2.4).
      question('How would you design a rate limiter?', true, 'question_3', 'textarea', []),
    ],
    location_questions: [question('Location (City)', true, 'location', 'input_text', [])],
    compliance: [{ questions: [GENDER] }],
  },
  '102': {
    questions: [
      question('First Name', true, 'first_name', 'input_text', []),
      // The same question, worded the same, with a mark of its own.
      question(`${SPONSORSHIP} *`, true, 'question_9', 'multi_value_single_select'),
    ],
    compliance: [{ questions: [{ ...GENDER, required: true }] }],
  },
};

/** The board's API, answering each job's form by its ID. */
const send: typeof fetch = (input) => {
  const address = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const job = /\/jobs\/(\d+)\?/u.exec(address)?.[1] ?? '';
  const form = FORMS[job];
  return Promise.resolve(
    form === undefined ? new Response('{}', { status: 404 }) : new Response(JSON.stringify(form)),
  );
};

const sources = (answers: Answers) => ({
  formOf: (address: string) => {
    const posting = postingAt(address);
    return posting === undefined ? Promise.resolve(undefined) : questionsOf(posting, send);
  },
  answersFor: () => Promise.resolve(answers),
});

const queued = (id: string, address: string) =>
  QueueItem.parse({ id, createdAt: 1, updatedAt: 1, address, title: id, state: 'waiting' });
const WAITING = [
  queued('first', 'https://job-boards.greenhouse.io/northwindfreight/jobs/101'),
  queued('second', 'https://job-boards.greenhouse.io/northwindfreight/jobs/102'),
  queued('elsewhere', 'https://jobs.lever.co/brightwater/5c8d1e2f-0a3b-4c5d-9e8f-7a6b5c4d3e2f'),
];

const PROFILE = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Fleet planning',
  contact: { fullName: 'Linnea Haverkamp', email: 'linnea.h@example.com' },
});

describe('the queue’s questions before it starts', () => {
  it('gathers what only the person can answer, each question once, with the jobs asking it', async () => {
    const { asked, unread } = await beforeStarting(
      WAITING,
      sources({ profile: PROFILE, saved: [], workIn: [] }),
    );

    expect(
      asked.map(({ field, why, required, from }) => [field.label, why, required, from]),
    ).toEqual([
      [SPONSORSHIP, 'never-guessed', true, ['first', 'second']],
      ['Location (City)', 'missing', true, ['first']],
      // Optional on the first form and required on the second: required, for the second.
      ['Gender', 'never-guessed', true, ['first', 'second']],
    ]);
    // Each answer is kept under the question's words, for the runs to fill it with.
    expect(asked.map(({ keptAs }) => keptAs)).toEqual([SPONSORSHIP, 'Location (City)', 'Gender']);
    // Lever's API gives no form: its questions come as it runs.
    expect(unread).toEqual(['elsewhere']);
  });

  it('gives each form it read planned whole, its open questions too, in the queue’s order', async () => {
    const { planned } = await beforeStarting(
      WAITING,
      sources({ profile: PROFILE, saved: [], workIn: [] }),
    );

    // Lever's gives no form, so it isn't planned.
    expect(planned.map(({ id }) => id)).toEqual(['first', 'second']);
    const open = planned[0]?.steps.filter(({ by }) => by === 'model');
    expect(open?.map(({ field }) => field.label)).toEqual([
      'What draws you to working on the water?',
    ]);
  });

  it('counts a question required where one form asks it twice, the second time required', async () => {
    FORMS['103'] = { questions: [GENDER, { ...GENDER, required: true }] };
    const { asked } = await beforeStarting(
      [queued('twice', 'https://job-boards.greenhouse.io/northwindfreight/jobs/103')],
      sources({ profile: PROFILE, saved: [], workIn: [] }),
    );

    expect(asked.map(({ field, required, from }) => [field.label, required, from])).toEqual([
      ['Gender', true, ['twice']],
    ]);
  });

  it('keeps no answer for a question two fields of a form ask in the same words', async () => {
    FORMS['104'] = {
      questions: [
        question('Pronouns', false, 'question_1', 'input_text', []),
        question('Pronouns', false, 'question_2', 'input_text', []),
      ],
    };
    const { asked } = await beforeStarting(
      [queued('alike', 'https://job-boards.greenhouse.io/northwindfreight/jobs/104')],
      sources({ profile: PROFILE, saved: [], workIn: [] }),
    );

    // One answer would go into both, so none is kept, and it's asked as its run comes to it.
    expect(asked.map(({ field: { label } }) => label)).toEqual(['Pronouns']);
    expect(asked[0]).not.toHaveProperty('keptAs');
  });

  it('tells a past job’s pay and start from the ones they’d like, also where they’re asked alike', async () => {
    const words = (label: string, name: string) => question(label, true, name, 'input_text', []);
    FORMS['105'] = {
      questions: [
        words('Current salary', 'question_1'),
        words('Start date', 'question_2'),
        words('End date', 'question_3'),
      ],
    };
    FORMS['106'] = {
      questions: [words('Salary expectations', 'question_1'), words('Start date', 'question_2')],
    };
    const { asked } = await beforeStarting(
      ['105', '106'].map((id) =>
        queued(id, `https://job-boards.greenhouse.io/northwindfreight/jobs/${id}`),
      ),
      sources({ profile: PROFILE, saved: [], workIn: [] }),
    );

    expect(
      asked.map(({ field: { label }, isPast, keptAs, from }) => [label, isPast, keptAs, from]),
    ).toEqual([
      ['Current salary', true, 'Current salary', ['105']],
      // Nothing kept: its words are the other form's too, and it's asked as its run comes to it.
      ['Start date', true, undefined, ['105']],
      ['Salary expectations', undefined, 'Salary expectations', ['106']],
      ['Start date', undefined, 'Start date', ['106']],
    ]);
  });

  it('leaves a job whose answers can’t be read to ask as it runs, and gathers the rest', async () => {
    const answers = { profile: PROFILE, saved: [], workIn: [] };
    const { asked, unread } = await beforeStarting(WAITING.slice(0, 2), {
      ...sources(answers),
      answersFor: ({ address }) =>
        address.endsWith('/101')
          ? Promise.reject(new Error('The profile could not be read.'))
          : Promise.resolve(answers),
    });

    expect(unread).toEqual(['first']);
    // Worded as the second form words it, as it's the first to ask now.
    expect(asked.map(({ field, from }) => [field.label, from])).toEqual([
      [`${SPONSORSHIP} *`, ['second']],
      ['Gender', ['second']],
    ]);
  });

  it('asks nothing a saved answer covers, nor any open question, which the model writes, nor a test, which they do on the page', async () => {
    const { asked } = await beforeStarting(
      WAITING.slice(0, 1),
      sources({
        profile: PROFILE,
        saved: [
          { topic: 'elsewhere', choice: 'sponsor' },
          { topic: 'gender', choice: 'woman' },
        ],
        workIn: [],
      }),
    );

    expect(asked.map(({ field }) => field.label)).toEqual(['Location (City)']);
  });
});
