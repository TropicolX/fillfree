import { describe, expect, it } from 'vitest';
import { plan } from '../engine/plan';
import { Profile } from '../profiles/profile';
import { questionsOf } from './questions';

/* A made-up job, as Greenhouse's public API describes one's application form. */

const yesNo = [
  { label: 'Yes', value: 1 },
  { label: 'No', value: 0 },
];
const JOB = {
  title: 'Fleet Planner',
  questions: [
    {
      label: 'First Name',
      required: true,
      fields: [{ name: 'first_name', type: 'input_text', values: [] }],
    },
    { label: 'Email', required: true, fields: [{ name: 'email', type: 'input_text', values: [] }] },
    {
      label: 'Resume/CV',
      required: true,
      description: null,
      fields: [
        { name: 'resume', type: 'input_file', values: [] },
        { name: 'resume_text', type: 'textarea', values: [] },
      ],
    },
    {
      label: 'Will you now or in the future need sponsorship to work in Sweden?',
      required: true,
      fields: [{ name: 'question_31', type: 'multi_value_single_select', values: yesNo }],
    },
    {
      label: 'Which languages do you work in?',
      required: false,
      fields: [
        {
          name: 'question_32[]',
          type: 'multi_value_multi_select',
          values: [
            { label: 'English', value: 11 },
            { label: 'Swedish', value: 12 },
          ],
        },
      ],
    },
    {
      label: 'What draws you to working on the water?',
      required: true,
      description: '<p>A few lines is plenty.</p>',
      fields: [{ name: 'question_33', type: 'textarea', values: [] }],
    },
  ],
  location_questions: [
    {
      label: 'Longitude',
      required: true,
      fields: [{ name: 'longitude', type: 'input_hidden', values: [] }],
    },
    {
      label: 'Latitude',
      required: true,
      fields: [{ name: 'latitude', type: 'input_hidden', values: [] }],
    },
    {
      label: 'Location (City)',
      required: true,
      fields: [{ name: 'location', type: 'input_text', values: [] }],
    },
  ],
  compliance: [
    {
      type: 'eeoc',
      description: '<p>Voluntary.</p>',
      questions: [
        {
          label: 'Gender',
          required: false,
          fields: [
            {
              name: 'gender',
              type: 'multi_value_single_select',
              values: [
                { label: 'Male', value: 1 },
                { label: 'Female', value: 2 },
                { label: 'Decline To Self Identify', value: 3 },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const ADDRESS =
  'https://boards-api.greenhouse.io/v1/boards/northwindfreight/jobs/4417702?questions=true';
const posting = {
  board: 'greenhouse',
  company: 'northwindfreight',
  job: '4417702',
  applying: true,
} as const;

const answering = (answer: unknown, status = 200) => {
  const asked: string[] = [];
  const send: typeof fetch = (input, init) => {
    asked.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    expect(init?.credentials).toBe('omit');
    return Promise.resolve(new Response(JSON.stringify(answer), { status }));
  };
  return { send, asked };
};

describe('a posting’s questions, from its board', () => {
  it('reads a Greenhouse job’s form as the page reader would, with no page open', async () => {
    const { send, asked } = answering(JOB);

    const fields = await questionsOf(posting, send);

    expect(asked).toEqual([ADDRESS]);
    expect(fields?.map(({ id, kind, label, required }) => [id, kind, label, required])).toEqual([
      ['first_name', 'text', 'First Name', true],
      ['email', 'text', 'Email', true],
      // A file to attach or words to paste in: the file is the question.
      ['resume', 'file', 'Resume/CV', true],
      [
        'question_31',
        'combobox',
        'Will you now or in the future need sponsorship to work in Sweden?',
        true,
      ],
      ['question_32[]', 'checkboxes', 'Which languages do you work in?', false],
      ['question_33', 'longText', 'What draws you to working on the water?', true],
      // Not the two it keeps out of sight for the place's position.
      ['location', 'text', 'Location (City)', true],
      ['gender', 'combobox', 'Gender', false],
    ]);
    expect(fields?.[3]?.options).toEqual([
      { label: 'Yes', value: '1', chosen: false },
      { label: 'No', value: '0', chosen: false },
    ]);
    expect(fields?.[4]).toMatchObject({
      value: [],
      options: [{ label: 'English' }, { label: 'Swedish' }],
    });
  });

  it('plans that form from the profile and the saved answers, before any page is open', async () => {
    const fields = (await questionsOf(posting, answering(JOB).send)) ?? [];
    const profile = Profile.parse({
      id: 'p1',
      createdAt: 1,
      updatedAt: 1,
      name: 'Fleet planning',
      contact: { fullName: 'Linnea Haverkamp', email: 'linnea.h@example.com' },
    });

    const steps = plan(fields, {
      profile,
      saved: [{ topic: 'elsewhere', choice: 'sponsor' }],
      workIn: [],
    });

    expect(steps.map(({ field, by }) => [field.label, by])).toEqual([
      ['First Name', 'code'],
      ['Email', 'code'],
      ['Resume/CV', 'upload'],
      ['Will you now or in the future need sponsorship to work in Sweden?', 'code'],
      ['Which languages do you work in?', 'model'],
      ['What draws you to working on the water?', 'model'],
      ['Location (City)', 'person'],
      // Never guessed, and no saved answer for it: the person's.
      ['Gender', 'person'],
    ]);
  });

  it('has nothing for a board that doesn’t give its questions, a front page, or a job that’s gone', async () => {
    const { send, asked } = answering(JOB);

    expect(
      await questionsOf(
        { board: 'lever', company: 'brightwater', job: 'a1', applying: false },
        send,
      ),
    ).toBeUndefined();
    expect(
      await questionsOf(
        { board: 'greenhouse', company: 'northwindfreight', applying: false },
        send,
      ),
    ).toBeUndefined();
    expect(asked).toEqual([]);
    expect(await questionsOf(posting, answering({ status: 404 }, 404).send)).toBeUndefined();
    expect(await questionsOf(posting, answering({ questions: 'none' }).send)).toBeUndefined();
    expect(await questionsOf(posting, () => Promise.reject(new Error('offline')))).toBeUndefined();
  });

  it('takes a board that doesn’t answer in time as giving no form', async () => {
    // A board that never answers, until it's given up on.
    const silent: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Gave up waiting', 'TimeoutError'));
        });
      });

    expect(await questionsOf(posting, silent, 20)).toBeUndefined();
  });

  it('leaves out a kind of question it doesn’t know, and keeps the rest', async () => {
    const odd = {
      questions: [
        {
          label: 'A map',
          required: false,
          fields: [{ name: 'question_40', type: 'input_map', values: [] }],
        },
        {
          label: 'First Name',
          required: true,
          fields: [{ name: 'first_name', type: 'input_text' }],
        },
      ],
    };

    expect((await questionsOf(posting, answering(odd).send))?.map(({ label }) => label)).toEqual([
      'First Name',
    ]);
  });
});
