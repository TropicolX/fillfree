import { beforeEach, describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { basicsOf, keepBasics } from './basics';

const TYPED = { name: 'Ada Pike', headline: 'Purser', title: 'Deckhand', company: 'Kelpline' };

let kept: Profile[];
let inUse: string | null;
const from = (more: object) =>
  Profile.parse({ id: 'p1', createdAt: 1, updatedAt: 1, name: 'Mine', contact: {}, ...more });

const stores = (into?: string) => ({
  into,
  settings: {
    get: () => Promise.resolve(inUse),
    set: (_key: string, value: unknown) => {
      inUse = value as string;
      return Promise.resolve();
    },
  } as unknown as Parameters<typeof keepBasics>[0]['settings'],
  profiles: {
    get: (id: string) => Promise.resolve(kept.find((each) => each.id === id)),
    update: (id: string, change: (had: Profile) => Profile) => {
      kept = kept.map((each) => (each.id === id ? change(each) : each));
      return Promise.resolve(kept.find((each) => each.id === id));
    },
    create: (made: object) => {
      const profile = from({ ...made, id: `made-${String(kept.length)}` });
      kept.push(profile);
      return Promise.resolve(profile);
    },
  } as unknown as Parameters<typeof keepBasics>[0]['profiles'],
});

beforeEach(() => {
  kept = [];
  inUse = null;
});

describe('the basics, typed in place of a resume', () => {
  it('make a profile where there’s none, and forms get it', async () => {
    const made = await keepBasics(stores(), TYPED);

    expect(basicsOf(made)).toEqual(TYPED);
    expect(made.name).toBe('Purser');
    expect(inUse).toBe(made.id);
  });

  it('are named after the job where nothing’s said of what they do, and have a name either way', async () => {
    const byJob = await keepBasics(stores(), { ...TYPED, headline: ' ' });
    inUse = null;
    const byNothing = await keepBasics(stores(), {
      ...TYPED,
      headline: '',
      title: '',
      company: '',
    });

    expect(byJob.name).toBe('Deckhand');
    expect(byNothing.name).toBe('my profile');
    expect(byNothing.experience).toEqual([]);
  });

  it('go into the profile forms get, and leave the rest of it as it is', async () => {
    kept = [
      from({
        contact: { fullName: 'A. Pike', email: 'ada@example.com' },
        experience: [
          { id: 'one', company: 'Tidewater', title: 'Rigger', start: '2020' },
          { id: 'two', company: 'Kelp Ferries', title: 'Night Cook' },
        ],
        skills: [{ id: 'k1', name: 'Knots' }],
      }),
    ];
    inUse = 'p1';
    const changed = await keepBasics(stores(), TYPED);

    expect(kept).toHaveLength(1);
    expect(basicsOf(changed)).toEqual(TYPED);
    expect(changed.contact.email).toBe('ada@example.com');
    expect(changed.experience.map(({ id, company, start }) => [id, company, start])).toEqual([
      ['one', 'Kelpline', '2020'],
      ['two', 'Kelp Ferries', null],
    ]);
    expect(changed.skills.map(({ name }) => name)).toEqual(['Knots']);
  });

  it('take the last job off where both of its fields are cleared', async () => {
    kept = [
      from({
        experience: [
          { id: 'one', company: 'Tidewater', title: 'Rigger' },
          { id: 'two', company: 'Kelp Ferries', title: 'Night Cook' },
        ],
      }),
    ];
    inUse = 'p1';

    const changed = await keepBasics(stores(), { ...TYPED, title: ' ', company: '' });

    expect(changed.experience.map(({ id }) => id)).toEqual(['two']);
  });

  it('go into the profile a visit is about, and forms keep the one they get', async () => {
    kept = [from({ id: 'p1' }), from({ id: 'p2' })];
    inUse = 'p1';
    await keepBasics(stores('p2'), TYPED);

    expect(kept.map(({ contact }) => contact.fullName)).toEqual(['', 'Ada Pike']);

    await keepBasics(stores('gone'), TYPED);

    expect(kept).toHaveLength(3);
    expect(inUse).toBe('p1');
  });
});
