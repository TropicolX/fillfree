import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { application, field, NOBODY, panel, PERSON, settled, TITLE } from './application-world';

/* A question the answer bank covers, drafted on its own card from one entry (SPEC 4.14, DESIGN 6). */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const TOLD = 'The ferry rota left the harbour short, so I swapped the shifts round.';
const ADDRESS = 'https://jobs.example/harbourline/deck-officer?utm_source=board#apply';

/** A form the profile fills one field of, leaving a "time when" for the person. */
const FORM = (more: Partial<Field> = {}): Field[] => [
  field('e1', 'First name'),
  field('e5', DISAGREED, { kind: 'longText', required: true, ...more }),
];

/** A story of theirs on the question's theme, ready to use. */
const STORY = BankEntry.parse({
  id: 'story-7',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'Swapped the ferry rota',
  where: { kind: 'job', name: 'Harbour Ferries' },
  words: TOLD,
  questionKinds: ['a-time-when', 'disagreement'],
});

/** The panel beside the form, looked at once, with the world as `before` sets it. */
async function looked(
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
  form = FORM(),
) {
  const made = panel(form);
  made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: form };
  made.world.bank = [STORY];
  // They have an AI.
  made.world.heard = [];
  before(made.world);
  made.app.start();
  await settled();
  return made;
}

/** Their profile, with a summary of their own: some of how they write. */
const WRITER = (): typeof PERSON => ({
  ...PERSON,
  profile: Profile.parse({
    ...PERSON.profile,
    summary: 'Deckhand on the night crossings. I’d rather fix a rota than moan about it.',
  }),
});

/** A note of theirs on how they work: more of how they write. */
const NOTE = BankEntry.parse({
  id: 'how-1',
  createdAt: 2,
  updatedAt: 2,
  shelf: 'how-i-work',
  profileId: 'p1',
  words:
    'We’d sort the rota on a Sunday. I organised the swaps. It wasn’t hard. We got it done in a bit.',
});

const draftOf = (made: Awaited<ReturnType<typeof looked>>) =>
  application(made.app.seen()).drafts.find(({ id }) => id === 'e5');

describe('the draft on a question the bank covers', () => {
  it('waits for its card, then writes from the best story once, logged against the application', async () => {
    const made = await looked((world) => {
      world.beside = { ...world.beside, address: ADDRESS } as typeof world.beside;
    });

    expect(draftOf(made)).toEqual({
      id: 'e5',
      from: { id: 'story-7', name: 'Swapped the ferry rota', shelf: 'stories' },
      state: 'waiting',
      words: '',
      broken: [],
    });
    expect(made.world.writings).toEqual([]);

    await made.app.writeDraft('e5');
    expect(
      made.world.writings.map(({ answering, application }) => [answering, application]),
    ).toEqual([
      [
        // The profile in use has no jobs on it, so none is known to be theirs now or left.
        {
          question: DISAGREED,
          entry: STORY,
          polish: 'polish',
          jobs: { now: [], left: [] },
          named: [],
          resume: '',
          shown: { stories: [STORY], beside: [] },
        },
        { address: 'https://jobs.example/harbourline/deck-officer', title: TITLE },
      ],
    ]);
    expect(draftOf(made)).toMatchObject({
      state: 'written',
      words: 'I swapped the ferry rota round.',
    });
  });

  it('writes with the jobs on the profile in use, for its tense, and what it names, none where there’s no profile', async () => {
    const form = FORM();
    const deckhand: typeof PERSON = {
      ...PERSON,
      profile: Profile.parse({
        ...PERSON.profile,
        experience: [
          { id: 'j1', company: 'Coastal Crossings', title: 'Mate', current: true },
          { id: 'j2', company: 'Harbour Ferries', title: 'Deckhand', end: '2023' },
        ],
        education: [{ id: 'e1', institution: 'Coastal College' }],
        skills: [{ id: 'k1', name: 'Radar plotting' }],
      }),
    };
    const written = async (answers: typeof PERSON) => {
      const made = panel(form, answers);
      made.world.beside = {
        is: 'application',
        tabId: 7,
        frame: 'board',
        title: TITLE,
        fields: form,
      };
      made.world.bank = [STORY];
      made.world.heard = [];
      made.app.start();
      await settled();
      await made.app.writeDraft('e5');
      expect(made.world.writings).toHaveLength(1);
      return made.world.writings[0]?.answering;
    };
    const theirs = await written(deckhand);
    expect(theirs?.jobs).toEqual({ now: ['Coastal Crossings'], left: ['Harbour Ferries'] });
    expect(theirs?.named).toEqual(['Coastal Crossings', 'Harbour Ferries', 'Coastal College']);
    const nobody = await written(NOBODY);
    expect(nobody).not.toHaveProperty('jobs');
    expect(nobody).not.toHaveProperty('named');
  });

  it('writes from the story that fits the profile’s track, of two that fit the question as well', async () => {
    const hard = 'Tell us about a time you solved a hard problem.';
    const form = [
      field('e1', 'First name'),
      field('e5', hard, { kind: 'longText', required: true }),
    ];
    const told = (id: string, createdAt: number, words: string) =>
      BankEntry.parse({
        id,
        createdAt,
        updatedAt: createdAt,
        shelf: 'stories',
        profileId: null,
        where: { kind: 'job', name: 'Harbour Ferries' },
        words,
        questionKinds: ['a-time-when'],
      });
    const bank = [
      told('technical', 1, 'The payments service kept timing out, so I rebuilt its queue in Rust.'),
      told('writing', 2, 'The style guide confused everyone, so I rewrote it in plain words.'),
    ];
    const engineer: typeof PERSON = {
      ...PERSON,
      profile: Profile.parse({
        ...PERSON.profile,
        name: 'Engineering roles',
        headline: 'Payments engineer',
        skills: [{ id: 'k1', name: 'Rust' }],
      }),
    };
    const drafted = async (answers: typeof PERSON) => {
      const made = panel(form, answers);
      made.world.beside = {
        is: 'application',
        tabId: 7,
        frame: 'board',
        title: TITLE,
        fields: form,
      };
      made.world.bank = bank;
      made.world.heard = [];
      made.app.start();
      await settled();
      return application(made.app.seen()).drafts.find(({ id }) => id === 'e5')?.from.id;
    };

    expect(await drafted(engineer)).toBe('technical');
    // With nothing on the profile either story says, the newer.
    expect(await drafted(PERSON)).toBe('writing');
  });

  it('tells a story beside their others that fit and the form’s other drafts, as the bank has them then', async () => {
    const story = (id: string, createdAt: number, more: Record<string, unknown> = {}) =>
      BankEntry.parse({
        ...STORY,
        id,
        createdAt,
        updatedAt: createdAt,
        questionKinds: ['a-time-when'],
        words: `I did ${id} on the night ferry.`,
        ...more,
      });
    const bank = [story('spare', 1), story('hidden', 2), story('second', 3), story('first', 4)];
    const form = [
      field('e5', 'Tell us about a time you had to adapt quickly.', { kind: 'longText' }),
      field('e6', 'Tell us about a time you solved a problem for a passenger.', {
        kind: 'longText',
      }),
    ];
    const made = await looked((world) => {
      world.bank = bank;
    }, form);
    await made.app.writeDraft('e5');
    // One made private since the look comes as it is now, and the request leaves it out.
    made.world.bank = bank.map((one) => (one.id === 'hidden' ? { ...one, private: true } : one));
    await made.app.writeDraft('e6');

    const [one, other] = made.world.writings.map(({ answering }) => answering);
    const ids = (from: typeof one) => from?.shown?.stories?.map(({ id }) => id) ?? [];
    expect(one?.shown?.beside).toEqual([]);
    expect(ids(one)).toContain('spare');
    expect(ids(one)).toContain('hidden');
    // The other question's is told there.
    expect(ids(one)).not.toContain(other?.entry.id);
    expect(other?.shown?.beside).toEqual(['I swapped the ferry rota round.']);
    expect(ids(other)).not.toContain(one?.entry.id);
    expect(other?.shown?.stories?.find(({ id }) => id === 'hidden')?.private).toBe(true);
  });

  it('tells a story beside another’s words as they left them, and never one from a story made private since', async () => {
    const bank = [1, 2].map((at) =>
      BankEntry.parse({
        ...STORY,
        id: `story-${String(at)}`,
        createdAt: at,
        questionKinds: ['a-time-when'],
        words: `I did ${String(at)} on the night ferry.`,
      }),
    );
    const beside = async (
      leave: (made: Awaited<ReturnType<typeof looked>>) => unknown,
      isHidden = false,
    ) => {
      const made = await looked(
        (world) => {
          world.bank = bank;
        },
        [
          field('e5', 'Tell us about a time you had to adapt quickly.', { kind: 'longText' }),
          field('e6', 'Tell us about a time you solved a problem for a passenger.', {
            kind: 'longText',
          }),
        ],
      );
      await made.app.writeDraft('e5');
      await leave(made);
      await settled();
      const from = made.world.writings[0]?.answering.entry.id;
      made.world.bank = bank.map((one) => (one.id === from ? { ...one, private: isHidden } : one));
      await made.app.writeDraft('e6');
      expect(made.world.writings).toHaveLength(2);
      return made.world.writings[1]?.answering.shown?.beside;
    };
    expect(await beside(() => undefined)).toEqual(['I swapped the ferry rota round.']);
    expect(await beside(({ app }) => app.fillDraft('e5', 'I swapped it, and asked.'))).toEqual([
      'I swapped it, and asked.',
    ]);
    expect(await beside(({ app }) => app.fillDraft('e5', ' '))).toEqual([]);
    expect(await beside(() => undefined, true)).toEqual([]);
  });

  it('holds what’s in the form to the story it was filled in from, whatever its card is swapped to', async () => {
    const bank = [1, 2, 3].map((at) =>
      BankEntry.parse({
        ...STORY,
        id: `story-${String(at)}`,
        createdAt: at,
        questionKinds: ['a-time-when'],
        words: `I did ${String(at)} on the night ferry.`,
      }),
    );
    const shownAfter = async (since: (one: BankEntry) => readonly BankEntry[]) => {
      const made = await looked(
        (world) => {
          world.bank = bank;
        },
        [
          field('e5', 'Tell us about a time you had to adapt quickly.', { kind: 'longText' }),
          field('e6', 'Tell us about a time you solved a problem for a passenger.', {
            kind: 'longText',
          }),
        ],
      );
      await made.app.writeDraft('e5');
      await made.app.fillDraft('e5', 'I swapped it, and asked.');
      made.app.swapDraft('e5', 'I swapped it, and asked.');
      await made.app.writeDraft('e5');
      await settled();
      const [filledFrom, swappedTo] = made.world.writings.map(
        ({ answering }) => answering.entry.id,
      );
      expect(swappedTo).not.toBe(filledFrom);
      made.world.bank = bank.flatMap((one) => (one.id === filledFrom ? since(one) : [one]));
      await made.app.writeDraft('e6');
      const shown = made.world.writings[2]?.answering.shown;
      // One's said on the form already and the other's on its card: neither is one more of theirs.
      const others = shown?.stories?.map(({ id }) => id);
      expect(others).not.toContain(filledFrom);
      expect(others).not.toContain(swappedTo);
      return shown?.beside;
    };
    expect(await shownAfter((one) => [one])).toEqual(['I swapped it, and asked.']);
    expect(await shownAfter((one) => [{ ...one, private: true }])).toEqual([]);
    expect(await shownAfter(() => [])).toEqual([]);
  });

  it('writes it their way: how they write, from the profile in use and the bank as it is then', async () => {
    const form = FORM();
    const made = panel(form, WRITER());
    made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: form };
    made.world.bank = [STORY];
    made.world.heard = [];
    made.app.start();
    await settled();

    // A note of theirs, told since the look.
    made.world.bank = [STORY, NOTE];
    await made.app.writeDraft('e5');
    expect(made.world.writings[0]?.answering.voice).toEqual([
      'Short sentences, about 7 words each.',
      'Uses contractions, like “I’d” and “we’d”.',
      'British spelling, like “harbour” and “organised”.',
      'Everyday words, like “got” and “a bit”.',
      'Says “I” mostly, and “we” for the team.',
    ]);
    expect(made.world.writings[0]?.answering.polish).toBe('polish');
  });

  it('spells it as their resume does, counting its bullets', async () => {
    const form = FORM();
    const profile = Profile.parse({
      ...PERSON.profile,
      experience: [
        {
          id: 'j1',
          company: 'Harbour Ferries',
          title: 'Deckhand',
          highlights: ['Organised the winter refit of two ferries.'],
        },
      ],
    });
    const made = panel(form, { ...PERSON, profile });
    made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: form };
    made.world.bank = [STORY];
    made.world.heard = [];
    made.app.start();
    await settled();

    // Their story's "harbour" alone is too little to tell; the resume's "organised" makes two.
    await made.app.writeDraft('e5');
    expect(made.world.writings[0]?.answering.voice).toEqual([
      'British spelling, like “harbour” and “organised”.',
    ]);
  });

  it('writes it as they chose in Settings, as Settings has it when the draft is written', async () => {
    const form = FORM();
    const made = panel(form, WRITER());
    made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: form };
    made.world.bank = [STORY, NOTE];
    made.world.heard = [];
    made.app.start();
    await settled();

    // Chosen since the look: short sentences as they write, American spelling against their
    // British, and kept close to how they said it.
    made.world.chosen = { sentences: 'short', spelling: 'american' };
    made.world.polish = 'close';
    await made.app.writeDraft('e5');
    expect(made.world.writings[0]?.answering).toMatchObject({
      voice: [
        'Short sentences, about 7 words each.',
        'Uses contractions, like “I’d” and “we’d”.',
        'American spelling.',
        'Everyday words, like “got” and “a bit”.',
        'Says “I” mostly, and “we” for the team.',
      ],
      polish: 'close',
    });
  });

  it('says it’s writing meanwhile, and is never written twice, a fresh look and a second ask too', async () => {
    const made = await looked((world) => {
      world.writingsHeld = [];
    });

    const writing = made.app.writeDraft('e5');
    void made.app.writeDraft('e5');
    expect(draftOf(made)?.state).toBe('writing');
    made.world.changed();
    await settled();
    expect(draftOf(made)?.state).toBe('writing');

    for (const go of made.world.writingsHeld ?? []) go();
    await writing;
    made.world.changed();
    await settled();
    await made.app.writeDraft('e5');
    expect(draftOf(made)?.state).toBe('written');
    expect(made.world.writings).toHaveLength(1);
  });

  it('comes back with the rules the draft breaks, and is held to the field’s most characters', async () => {
    const broken = [
      { rule: { kind: 'most-words' as const, count: 150 }, why: '182 words, over 150' },
    ];
    const made = await looked(
      (world) => {
        world.written = { ok: true, words: 'I swapped the ferry rota round.', broken };
      },
      FORM({ limits: { maxLength: 800 } }),
    );

    await made.app.writeDraft('e5');
    expect(made.world.writings[0]?.answering.maxLength).toBe(800);
    expect(draftOf(made)?.broken).toEqual(broken);
  });

  it('is held to a rule the hint under the question sets', async () => {
    const made = await looked(() => undefined, FORM({ hint: 'Limit your answer to 150 words.' }));
    await made.app.writeDraft('e5');
    expect(made.world.writings[0]?.answering.hint).toBe('Limit your answer to 150 words.');
  });

  it('offers the story as they told it where the request fails, or code doesn’t take the draft', async () => {
    const failed = await looked((world) => {
      world.written = 'fails';
    });
    await failed.app.writeDraft('e5');
    expect(draftOf(failed)).toMatchObject({ state: 'own', words: TOLD });

    const refused = await looked((world) => {
      world.written = { ok: false, why: 'only a letter' };
    });
    await refused.app.writeDraft('e5');
    expect(draftOf(refused)).toMatchObject({ state: 'own', words: TOLD });
  });

  it('offers their own words without an AI, asking nothing, and nothing for an entry of taps alone', async () => {
    const made = await looked((world) => {
      world.heard = undefined;
    });
    expect(draftOf(made)).toMatchObject({ state: 'own', words: TOLD });
    await made.app.writeDraft('e5');
    expect(made.world.writings).toEqual([]);

    const taps = await looked(
      (world) => {
        world.heard = undefined;
        world.bank = [
          BankEntry.parse({
            ...STORY,
            shelf: 'how-i-work',
            words: '',
            taps: ['A written plan'],
            questionKinds: ['how-you-work'],
          }),
        ];
      },
      [field('e5', 'What’s your working style?', { kind: 'longText', required: true })],
    );
    expect(application(taps.app.seen()).drafts).toEqual([]);
  });

  it('says how a story ended after their own words, where they tapped it, and nothing else tapped', async () => {
    const ENDED = BankEntry.parse({ ...STORY, taps: ['Shipped on time'] });
    const without = await looked((world) => {
      world.heard = undefined;
      world.bank = [ENDED];
    });
    expect(draftOf(without)).toMatchObject({ state: 'own', words: `${TOLD} It shipped on time.` });

    const failed = await looked((world) => {
      world.bank = [ENDED];
      world.written = 'fails';
    });
    await failed.app.writeDraft('e5');
    expect(draftOf(failed)).toMatchObject({ state: 'own', words: `${TOLD} It shipped on time.` });

    const other = await looked((world) => {
      world.heard = undefined;
      world.bank = [BankEntry.parse({ ...STORY, taps: ['A written plan'] })];
    });
    expect(draftOf(other)).toMatchObject({ state: 'own', words: TOLD });

    const unstopped = await looked((world) => {
      world.heard = undefined;
      world.bank = [
        BankEntry.parse({
          ...STORY,
          words: 'We sailed late, but every crossing ran',
          taps: ['Late but better'],
        }),
      ];
    });
    expect(draftOf(unstopped)?.words).toBe(
      'We sailed late, but every crossing ran. It was late, but better.',
    );
  });

  it('drafts only a box of several lines, as a one-line box takes a few words, not a story', async () => {
    const made = await looked(undefined, [
      field('e5', DISAGREED, { kind: 'text', required: true }),
    ]);
    expect(application(made.app.seen()).drafts).toEqual([]);
  });

  it('lets the request go when its card is skipped, and the story as told is its draft after', async () => {
    // Whether nothing comes back, or a draft does: a rewrite let go is mended.
    for (const late of [false, true]) {
      const made = await looked((world) => {
        world.writingsHeld = [];
        world.writtenLate = late;
      });

      const writing = made.app.writeDraft('e5');
      // Once the request is on its way.
      await settled();
      expect(made.world.writings).toHaveLength(1);
      made.app.skip('e5');
      for (const go of made.world.writingsHeld ?? []) go();
      await writing;

      expect(made.world.writings[0]?.signal.aborted).toBe(true);
      expect(draftOf(made)).toMatchObject({ state: 'own', words: TOLD });
      await made.app.writeDraft('e5');
      expect(made.world.writings).toHaveLength(1);
    }
  });

  it('is written from the story as the bank has it then, and sends nothing made private since', async () => {
    const changed = await looked();
    changed.world.bank = [BankEntry.parse({ ...STORY, words: `${TOLD} We sailed on time.` })];
    await changed.app.writeDraft('e5');
    expect(changed.world.writings[0]?.answering.entry.words).toBe(`${TOLD} We sailed on time.`);

    const hidden = await looked();
    hidden.world.bank = [BankEntry.parse({ ...STORY, private: true })];
    await hidden.app.writeDraft('e5');
    expect(hidden.world.writings).toEqual([]);
    expect(draftOf(hidden)).toMatchObject({ state: 'own', words: TOLD });

    // Deleted since: no draft, and the card asks with an empty box, as before.
    const deleted = await looked();
    deleted.world.bank = [];
    await deleted.app.writeDraft('e5');
    expect(deleted.world.writings).toEqual([]);
    expect(application(deleted.app.seen()).drafts).toEqual([]);
  });

  it('sends nothing where the bank can’t be read just then, and offers the story as the look read it', async () => {
    const made = await looked();
    made.world.bank = 'unreadable';
    await made.app.writeDraft('e5');
    expect(made.world.writings).toEqual([]);
    expect(draftOf(made)).toMatchObject({ state: 'own', words: TOLD });
  });

  it('sends nothing for a card skipped before its request goes', async () => {
    const made = await looked();
    const writing = made.app.writeDraft('e5');
    made.app.skip('e5');
    await writing;
    expect(made.world.writings).toEqual([]);
    expect(draftOf(made)).toMatchObject({ state: 'own', words: TOLD });
  });

  it('changes nothing on another tab when written there, and is waiting on coming back', async () => {
    const made = await looked((world) => {
      world.writingsHeld = [];
    });
    const here = made.world.beside;
    const writing = made.app.writeDraft('e5');

    // A tab away, to another application asking the same question.
    made.world.beside = { ...here, tabId: 9 };
    made.world.changed();
    await settled();
    expect(draftOf(made)?.state).toBe('waiting');
    for (const go of made.world.writingsHeld ?? []) go();
    await writing;
    expect(draftOf(made)?.state).toBe('waiting');

    made.world.beside = here;
    made.world.changed();
    await settled();
    expect(draftOf(made)).toMatchObject({
      state: 'written',
      words: 'I swapped the ferry rota round.',
    });
  });

  it('fills in a draft as they left it, offering to keep only what they typed of it', async () => {
    // A draft with a figure in it: only what they typed is theirs to keep as a new story.
    const words = 'I trained 3 deckhands that winter.';
    const kept = await looked((world) => {
      world.written = { ok: true, words, broken: [] };
    });
    await kept.app.fill();
    await kept.app.writeDraft('e5');
    await kept.app.fillDraft('e5', words);
    expect(kept.fields.find(({ id }) => id === 'e5')?.value).toBe(words);
    expect(application(kept.app.seen()).storyOffer).toBeNull();

    const changed = await looked((world) => {
      world.written = { ok: true, words, broken: [] };
    });
    await changed.app.fill();
    await changed.app.writeDraft('e5');
    await changed.app.fillDraft('e5', `${words} I mentored two juniors on the night watch.`);
    expect(application(changed.app.seen()).storyOffer).toEqual({
      facts: ['I mentored two juniors on the night watch'],
      source: 'edited-draft',
      state: 'offered',
    });
  });
});
