import { describe, expect, it } from 'vitest';
import type { Answers } from '../../engine/plan';
import { createApplication } from './application';
import { application, field, PERSON, settled, TITLE } from './application-world';
import type { Beside } from './beside';

/*
 * The side panel asking where a job is posted, from its board, so a question about the right to
 * work that names no country is answered for there.
 */

const ADDRESS = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';
const THERE = 'Will you now or in the future need sponsorship to work there?';

/** Someone who can work in Kenya, and would need sponsorship anywhere else. */
const answers: Answers = {
  ...PERSON,
  saved: [
    { topic: 'work', country: 'KE', choice: 'yes' },
    { topic: 'elsewhere', choice: 'sponsor' },
  ],
  workIn: ['KE'],
};

function beside(
  whereIs?: (address: string) => Promise<readonly string[] | undefined>,
  now = () => new Date(),
) {
  const asked: string[] = [];
  const app = createApplication({
    now,
    look: (): Promise<Beside> =>
      Promise.resolve({
        is: 'application',
        tabId: 7,
        frame: 'top',
        title: TITLE,
        fields: [
          field('e1', THERE, {
            kind: 'select',
            options: [
              { label: 'Yes', value: 'Yes', chosen: false },
              { label: 'No', value: 'No', chosen: false },
            ],
          }),
        ],
        address: ADDRESS,
      }),
    watch: () => () => undefined,
    answers: () => Promise.resolve(answers),
    formIn: () => ({ read: () => Promise.resolve([]), fill: () => Promise.reject(new Error()) }),
    reload: () => undefined,
    typedIn: () => Promise.resolve(false),
    ...(whereIs === undefined
      ? {}
      : {
          whereIs: (address: string) => {
            asked.push(address);
            return whereIs(address);
          },
        }),
  });
  return { app, asked };
}

describe('where the job is, for a question that names no country', () => {
  it('asks the job’s board once for an address, and answers the question for there', async () => {
    const { app, asked } = beside(() => Promise.resolve(['NO']));
    app.start();
    await settled();

    const [step] = application(app.seen()).steps;
    // Norway is "everywhere else": sponsorship needed.
    expect(step).toMatchObject({ by: 'code', from: 'saved', fit: { option: { label: 'Yes' } } });
    await app.again();
    expect(asked).toEqual([ADDRESS]);
  });

  it('leaves it to the person where the board can’t say, or can’t be asked', async () => {
    for (const whereIs of [
      () => Promise.resolve(undefined),
      () => Promise.reject(new Error()),
      undefined,
    ]) {
      const { app } = beside(whereIs);
      app.start();
      await settled();

      expect(application(app.seen()).steps[0]).toMatchObject({
        by: 'person',
        why: 'never-guessed',
      });
    }
  });

  it('asks the board again a minute after it didn’t answer, and keeps an answer it gave', async () => {
    let time = 0;
    const answersGiven: (readonly string[] | undefined)[] = [undefined, ['NO']];
    const { app, asked } = beside(
      () => Promise.resolve(answersGiven.shift()),
      () => new Date(time),
    );
    app.start();
    await settled();
    expect(application(app.seen()).steps[0]).toMatchObject({ by: 'person' });

    // Within the minute, a look doesn't ask again.
    time = 59_000;
    await app.again();
    expect(asked).toHaveLength(1);

    time = 60_000;
    await app.again();
    expect(asked).toHaveLength(2);
    expect(application(app.seen()).steps[0]).toMatchObject({ by: 'code', from: 'saved' });
    // The answer is kept from then on.
    time = 600_000;
    await app.again();
    expect(asked).toHaveLength(2);
  });
});
