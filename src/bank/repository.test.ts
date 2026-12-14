import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { ProfilesRepository } from '../profiles/profiles-repository';
import { AppDb } from '../storage/db';
import { RecordNotFoundError } from '../storage/entity-repository';
import { defaultScope, isSensitive, SENSITIVE_CATEGORIES, type BankEntryInput } from './entry';
import { whatToAsk } from '../questions/missing';
import { BankRepository } from './repository';

let db: AppDb;
let clock: number;
let bank: BankRepository;

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  clock = 1_764_000_000_000;
  bank = new BankRepository(db, { now: () => clock });
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

const sponsorship = {
  shelf: 'answers',
  profileId: null,
  question: 'Will you now or in the future require visa sponsorship?',
  words: 'No',
  category: 'visa-sponsorship',
} as const satisfies BankEntryInput;

/** Kofi Mensah's story, with every field an entry keeps. */
const story = {
  shelf: 'stories',
  profileId: null,
  label: 'two drivers quit before peak season',
  words:
    'Two of our drivers quit a month before peak season, so I rebuilt the routes for ten vans.',
  facts: [
    { id: 'f1', text: 'rebuilt the routes for 10 vans', confirmed: true },
    { id: 'f2', text: 'no late deliveries that December', confirmed: false },
  ],
  taps: ['someone was stuck and you stepped in'],
  when: { start: '2023-11', end: '2023-12' },
  where: { kind: 'job', name: 'Swift Parcels' },
  questionKinds: ['leadership', 'under pressure'],
  people: [
    { name: 'Ama', as: 'my manager' },
    { name: 'Routemaster', as: null },
  ],
  private: true,
  source: 'spoken',
  uses: [{ applicationId: 'app-1', at: 1_764_000_000_000 }],
} as const satisfies BankEntryInput;

describe('the answer bank', () => {
  it('keeps every field of an entry on each shelf', async () => {
    const saved = await Promise.all([
      bank.create(sponsorship),
      bank.create(story),
      bank.create({ shelf: 'how-i-work', profileId: 'p1', label: 'Figma', taps: ['every day'] }),
      bank.create({ shelf: 'why', profileId: 'p1', taps: ['the mission'], jobId: 'job-7' }),
      bank.create({ shelf: 'about-me', profileId: null, words: 'I run a small chess club.' }),
    ]);

    for (const entry of saved) expect(await bank.get(entry.id)).toEqual(entry);
    expect(saved[1]).toMatchObject(story);
    expect(saved[3]).toMatchObject({ shelf: 'why', jobId: 'job-7' });
  });

  it('starts an entry with nothing it was not given', async () => {
    const entry = await bank.create({ shelf: 'stories', profileId: null });

    expect(entry).toMatchObject({
      label: '',
      words: '',
      facts: [],
      taps: [],
      when: null,
      where: null,
      questionKinds: [],
      private: false,
      source: 'typed',
      uses: [],
    });
  });

  it('refuses a saved answer with no words, and a fact with no text', async () => {
    await expect(bank.create({ ...sponsorship, words: '  ' })).rejects.toBeInstanceOf(ZodError);
    await expect(
      bank.create({ ...story, facts: [{ id: 'f1', text: ' ', confirmed: true }] }),
    ).rejects.toBeInstanceOf(ZodError);
    expect(await bank.list()).toEqual([]);
  });

  it("offers a profile its own entries and every profile's, not another profile's", async () => {
    await bank.create(story);
    await bank.create({
      shelf: 'why',
      profileId: 'designer',
      words: 'I want to design for drivers.',
    });
    await bank.create({ shelf: 'why', profileId: 'writer', words: 'I want to write the manuals.' });

    const offered = await bank.forProfile('designer');

    expect(offered.map(({ words }) => words).sort()).toEqual([
      'I want to design for drivers.',
      story.words,
    ]);
  });

  it('shares an entry with every profile in one step', async () => {
    const why = await bank.create({ shelf: 'why', profileId: 'designer', words: 'Remote work.' });

    await bank.shareWithAll(why.id);

    expect((await bank.forProfile('writer')).map(({ id }) => id)).toEqual([why.id]);
  });

  it('offers a how-I-work entry under its own profile alone until it is every profile’s, and back again', async () => {
    const how = await bank.create({
      shelf: 'how-i-work',
      profileId: defaultScope('how-i-work', 'designer'),
      words: 'I sort by deadline.',
    });
    const offered = async () =>
      [await bank.forProfile('designer'), await bank.forProfile('writer')].map((entries) =>
        entries.map(({ id }) => id),
      );
    expect(await offered()).toEqual([[how.id], []]);

    await bank.keepFor(how.id, null);
    expect(await offered()).toEqual([[how.id], [how.id]]);

    await bank.keepFor(how.id, 'designer');
    expect(await offered()).toEqual([[how.id], []]);
  });

  it('notes each application that used an entry, once each', async () => {
    const { id } = await bank.create(sponsorship);
    await bank.recordUse(id, 'app-1');
    clock += 60_000;
    await bank.recordUse(id, 'app-1');
    const used = await bank.recordUse(id, 'app-2');

    expect(used.uses).toEqual([
      { applicationId: 'app-1', at: 1_764_000_000_000 },
      { applicationId: 'app-2', at: 1_764_000_060_000 },
    ]);
  });

  it('puts back a deleted entry as it was, every field and its place in a list', async () => {
    const kept = await bank.create(story);
    clock += 60_000;
    await bank.create({ shelf: 'stories', profileId: null, label: 'A later story' });
    await bank.delete(kept.id);

    await bank.restore(kept);

    expect(await bank.get(kept.id)).toEqual(kept);
    expect((await bank.onShelf('stories')).map(({ label }) => label)).toEqual([
      'A later story',
      story.label,
    ]);
  });

  it('merges one entry into another in one go, and puts both back as they were', async () => {
    const kept = await bank.create(story);
    clock += 60_000;
    const other = await bank.create({
      shelf: 'stories',
      profileId: null,
      label: 'The vans again',
      words: 'I redid the routes.',
    });
    clock += 60_000;

    const was = await bank.merge(kept.id, other.id, (one, two) => ({
      ...one,
      words: `${one.words} ${two.words}`,
    }));

    expect(was).toEqual([kept, other]);
    expect(await bank.get(other.id)).toBeUndefined();
    expect(await bank.get(kept.id)).toEqual({
      ...kept,
      words: `${story.words} I redid the routes.`,
      updatedAt: clock,
    });

    await bank.restore(...was);
    expect(await bank.onShelf('stories')).toEqual([other, kept]);
  });

  it('merges nothing where either is gone, the merged one can’t be kept, or one would be merged into itself', async () => {
    const kept = await bank.create(story);
    const other = await bank.create({ shelf: 'stories', profileId: null, label: 'The vans again' });
    const before = await bank.list();

    await expect(bank.merge(kept.id, 'gone', (one) => one)).rejects.toThrow(RecordNotFoundError);
    await expect(bank.merge('gone', other.id, (one) => one)).rejects.toThrow(RecordNotFoundError);
    await expect(
      bank.merge(kept.id, other.id, () => {
        throw new Error('Too many facts');
      }),
    ).rejects.toThrow('Too many facts');
    await expect(
      bank.merge(kept.id, other.id, (one) => ({ ...one, label: 'x'.repeat(121) })),
    ).rejects.toThrow(ZodError);
    await expect(bank.merge(kept.id, kept.id, (one) => one)).rejects.toThrow();
    // Where the other can't be deleted, the merged one isn't kept either.
    vi.spyOn(bank, 'delete').mockRejectedValueOnce(new Error('The database closed'));
    await expect(
      bank.merge(kept.id, other.id, (one) => ({ ...one, label: 'Both' })),
    ).rejects.toThrow('The database closed');

    expect(await bank.list()).toEqual(before);
  });

  it('lists one shelf, most recently changed first', async () => {
    const first = await bank.create(story);
    clock += 1;
    await bank.create(sponsorship);
    clock += 1;
    const second = await bank.create({ ...story, label: 'the new dispatcher' });

    expect((await bank.onShelf('stories')).map(({ id }) => id)).toEqual([second.id, first.id]);
  });
});

describe('deleting a resume profile', () => {
  it("deletes the entries kept to it alone, and keeps every profile's", async () => {
    const profiles = new ProfilesRepository(db, { now: () => clock });
    const designer = await profiles.create({ name: 'Designer' });
    await bank.create(story);
    await bank.create({
      shelf: 'why',
      profileId: designer.id,
      words: 'I want to design for drivers.',
    });

    await profiles.delete(designer.id);

    expect((await bank.list()).map(({ label }) => label)).toEqual([story.label]);
  });
});

describe('which profiles a new entry is offered under', () => {
  it('gives what is true about the person to every profile, and why and how-I-work to the one in use', () => {
    expect(defaultScope('stories', 'designer')).toBeNull();
    expect(defaultScope('answers', 'designer')).toBeNull();
    expect(defaultScope('about-me', 'designer')).toBeNull();
    expect(defaultScope('why', 'designer')).toBe('designer');
    expect(defaultScope('how-i-work', 'designer')).toBe('designer');
  });

  it('treats every category of saved answer but general as sensitive', () => {
    expect(SENSITIVE_CATEGORIES.every(isSensitive)).toBe(true);
    expect(isSensitive('general')).toBe(false);
  });
});

describe('standing answers on the answers shelf', () => {
  it('replaces every country’s work answer at once, and no other answer', async () => {
    await bank.saveStanding({ topic: 'work', country: 'NG', choice: 'yes' });
    await bank.saveStanding({ topic: 'work', country: 'GB', choice: 'sponsor' });
    await bank.saveStanding({ topic: 'moving', choice: 'yes' });

    await bank.saveWorkRights([
      { country: 'GH', choice: 'later' },
      { country: 'NG', choice: 'yes' },
    ]);

    const now = await bank.standingAnswers();
    expect(now).toHaveLength(3);
    expect(now).toEqual(
      expect.arrayContaining([
        { topic: 'work', country: 'GH', choice: 'later' },
        { topic: 'work', country: 'NG', choice: 'yes' },
        { topic: 'moving', choice: 'yes' },
      ]),
    );
    expect(await bank.onShelf('answers')).toHaveLength(3);

    // Naming no country leaves no work answer.
    await bank.saveWorkRights([]);
    expect(await bank.standingAnswers()).toEqual([{ topic: 'moving', choice: 'yes' }]);
  });

  it('refuses a country listed twice, and keeps the answers it had', async () => {
    await bank.saveStanding({ topic: 'work', country: 'NG', choice: 'yes' });

    await expect(
      bank.saveWorkRights([
        { country: 'GH', choice: 'yes' },
        { country: 'GH', choice: 'later' },
      ]),
    ).rejects.toThrow('A country is listed twice.');

    expect(await bank.standingAnswers()).toEqual([{ topic: 'work', country: 'NG', choice: 'yes' }]);
  });

  it('keeps one answer a question, the later in place of the earlier, and one a country', async () => {
    await bank.saveStanding({ topic: 'work', country: 'NG', choice: 'yes' });
    await bank.saveStanding({ topic: 'work', country: 'GB', choice: 'later' });
    clock += 1000;
    const changed = await bank.saveStanding({ topic: 'work', country: 'GB', choice: 'sponsor' });

    expect(changed).toMatchObject({
      words: 'Only with sponsorship',
      taps: ['sponsor'],
      updatedAt: clock,
    });
    expect(await bank.onShelf('answers')).toHaveLength(2);
    expect(await bank.standingAnswers()).toEqual([
      { topic: 'work', country: 'GB', choice: 'sponsor' },
      { topic: 'work', country: 'NG', choice: 'yes' },
    ]);
  });

  it('keeps one answer when two saves to the same question come at once', async () => {
    // A pill pressed twice, or its number key, before the first save lands.
    await Promise.all([
      bank.saveStanding({ topic: 'work', country: 'GB', choice: 'yes' }),
      bank.saveStanding({ topic: 'work', country: 'GB', choice: 'sponsor' }),
    ]);

    expect(await bank.onShelf('answers')).toHaveLength(1);
    expect(await bank.standingAnswers()).toEqual([
      { topic: 'work', country: 'GB', choice: 'sponsor' },
    ]);
  });

  it('reads an answer saved before standing answers existed, which has no such field', async () => {
    const saved = await bank.create(sponsorship);
    // The row as IndexedDB holds one written before the field existed.
    const row: Record<string, unknown> = { ...saved };
    delete row['standing'];
    await db.bank.put(row as never);

    expect(await bank.standingAnswers()).toEqual([]);
    await bank.saveStanding({ topic: 'start', choice: 'now', date: null });
    expect(await bank.standingAnswers()).toEqual([{ topic: 'start', choice: 'now', date: null }]);
    expect(await bank.onShelf('answers')).toHaveLength(2);
  });
});

describe('what they want next', () => {
  it('is kept once a profile, a new answer in place of the old, beside the reasons for a job', async () => {
    const job = await bank.create({
      shelf: 'why',
      profileId: 'p1',
      jobId: 'job-1',
      words: 'The tools are ones I already use.',
    });
    const first = await bank.saveNextRole({
      profileId: 'p1',
      words: 'I’m looking for room to grow.',
      taps: ['growth'],
      source: 'typed',
    });
    expect(first).toMatchObject({
      shelf: 'why',
      jobId: null,
      profileId: 'p1',
      label: 'What I want next',
      words: 'I’m looking for room to grow.',
      taps: ['growth'],
      source: 'typed',
    });
    clock += 1000;
    const again = await bank.saveNextRole({
      profileId: 'p1',
      words: 'A strong team, and room to grow.',
      taps: ['growth', 'team'],
      source: 'edited-draft',
    });
    expect(again.id).toBe(first.id);
    expect(again).toMatchObject({
      words: 'A strong team, and room to grow.',
      taps: ['growth', 'team'],
      source: 'edited-draft',
    });
    await bank.saveNextRole({ profileId: 'p2', words: 'Remote work.', taps: [], source: 'typed' });
    const shelf = await bank.onShelf('why');
    expect(shelf.map((entry) => entry.words).sort()).toEqual(
      ['A strong team, and room to grow.', 'Remote work.', job.words].sort(),
    );
  });

  it('is offered under a profile as its own answer, else the shared one, never a job’s', async () => {
    await bank.create({ shelf: 'why', profileId: 'p1', jobId: 'job-1', words: 'The tools.' });
    expect(await bank.nextRoleFor('p1')).toBeUndefined();
    const shared = await bank.saveNextRole({
      profileId: null,
      words: 'Room to grow.',
      taps: ['growth'],
      source: 'typed',
    });
    expect(await bank.nextRoleFor('p1')).toEqual(shared);
    const own = await bank.saveNextRole({
      profileId: 'p1',
      words: 'Pilotage, on the coast.',
      taps: [],
      source: 'typed',
    });
    expect(await bank.nextRoleFor('p1')).toEqual(own);
    expect(await bank.nextRoleFor('p2')).toEqual(shared);
  });

  it('keeps a story as the card is told it, as one entry for every profile', async () => {
    const first = await bank.keepStory({
      label: 'A plan you pushed back on',
      words: '',
      where: null,
      taps: [],
      facts: [],
      questionKinds: ['a-time-when'],
    });
    expect(first).toMatchObject({ shelf: 'stories', profileId: null, source: 'typed' });
    // Used by an application in between: the next keep leaves that as it is.
    await bank.recordUse(first.id, 'app-9');
    clock += 1000;
    const told = await bank.keepStory(
      {
        label: 'A plan you pushed back on',
        words: 'The ferry rota left the harbour short, so I swapped the shifts round.',
        where: { kind: 'volunteering', name: 'Volunteering' },
        taps: ['Shipped on time'],
        facts: [{ id: 'figure', text: '3 weeks', confirmed: true }],
        questionKinds: ['a-time-when'],
      },
      first.id,
    );

    expect(told.id).toBe(first.id);
    expect(told).toMatchObject({
      shelf: 'stories',
      words: 'The ferry rota left the harbour short, so I swapped the shifts round.',
      where: { kind: 'volunteering', name: 'Volunteering' },
      uses: [{ applicationId: 'app-9' }],
    });
    expect(await bank.onShelf('stories')).toHaveLength(1);
    // Told with where it was and its figure confirmed, it's ready for the next "time when".
    expect(whatToAsk('a-time-when', await bank.list(), { profileId: 'p1' })).toMatchObject({
      ask: 'nothing',
    });
  });

  it('asks where a story was, next time, where the card was told without it', async () => {
    await bank.keepStory({
      label: '',
      words: 'The ferry rota left the harbour short, so I swapped the shifts round.',
      where: null,
      taps: [],
      facts: [],
      questionKinds: ['a-time-when'],
    });

    expect(whatToAsk('a-time-when', await bank.list(), { profileId: null })).toMatchObject({
      ask: 'one-tap',
      missing: { piece: 'where' },
    });
  });

  it('keeps a story from a draft they changed as one, where it says so', async () => {
    const kept = await bank.keepStory({
      label: 'I wrote 3 safety drills',
      words: 'I wrote 3 safety drills.',
      where: null,
      taps: [],
      facts: [{ id: 'fact-1', text: 'I wrote 3 safety drills', confirmed: true }],
      questionKinds: [],
      source: 'edited-draft',
    });

    expect(kept).toMatchObject({ shelf: 'stories', profileId: null, source: 'edited-draft' });
  });
});
