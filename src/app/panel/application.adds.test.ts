import { describe, expect, it } from 'vitest';
import type { Answers } from '../../engine/plan';
import { Profile } from '../../profiles/profile';
import { application, field, panel, PERSON, settled } from './application-world';

/*
 * The side panel beside a form whose own "Add" makes room for each job and school: before "Fill
 * it" it says what a run adds, and lists each.
 */

const answers: Answers = {
  ...PERSON,
  profile: Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Harbour work',
    contact: { fullName: 'Linnea Haverkamp', email: 'linnea.h@example.com' },
    experience: [
      {
        id: 'x1',
        title: 'Harbour Pilot',
        company: 'Practice Studio',
        start: '2021',
        current: true,
      },
      { id: 'x2', title: 'Deckhand', company: 'Ystad Ferries', start: '2017', end: '2021' },
    ],
  }),
};

describe('a form that adds jobs with its own “Add”', () => {
  it('says before a run what it adds, and lists each one after the fields it fills', async () => {
    const { app, world } = panel([field('e1', 'Email', { kind: 'email' })], answers);
    if (world.beside.is !== 'application') throw new Error('not an application');
    world.beside = { ...world.beside, adds: [{ id: 'e9', section: 'Work Experience' }] };

    app.start();
    await settled();

    const seen = application(app.seen());
    expect(seen.run).toEqual({
      state: 'ready',
      fillable: 1,
      total: 1,
      adding: { jobs: 2, schools: 0 },
    });
    expect(seen.proposed.map(({ asked, value }) => `${asked}: ${value}`)).toEqual([
      'Email: linnea.h@example.com',
      'Work Experience: Harbour Pilot, Practice Studio',
      'Work Experience: Deckhand, Ystad Ferries',
    ]);
  });

  it('says nothing of adding where the form has no add button', async () => {
    const { app } = panel([field('e1', 'Email', { kind: 'email' })], answers);

    app.start();
    await settled();

    expect(application(app.seen()).run).toEqual({ state: 'ready', fillable: 1, total: 1 });
  });
});
