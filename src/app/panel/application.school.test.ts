import { describe, expect, it } from 'vitest';
import type { Answers } from '../../engine/plan';
import { Profile } from '../../profiles/profile';
import { AT, PERSON, application, field, opened } from './application-world';

/* A form whose list of schools doesn't have the person's. */

const STUDENT: Answers = {
  ...PERSON,
  profile: Profile.parse({
    ...PERSON.profile,
    education: [{ id: 's1', institution: 'Saltmarsh University' }],
  }),
};

describe('a school that isn’t in a form’s list', () => {
  it('is told as what the list was given in its place, and marked for them to check', async () => {
    const { app, world } = await opened(
      [field('e1', 'Email', { kind: 'email' }), field('e2', 'School', { kind: 'combobox' })],
      STUDENT,
    );
    world.others = ['e2'];

    await app.fill();

    const seen = application(app.seen());
    expect(seen.filled).toEqual([
      { topic: 'email', from: 'profile', at: AT, id: 'e1' },
      { topic: 'school', from: 'profile', at: AT, id: 'e2', other: 'Other' },
    ]);
    expect(seen.unsure).toEqual(['e2']);
  });

  it('is neither where the list has it', async () => {
    const { app } = await opened([field('e2', 'School', { kind: 'combobox' })], STUDENT);

    await app.fill();

    const seen = application(app.seen());
    expect(seen.filled).toEqual([{ topic: 'school', from: 'profile', at: AT, id: 'e2' }]);
    expect(seen.unsure).toEqual([]);
  });
});
