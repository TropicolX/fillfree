import { describe, expect, it } from 'vitest';
import type { Answers } from '../../engine/plan';
import { Profile } from '../../profiles/profile';
import { AT, PERSON, application, field, opened, settled } from './application-world';
import { cardNow } from './cards';

/* A form whose list of schools doesn't have the person's. */

const STUDENT: Answers = {
  ...PERSON,
  profile: Profile.parse({
    ...PERSON.profile,
    education: [{ id: 's1', institution: 'University of Saltmarsh', field: 'Nautical Science' }],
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

const LISTED = [
  'Fjordside University',
  'New Saltmarsh University',
  'University of Saltmarsh, Northbay',
  'Other',
];

/** The panel once a run has tried a list of schools that has two theirs could be. */
async function tried(listed: string[] = LISTED) {
  const shifts = ['Day', 'Night'].map((label) => ({ label, value: label, chosen: false }));
  const made = await opened(
    [
      field('e1', 'Email', { kind: 'email' }),
      field('e2', 'School', { kind: 'combobox' }),
      field('e3', 'Which shift suits you?', { kind: 'select', options: shifts }),
    ],
    STUDENT,
  );
  // The questions a list is being read for, as the panel shows them.
  const reading: string[] = [];
  made.app.subscribe(() => {
    const seen = made.app.seen();
    if (seen.is === 'application' && seen.opening !== null) reading.push(seen.opening);
  });
  made.world.refuses = ['e2'];
  made.world.typeahead['e2'] = listed;
  await made.app.fill();
  made.world.refuses = [];
  const seen = () => application(made.app.seen());
  return {
    ...made,
    seen,
    reading,
    shifts,
    labels: () => seen().found?.options.map(({ label }) => label),
  };
}

describe('a school a form’s list has only near names for', () => {
  it('is asked with those names, and the list’s “Other” last', async () => {
    const { seen, labels, reading, world, fields } = await tried();

    expect(seen().run).toEqual({ state: 'filled', filled: 1, total: 3, yours: 2 });
    expect(cardNow(seen().steps, seen().aside)).toMatchObject({
      id: 'e2',
      ask: { with: 'search', school: 'University of Saltmarsh' },
    });
    expect(seen().found).toMatchObject({ id: 'e2', words: 'saltmarsh' });
    expect(labels()).toEqual([
      'University of Saltmarsh, Northbay',
      'New Saltmarsh University',
      'Other',
    ]);
    // Its card waited for them.
    expect(reading).toEqual(['e2']);
    expect(seen().opening).toBeNull();
    // Searched, never opened: open, it shows only the first of its schools. And nothing's filled.
    expect(world.opened).toEqual([]);
    expect(world.searched).toEqual([
      ['e2', 'saltmarsh'],
      ['e2', 'Other'],
    ]);
    expect(fields[1]?.value).toBe('');
  });

  it('goes in by the name picked, not by the words that found it', async () => {
    const { app, seen, world, fields } = await tried();
    const other = seen().found?.options.at(-1);
    if (other === undefined) throw new Error('nothing found');

    await app.answer('e2', other);

    expect(world.picks).toEqual([['e2', 'Other', 'Other']]);
    expect(fields[1]?.value).toBe('Other');
    expect(seen().run).toMatchObject({ filled: 2, yours: 1 });
  });

  it('isn’t searched for again as another question is skipped', async () => {
    const { app, world } = await tried();

    app.skip('e3');
    await settled();

    expect(world.searched).toHaveLength(2);
  });

  it('leaves another question’s choice to go in as it is, not by the school’s search', async () => {
    const { app, shifts, world, fields } = await tried();
    const [day] = shifts;
    if (day === undefined) throw new Error('no shift');

    await app.answer('e3', day);

    expect(world.picks).toEqual([]);
    expect(fields[2]?.value).toBe('Day');
  });

  it('can be searched for in other words, with “Other” still there', async () => {
    const { app, labels, seen } = await tried();

    await app.search('e2', 'fjord');
    expect(labels()).toEqual(['Fjordside University', 'Other']);
    await app.search('e2', 'other');
    expect(labels()).toEqual(['Other']);
    expect(seen().found?.words).toBe('other');
  });

  it('is asked all the same where the list has no near name and no “Other”', async () => {
    const { labels, seen } = await tried(['Fjordside University']);

    expect(labels()).toEqual([]);
    expect(cardNow(seen().steps, seen().aside)?.id).toBe('e2');
  });
});

describe('a list in a group that names a school', () => {
  const group = 'Education 1';
  const STUDIED = ['Nautical Science', 'Oceanography'];
  /** The panel once a run has filled the rest and opened the list of what they studied there. */
  async function ran(school: string, studied = STUDIED) {
    const made = await opened(
      [
        field('e1', 'School', { group, value: school }),
        field('e2', 'Field of study', { group, kind: 'combobox' }),
        field('e3', 'Email', { kind: 'email' }),
      ],
      {
        ...PERSON,
        profile: Profile.parse({
          ...PERSON.profile,
          education: [
            { id: 's1', institution: 'University of Saltmarsh', field: 'Nautical Science' },
            { id: 's2', institution: 'Fjordside University', field: 'Oceanography' },
          ],
        }),
      },
    );
    made.world.lists['e2'] = studied.map((label) => ({ label, value: label, chosen: false }));
    // Words typed into it do nothing: it has to be opened.
    made.world.refuses = ['e2'];
    made.world.beforeFill = () => {
      if (made.world.opened.length > 0) made.world.refuses = [];
    };
    await made.app.fill();
    await settled();
    expect(made.world.opened).toEqual(['e2']);
    return made;
  }

  it('is given what they studied at that one, whatever number the group has', async () => {
    const { fields } = await ran('Fjordside University');

    expect(fields[1]?.value).toBe('Oceanography');
  });

  it('is given it where the list has nothing of the first one’s', async () => {
    const { fields } = await ran('Fjordside University', ['Geology', 'Oceanography']);

    expect(fields[1]?.value).toBe('Oceanography');
  });

  it('is asked with its choices where it’s none of theirs, and given nothing', async () => {
    const { app, fields } = await ran('Kestrel Bay College');

    const { steps, aside } = application(app.seen());
    expect(cardNow(steps, aside)).toMatchObject({
      id: 'e2',
      ask: { with: 'buttons', choices: STUDIED.map((label) => ({ label })) },
    });
    expect(fields[1]?.value).toBe('');
  });
});

describe('a list that doesn’t have what they studied', () => {
  it('is opened, and asked with its choices', async () => {
    const { app, world } = await opened([field('e1', 'Discipline', { kind: 'combobox' })], STUDENT);
    world.refuses = ['e1'];
    world.lists['e1'] = ['Agronomy', 'Oceanography'].map((label) => ({
      label,
      value: label,
      chosen: false,
    }));

    await app.fill();

    const { steps, aside } = application(app.seen());
    expect(cardNow(steps, aside)).toMatchObject({
      id: 'e1',
      ask: { with: 'buttons', choices: [{ label: 'Agronomy' }, { label: 'Oceanography' }] },
    });
  });
});
