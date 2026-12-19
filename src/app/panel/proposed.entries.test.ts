import { describe, expect, it } from 'vitest';
import { plan, type Answers } from '../../engine/plan';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { proposedOf } from './proposed';

/*
 * What goes in, for a form that enters jobs and schools a group at a time with its own "Add":
 * a row for each the run adds, under what the form's button adds.
 */

const answers: Answers = {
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
    education: [
      {
        id: 's1',
        institution: 'Example Maritime Academy',
        degree: 'BSc',
        field: 'Nautical Science',
        start: '2013',
        end: '2017',
      },
    ],
  }),
  saved: [],
  workIn: null,
};

const field = (id: string, label: string, group = ''): Field => ({
  id,
  kind: 'text',
  label,
  group,
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
});

const ADDS = [
  { id: 'e9', section: 'Work Experience' },
  { id: 'e10', section: 'Education' },
];

describe('the jobs and schools a run adds, before “Fill it”', () => {
  it('lists each one the form has no group for, under what its button adds, after the fields', () => {
    const fields = [field('e1', 'Email')];

    expect(proposedOf(plan(fields, answers), answers, ADDS)).toEqual([
      {
        id: 'e1',
        asked: 'Email',
        value: 'linnea.h@example.com',
        from: 'profile',
        sure: true,
        topic: 'email',
      },
      {
        id: 'e9:0',
        asked: 'Work Experience',
        value: 'Harbour Pilot, Practice Studio',
        from: 'profile',
        sure: true,
      },
      {
        id: 'e9:1',
        asked: 'Work Experience',
        value: 'Deckhand, Ystad Ferries',
        from: 'profile',
        sure: true,
      },
      {
        id: 'e10:0',
        asked: 'Education',
        value: 'BSc Nautical Science, Example Maritime Academy',
        from: 'profile',
        sure: true,
      },
    ]);
  });

  it('lists only those past the groups the form has, and none of a kind it has no button for', () => {
    const fields = [field('e1', 'Job Title', 'Work Experience 1')];
    const rows = proposedOf(plan(fields, answers), answers, [ADDS[0] ?? { id: '', section: '' }]);

    // The first job is in the group already, filled from its entry.
    expect(rows.map(({ asked, value }) => `${asked}: ${value}`)).toEqual([
      'Job Title: Harbour Pilot',
      'Work Experience: Deckhand, Ystad Ferries',
    ]);
  });

  it('lists none with no add buttons, or none that add a job or a school', () => {
    const fields = [field('e1', 'Email')];

    expect(proposedOf(plan(fields, answers), answers)).toHaveLength(1);
    expect(
      proposedOf(plan(fields, answers), answers, [{ id: 'e9', section: 'Languages' }]),
    ).toHaveLength(1);
  });
});
