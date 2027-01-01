import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Answers } from '../../engine/plan';
import type { DraftChange } from '../../writing/draft-change';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import type { Sorted } from '../../questions/sort';
import { application, field, panel, PERSON, settled, TITLE } from './application-world';
import { cardNow } from './cards';
import { NOT_REALLY } from './how-you-work';

/*
 * A question whose wording doesn't say its kind, sorted by their AI once, for the application's
 * capture card (SPEC 4.14: "Only unclear ones go to the model, in the same request that suggests
 * tap options for them"; DESIGN 6, "A question whose wording doesn't say its kind").
 */

const UNCLEAR = 'What will the crossing crew learn from you?';
const PRIORITISE = 'How do you prioritise when everything is urgent?';
const ADDRESS = 'https://jobs.example/harbourline/deck-officer';
const MOMENTS = ['A crossing in bad weather', 'A new deckhand’s first week'];
const USES = ['Planning a route', 'Keeping watch in fog'];
const STORY: Sorted = { kind: 'a-time-when', asked: true, taps: MOMENTS };
const HOW: Sorted = { kind: 'how-you-work', asked: true, taps: USES };

/** A note of theirs on how they work, which a how-you-work question is drafted from. */
const NOTE = BankEntry.parse({
  id: 'how-1',
  createdAt: 2,
  updatedAt: 2,
  shelf: 'how-i-work',
  profileId: 'p1',
  words: 'I write the crossing plan down and talk the new crew through it before we sail.',
});

/** A form asking one question its wording doesn't say the kind of, and more after it. */
const asking = (question: string, ...more: Field[]) => [
  field('e1', 'First name'),
  field('e5', question, { kind: 'longText', required: true }),
  ...more,
];
const form = (...more: Field[]) => asking(UNCLEAR, ...more);

/**
 * The panel beside a form at its posting, with an AI, as the test sets what it says of `question`;
 * looked at.
 */
async function looked(
  fields: Field[],
  said: Sorted | 'fails' | undefined,
  {
    ai = true,
    held = false,
    question = UNCLEAR,
    answers = PERSON,
    bank = [],
    before = () => undefined,
  }: {
    ai?: boolean;
    held?: boolean;
    question?: string;
    answers?: Answers;
    bank?: BankEntry[];
    before?: (world: ReturnType<typeof panel>['world']) => void;
  } = {},
) {
  const made = panel(fields, answers);
  made.world.bank = bank;
  before(made.world);
  const { beside } = made.world;
  if (beside.is === 'application') made.world.beside = { ...beside, address: ADDRESS };
  if (ai) made.world.hasAi = true;
  if (said !== undefined) made.world.sorts[question] = said;
  if (held) made.world.sortsHeld = [];
  made.app.start();
  await settled();
  return made;
}

describe('a question whose wording doesn’t say its kind', () => {
  it('is sorted by their AI once, for the application, and gets the card of its kind', async () => {
    const { app, world } = await looked(form(), STORY);
    await settled();

    expect(world.sortsAsked).toEqual([UNCLEAR]);
    expect(world.askedFor).toEqual([['sort', { address: ADDRESS, title: TITLE }]]);
    expect(application(app.seen()).story).toMatchObject({ id: 'e5', question: UNCLEAR });
  });

  it('gets a tap card where their AI says it asks how they work', async () => {
    const { app } = await looked(form(), HOW);
    await settled();

    const seen = application(app.seen());
    expect(seen.story).toBeNull();
    expect(seen.tap).toMatchObject({ id: 'e5', kind: 'how-you-work' });
  });

  it('offers their AI’s taps as the story card’s sparks, where the question is on no theme', async () => {
    const question = 'What will you bring to the crossings?';
    const { app } = await looked(asking(question), STORY, { question });
    await settled();

    expect(application(app.seen()).story).toMatchObject({ id: 'e5', sparks: MOMENTS });
  });

  it('offers their AI’s taps as what a tool on the resume is used for', async () => {
    const question = 'What will you use the Chart plotter for on the night crossing?';
    const answers: Answers = {
      ...PERSON,
      profile: Profile.parse({ ...PERSON.profile, skills: [{ id: 'k1', name: 'Chart plotter' }] }),
    };
    const { app } = await looked(asking(question), HOW, { question, answers });
    await settled();

    const tap = application(app.seen()).tap;
    expect(tap?.asks.find(({ id }) => id === 'for')?.choices.map(({ words }) => words)).toEqual([
      ...USES,
      NOT_REALLY,
    ]);
  });

  it('is drafted on its own card where the bank covers the kind their AI says', async () => {
    const { app } = await looked(form(), HOW, { bank: [NOTE] });
    await settled();

    const seen = application(app.seen());
    expect(seen.tap).toBeNull();
    expect(seen.drafts.find(({ id }) => id === 'e5')?.from).toMatchObject({
      id: 'how-1',
      shelf: 'how-i-work',
    });
  });

  it('is drafted from a story where their AI says it asks for one and the bank has one', async () => {
    const question = 'What will you bring to the crossings?';
    const told = BankEntry.parse({
      id: 'story-3',
      createdAt: 3,
      updatedAt: 3,
      shelf: 'stories',
      profileId: null,
      label: 'Swapped the ferry rota',
      where: { kind: 'job', name: 'Harbour Ferries' },
      words: 'The ferry rota left the harbour short, so I swapped the shifts round.',
      questionKinds: ['a-time-when'],
    });
    const { app } = await looked(asking(question), STORY, { question, bank: [told] });
    await settled();

    const seen = application(app.seen());
    expect(seen.story).toBeNull();
    expect(seen.drafts.find(({ id }) => id === 'e5')?.from).toMatchObject({ id: 'story-3' });
  });

  it('is taught by their changes, and teaches, as a question sorted from its wording is', async () => {
    const question = 'What will you bring to the crossings?';
    const earlier: DraftChange = {
      id: 'change-0',
      createdAt: 1,
      updatedAt: 1,
      profileId: 'p1',
      entryId: 'how-1',
      question: 'How do you plan a crossing?',
      kind: 'how-you-work',
      theme: null,
      drafted: 'I plan each crossing carefully.',
      filled: 'I plan each crossing with the mate the night before.',
    };
    const { app, world } = await looked(asking(question), HOW, {
      question,
      bank: [NOTE],
      before: (each) => {
        each.changes = [earlier];
      },
    });
    await settled();
    await app.writeDraft('e5');

    expect(world.writings[0]?.answering.changes).toEqual([
      { drafted: earlier.drafted, filled: earlier.filled },
    ]);
    expect(world.openingsKinds).toEqual(['how-you-work']);

    await app.fillDraft('e5', 'I talk the new crew through the plan before we sail.');
    await settled();
    expect(world.changes).toMatchObject([{ question, kind: 'how-you-work', theme: null }, earlier]);
  });

  it('keeps their change to the story card’s draft as a story’s', async () => {
    const question = 'What will you bring to the crossings?';
    const { app, world } = await looked(asking(question), STORY, {
      question,
      before: (each) => {
        each.storiesInBank = true;
      },
    });
    await settled();
    expect(application(app.seen()).story).toMatchObject({ id: 'e5' });

    await app.keepStory({ spark: MOMENTS[0] ?? '', words: 'The ferry rota left us short.' });
    await app.closeStory();
    await app.writeDraft('e5');
    await app.fillDraft('e5', 'The rota left us short, so I swapped the shifts myself.');
    await settled();
    expect(world.changes).toMatchObject([{ question, kind: 'a-time-when', theme: null }]);
  });

  it('is never drafted where their AI says it’s sensitive, whatever the bank holds', async () => {
    const { app, world } = await looked(
      form(),
      { kind: 'sensitive', asked: true, taps: [] },
      { bank: [NOTE] },
    );
    await settled();
    world.changed();
    await settled();

    expect(application(app.seen()).drafts).toEqual([]);
  });

  it('shows its own card meanwhile, and the capture card once it’s sorted', async () => {
    const { app, world } = await looked(form(), STORY, { held: true });

    expect(application(app.seen()).story).toBeNull();
    world.sortsHeld?.forEach((go) => {
      go();
    });
    await settled();
    await settled();
    expect(application(app.seen()).story).toMatchObject({ id: 'e5' });
  });

  it('keeps the question’s own card where it’s on screen when the sort comes', async () => {
    const { app, world } = await looked(form(), STORY, { held: true });
    await app.fill();
    const seen = application(app.seen());
    expect(cardNow(seen.steps, seen.aside)?.id).toBe('e5');

    world.sortsHeld?.forEach((go) => {
      go();
    });
    await settled();
    world.changed();
    await settled();
    expect(application(app.seen()).story).toBeNull();
    expect(world.sortsAsked).toEqual([UNCLEAR]);
  });

  it('gets its capture card in place where the sort comes after a run, its fills and status kept', async () => {
    const crossing = field('e3', 'Which crossing?', {
      kind: 'choice',
      required: true,
      options: ['North', 'South'].map((label) => ({ label, value: label, chosen: false })),
    });
    // The choice is asked first, so the question's own card isn't on screen as the sort comes.
    const { app, world, fields } = await looked(
      [
        field('e1', 'First name'),
        crossing,
        field('e5', UNCLEAR, { kind: 'longText', required: true }),
      ],
      STORY,
      { held: true },
    );
    await app.fill();
    const run = application(app.seen()).run;
    expect(run).toMatchObject({ state: 'filled', filled: 1 });
    expect(cardNow(application(app.seen()).steps, [])?.id).toBe('e3');

    world.sortsHeld?.forEach((go) => {
      go();
    });
    await settled();
    await settled();

    // A look would begin the form afresh: what the run put in, and its status, would be gone.
    expect(application(app.seen()).run).toEqual(run);
    expect(fields[0]?.value).not.toBe('');
    expect(application(app.seen()).story).toMatchObject({ id: 'e5' });
  });

  it('gets its capture card once a run is over where the sort comes while it fills the form', async () => {
    const crossing = field('e3', 'Which crossing?', {
      kind: 'choice',
      required: true,
      options: ['North', 'South'].map((label) => ({ label, value: label, chosen: false })),
    });
    const { app, world } = await looked(
      [
        field('e1', 'First name'),
        crossing,
        field('e5', UNCLEAR, { kind: 'longText', required: true }),
      ],
      STORY,
      { held: true },
    );
    world.beforeFill = (id) => {
      if (id === 'e1') {
        world.sortsHeld?.forEach((go) => {
          go();
        });
      }
    };

    await app.fill();
    await settled();

    expect(application(app.seen()).run).toMatchObject({ state: 'filled', filled: 1 });
    expect(application(app.seen()).story).toMatchObject({ id: 'e5' });
  });

  it('keeps a run that began and ended while the look its sort asked for was reading the page', async () => {
    const { app, world } = await looked(form(), STORY, { held: true });
    const reading = Promise.withResolvers<typeof world.beside>();
    world.pending.push(reading.promise);
    world.sortsHeld?.forEach((go) => {
      go();
    });
    await settled();
    await app.fill();
    reading.resolve(world.beside);
    await settled();
    await settled();

    const seen = application(app.seen());
    expect(seen.run).toMatchObject({ state: 'filled', filled: 1 });
    expect(seen.undoable).toBe(true);
    expect(seen.story).toMatchObject({ id: 'e5' });
  });

  it('keeps a sort for its application where another one’s card is on screen when it comes', async () => {
    const { app, world } = await looked(form(), STORY, { held: true });
    const first = world.beside;
    // Another application, whose card on screen has the same field's ID.
    world.beside = {
      is: 'application',
      tabId: 8,
      frame: 'board',
      title: 'Night Ferry Mate at Harbour Ferries',
      fields: [
        field('e1', 'First name'),
        field('e5', 'Anything else we should know?', { kind: 'longText' }),
      ],
    };
    world.changed();
    await settled();
    await app.fill();
    const other = application(app.seen());
    expect(cardNow(other.steps, other.aside)?.id).toBe('e5');

    world.sortsHeld?.forEach((go) => {
      go();
    });
    await settled();
    world.beside = first;
    world.changed();
    await settled();
    expect(application(app.seen()).story).toMatchObject({ id: 'e5', question: UNCLEAR });
  });

  it('is read where the application has its card on another question, and never takes it', async () => {
    const { app, world } = await looked(
      form(field('e6', PRIORITISE, { kind: 'longText', required: true })),
      STORY,
    );
    await settled();

    expect(world.sortsAsked).toEqual([UNCLEAR]);
    const seen = application(app.seen());
    expect(seen.tap).toMatchObject({ id: 'e6', question: PRIORITISE });
    expect(seen.story).toBeNull();
    // Its own card offers the way in for its kind, as it does for one its wording sorts.
    expect(seen.tellable).toEqual({ e5: 'story', e6: 'taps' });
  });

  it('never swaps a card on screen for one their AI sorted later', async () => {
    const { app, world, fields } = await looked(form(), STORY, { held: true });
    // A question with a card of its own comes onto the page while the sort is on its way.
    fields.push(field('e6', PRIORITISE, { kind: 'longText', required: true }));
    world.changed();
    await settled();
    expect(application(app.seen()).tap).toMatchObject({ id: 'e6' });

    world.sortsHeld?.forEach((go) => {
      go();
    });
    await settled();
    await settled();
    const seen = application(app.seen());
    expect(seen.tap).toMatchObject({ id: 'e6' });
    expect(seen.story).toBeNull();
  });

  it('has no card, and isn’t asked again, where the request fails', async () => {
    const { app, world } = await looked(form(), 'fails');
    await settled();
    world.changed();
    await settled();

    expect(world.sortsAsked).toEqual([UNCLEAR]);
    const seen = application(app.seen());
    expect([seen.story, seen.tap]).toEqual([null, null]);
  });

  it('has no card where their AI says it’s sensitive or a fact', async () => {
    for (const kind of ['sensitive', 'factual'] as const) {
      const { app } = await looked(form(), { kind, asked: true, taps: [] });
      await settled();

      const seen = application(app.seen());
      expect([seen.story, seen.tap]).toEqual([null, null]);
    }
  });

  it('isn’t sorted without an AI', async () => {
    const { app, world } = await looked(form(), STORY, { ai: false });
    await settled();

    expect(world.sortsAsked).toEqual([]);
    expect(application(app.seen()).ownTaps).toEqual({});
  });
});

/* DESIGN 6, "Taps on a question's own card": what a question's own card can offer to tap. */

const CHARTS = 'Which charting packages have you worked with?';
const KNOWN: Sorted = {
  kind: 'skill-check',
  asked: true,
  taps: ['Tidewater', 'Chart plotter', 'Kelpscript'],
  after: 'which charts you’ve used, and what for',
  more: 'What did you use them for?',
};
const PLOTTER: Answers = {
  ...PERSON,
  profile: Profile.parse({ ...PERSON.profile, skills: [{ id: 'k1', name: 'Chart plotter' }] }),
};
const READ = {
  is: 'read',
  onResume: ['Chart plotter'],
  others: ['Tidewater', 'Kelpscript'],
  after: 'which charts you’ve used, and what for',
  more: 'What did you use them for?',
};

describe('the taps for a question’s own card', () => {
  it('are read as the application is looked at, those the resume shows apart from the rest', async () => {
    const { app } = await looked(asking(CHARTS), KNOWN, { question: CHARTS, answers: PLOTTER });
    await settled();

    const seen = application(app.seen());
    expect(seen.ownTaps).toEqual({ e5: READ });
    expect([seen.story, seen.tap]).toEqual([null, null]);
  });

  it('come to the card on screen, which stays as it is', async () => {
    const { app, world } = await looked(asking(CHARTS), KNOWN, {
      question: CHARTS,
      answers: PLOTTER,
      held: true,
    });
    await app.fill();
    const before = application(app.seen());
    expect(cardNow(before.steps, before.aside)?.id).toBe('e5');
    expect(before.ownTaps).toEqual({ e5: { is: 'reading' } });

    world.sortsHeld?.forEach((go) => {
      go();
    });
    await settled();
    await settled();
    const after = application(app.seen());
    expect(after.ownTaps).toEqual({ e5: READ });
    expect(after.run).toEqual(before.run);
    expect(cardNow(after.steps, after.aside)?.id).toBe('e5');
  });

  it('give the card on screen its kind’s own way in, where it’s one of a capture card’s', async () => {
    const { app, world } = await looked(form(), STORY, { held: true });
    await app.fill();
    world.sortsHeld?.forEach((go) => {
      go();
    });
    await settled();

    const seen = application(app.seen());
    expect(seen.story).toBeNull();
    expect(seen.ownTaps).toEqual({});
    expect(seen.tellable).toEqual({ e5: 'story' });
  });

  it('are read for an optional question only as its card shows, and once', async () => {
    const { app, world } = await looked(
      [field('e1', 'First name'), field('e5', CHARTS, { kind: 'longText' })],
      KNOWN,
      { question: CHARTS, answers: PLOTTER },
    );
    await settled();
    expect(world.sortsAsked).toEqual([]);
    expect(application(app.seen()).ownTaps).toEqual({ e5: { is: 'unread' } });

    app.readCard('e5');
    app.readCard('e5');
    await settled();
    await settled();
    expect(world.sortsAsked).toEqual([CHARTS]);
    expect(application(app.seen()).ownTaps).toEqual({ e5: READ });
  });

  it('are read for a fact asked in a box of several lines, but not in a line', async () => {
    const question = 'Do you have experience with radar? Tell us about it.';
    const { app, world } = await looked(
      asking(question, field('e6', 'Are you based in Bergen?', { required: true })),
      { ...KNOWN, kind: 'factual' },
      { question, answers: PLOTTER },
    );
    await settled();

    expect(world.sortsAsked).toEqual([question]);
    expect(application(app.seen()).ownTaps).toEqual({ e5: READ });
  });

  it('are never read for where they found the job, or a question fillfree never guesses', async () => {
    const { app, world } = await looked(
      asking(
        'How did you hear about us?',
        field('e6', 'What are your salary expectations?', { kind: 'longText', required: true }),
      ),
      undefined,
    );
    await settled();

    expect(world.sortsAsked).toEqual([]);
    expect(application(app.seen()).ownTaps).toEqual({});
  });

  it('are none where nothing came, or none were given', async () => {
    for (const said of [
      'fails',
      { kind: 'sensitive', asked: true, taps: [] },
      { ...KNOWN, taps: [] },
    ] as const) {
      const { app, world } = await looked(asking(CHARTS), said, { question: CHARTS });
      await settled();
      expect(world.sortsAsked).toEqual([CHARTS]);
      expect(application(app.seen()).ownTaps).toEqual({});
    }
  });

  it('are never read for a question the last look has an earlier answer for', async () => {
    const { app, world } = await looked(
      [field('e1', 'First name'), field('e5', CHARTS, { kind: 'longText' })],
      KNOWN,
      { question: CHARTS },
    );
    expect(application(app.seen()).ownTaps).toEqual({ e5: { is: 'unread' } });

    world.earlier = [[CHARTS, 'Tidewater, for six years.']];
    world.changed();
    await settled();
    app.readCard('e5');
    await settled();
    expect(world.sortsAsked).toEqual([]);
  });

  it('are none for a question an earlier form’s answer is offered on', async () => {
    const { app, world } = await looked(asking(CHARTS), KNOWN, {
      question: CHARTS,
      before: (each) => {
        each.earlier = [[CHARTS, 'Tidewater, for six years.']];
      },
    });
    await settled();
    expect(world.sortsAsked).toEqual([]);
    expect(application(app.seen()).ownTaps).toEqual({});
  });
});
