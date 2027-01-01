import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { AT, TITLE, application, field, opened, panel, settled } from './application-world';
import { cardNow, cardsFor } from './cards';

/* The side panel asking what a form leaves for the person, a card a question. */

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const YES = choice('Yes');
const NO = choice('No');
const SPONSORSHIP = 'Will you now or in the future require visa sponsorship?';
const HEARD = 'How did you hear about this job?';
const WATER = 'What draws you to working on the water?';

/** A form the profile fills two fields of, leaving three questions for the person. */
const ASKED = (): Field[] => [
  field('e1', 'First name'),
  field('e2', 'Email', { kind: 'email' }),
  field('e3', SPONSORSHIP, { kind: 'choice', options: [YES, NO] }),
  field('e4', HEARD, { kind: 'select', options: [choice('A friend'), choice('A job board')] }),
  field('e5', WATER, { kind: 'longText' }),
];

/** The panel once a run has filled what the profile answers. */
async function filled(fields: Field[] = ASKED()) {
  const made = await opened(fields);
  await made.app.fill();
  return made;
}

/** The question the panel's card asks now, if there is one. */
const asking = (app: Awaited<ReturnType<typeof filled>>['app']) => {
  const { steps, aside } = application(app.seen());
  return cardNow(steps, aside)?.question;
};

describe('a card answered in the side panel', () => {
  it('puts the choice pressed into its field, says so in the log, and asks the next', async () => {
    const { app, world, fields } = await filled();
    expect(application(app.seen()).run).toMatchObject({ filled: 2, total: 5, yours: 3 });
    expect(asking(app)).toBe(SPONSORSHIP);

    await app.answer('e3', NO);

    expect(world.fills.at(-1)).toBe('e3');
    expect(fields.find(({ id }) => id === 'e3')?.value).toBe('No');
    const seen = application(app.seen());
    expect(seen.run).toEqual({ state: 'filled', filled: 3, total: 5, yours: 2 });
    expect(seen.filled.at(-1)).toEqual({
      topic: 'visa-sponsorship',
      from: 'person',
      asked: SPONSORSHIP,
      at: AT,
    });
    expect(seen).toMatchObject({ aside: [], said: null });
    expect(asking(app)).toBe(HEARD);
  });

  it('puts their words in as the field takes them, and nothing for words it can’t take', async () => {
    const { app, world, fields } = await filled();
    const before = world.fills.length;

    await app.answer('e5', '   ');
    expect(world.fills).toHaveLength(before);

    await app.answer('e5', ' The tides, mostly. ');
    expect(fields.find(({ id }) => id === 'e5')?.value).toBe('The tides, mostly.');
    expect(application(app.seen()).run).toMatchObject({ filled: 3, yours: 2 });
  });

  it('answers where there was nothing fillfree could fill itself', async () => {
    const { app } = await opened([
      field('e1', SPONSORSHIP, { kind: 'choice', options: [YES, NO] }),
    ]);
    expect(application(app.seen()).run).toEqual({ state: 'nothing', yours: 1 });

    await app.answer('e1', YES);

    expect(application(app.seen()).run).toEqual({ state: 'filled', filled: 1, total: 1, yours: 0 });
    expect(asking(app)).toBeUndefined();
  });

  it.each(['refuses', 'forgets'] as const)(
    'sets a question aside when the page %s its answer, says which, and asks the next',
    async (how) => {
      const { app, world } = await filled();
      world[how] = ['e3'];

      await app.answer('e3', NO);

      const seen = application(app.seen());
      expect(seen).toMatchObject({ aside: ['e3'], said: { id: 'e3', what: 'refused' } });
      // Nothing more is counted as filled, and it's still the person's.
      expect(seen.run).toEqual({ state: 'filled', filled: 2, total: 5, yours: 3 });
      expect(seen.filled).toHaveLength(2);
      expect(asking(app)).toBe(HEARD);

      // The next answer that goes in ends the notice; the question stays aside.
      await app.answer('e4', choice('A friend'));
      expect(application(app.seen())).toMatchObject({ aside: ['e3'], said: null });
    },
  );

  it('reads the form again after an answer: what it brings up is asked, and what was answered on the page isn’t', async () => {
    const { app, world, fields } = await filled();
    world.beforeFill = (id) => {
      if (id !== 'e3') return;
      // Saying yes brings up a question that wasn't there, and meanwhile they answered one by hand.
      fields.splice(3, 0, field('e6', 'Which visa will you need?'));
      const heard = fields.find((each) => each.id === 'e4');
      if (heard === undefined) return;
      // As a page holds a choice made in a list: that option chosen.
      heard.options = heard.options.map((each) => ({ ...each, chosen: each.label === 'A friend' }));
      heard.value = 'A friend';
    };

    await app.answer('e3', YES);

    expect(application(app.seen()).run).toEqual({ state: 'filled', filled: 3, total: 6, yours: 2 });
    expect(asking(app)).toBe('Which visa will you need?');
  });

  it('takes no answer before a run, while one is on, or for a field that isn’t there', async () => {
    const { app, world } = await opened(ASKED());

    await app.answer('e3', NO);
    expect(world.fills).toEqual([]);

    const run = app.fill();
    await app.answer('e3', NO);
    await run;
    expect(world.fills).toEqual(['e1', 'e2']);

    await app.answer('e9', NO);
    expect(world.fills).toEqual(['e1', 'e2']);
  });

  it('when the page goes from under an answer, looks at what’s there now', async () => {
    const { app, world } = await filled();
    const looks = world.looks;
    world.gone = true;
    world.beside = { is: 'elsewhere' };

    await app.answer('e3', NO);

    expect(app.seen()).toEqual({ is: 'elsewhere' });
    expect(world.looks).toBe(looks + 1);
  });
});

describe('an answer given on a card, kept for the next form', () => {
  it('keeps each answer that goes in, under its question, in the person’s own words', async () => {
    const { app, world } = await filled();

    await app.answer('e3', NO);
    await app.answer('e5', '  The tides, mostly. ');

    expect(world.keptAnswers).toEqual([
      [SPONSORSHIP, 'No'],
      [WATER, 'The tides, mostly.'],
    ]);
  });

  it('keeps each in its application’s record too, noting the entry that keeps it', async () => {
    const fields = ASKED();
    const { app, world } = panel(fields);
    const address = 'https://jobs.example.com/practice-studio/apply/3';
    world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields, address };
    app.start();
    await settled();
    await app.fill();

    await app.answer('e3', NO);
    await app.answer('e5', '  The tides, mostly. ');

    // The entry that keeps each names the application (SPEC 4.14), as a draft's does.
    const at = { address, title: TITLE };
    expect(world.answersKept).toEqual([
      { application: at, answered: { question: SPONSORSHIP, answer: 'No' }, from: 'answer-1' },
      {
        application: at,
        answered: { question: WATER, answer: 'The tides, mostly.' },
        from: 'answer-2',
      },
    ]);
  });

  it('marks where it names the company the form is for, as they wrote it', async () => {
    const fields = ASKED();
    const made = panel(fields);
    const address = 'https://jobs.lever.co/harbour-ferries/abc/apply';
    made.world.beside = {
      is: 'application',
      tabId: 7,
      frame: 'board',
      title: 'Deckhand',
      fields,
      address,
    };
    made.world.companies[address] = {
      name: 'Harbour Ferries Ltd',
      names: ['Harbour Ferries Ltd', 'harbour-ferries'],
    };
    made.app.start();
    await settled();
    await made.app.fill();

    await made.app.answer('e5', 'Harbour-Ferries runs the crossing I grew up on.');
    await made.app.answer('e3', NO);

    expect(made.world.keptAnswers.map(([question]) => question)).toEqual([WATER, SPONSORSHIP]);
    expect(made.world.marked).toEqual(['Harbour-Ferries', null]);
  });

  it('marks none where the company the form is for isn’t known', async () => {
    const { app, world } = await filled();
    await app.answer('e5', 'Harbour Ferries runs the crossing I grew up on.');
    expect(world.marked).toEqual([null]);
  });

  it('keeps nothing of an answer the page didn’t take, or of a question skipped', async () => {
    const { app, world } = await filled();
    world.refuses = ['e3'];

    await app.answer('e3', NO);
    app.skip('e4');

    expect(world.keptAnswers).toEqual([]);
  });

  it('keeps nothing of an answer the page said it took and the form doesn’t hold', async () => {
    const { app, world } = await filled();
    world.forgets = ['e3'];

    await app.answer('e3', NO);

    expect(application(app.seen())).toMatchObject({
      aside: ['e3'],
      said: { id: 'e3', what: 'refused' },
    });
    expect(world.keptAnswers).toEqual([]);
  });

  it('keeps nothing under words that aren’t one question’s alone: none, or two fields’', async () => {
    const { app, world, fields } = await filled([
      field('e1', 'First name'),
      field('e2', ''),
      field('e3', 'Line 2', { group: 'Home address' }),
      field('e4', 'Line 2', { group: 'Mailing address' }),
      field('e5', WATER, { kind: 'longText' }),
    ]);

    await app.answer('e2', 'Thursdays');
    await app.answer('e3', 'Flat 4');
    await app.answer('e5', 'The tides.');

    // Each is in the form, and only the one told by its own words is kept.
    expect(fields.map(({ value }) => value)).toEqual([
      'Linnea',
      'Thursdays',
      'Flat 4',
      '',
      'The tides.',
    ]);
    expect(world.keptAnswers).toEqual([[WATER, 'The tides.']]);
  });

  it('keeps nothing of such an answer changed, and its card gone back to doesn’t say it does', async () => {
    const { app, world, fields } = await filled([
      field('e1', 'First name'),
      field('e2', 'Line 2', { group: 'Home address' }),
      field('e3', 'Line 2', { group: 'Mailing address' }),
    ]);
    await app.answer('e2', 'Flat 4');
    app.change();

    const { changing, steps, resumeKept } = application(app.seen());
    const again = changing === null ? [] : cardsFor([changing.step], { resumeKept, form: steps });
    expect(again.map(({ question, why }) => [question, why.includes('saved')])).toEqual([
      ['Line 2', false],
    ]);

    await app.answer('e2', 'Flat 5');

    expect(fields.find(({ id }) => id === 'e2')?.value).toBe('Flat 5');
    expect(world.keptAnswers).toEqual([]);
  });

  it('puts the answer in the form though it can’t be kept, and says it wasn’t', async () => {
    const { app, world, fields } = await filled();
    world.cannotKeep = true;

    await app.answer('e3', NO);

    expect(fields.find(({ id }) => id === 'e3')?.value).toBe('No');
    expect(application(app.seen())).toMatchObject({
      said: { id: 'e3', what: 'unkept' },
      aside: [],
    });
    expect(asking(app)).toBe(HEARD);
  });

  it('notes no entry in the application’s record where the answer couldn’t be kept', async () => {
    const fields = ASKED();
    const { app, world } = panel(fields);
    const address = 'https://jobs.example.com/practice-studio/apply/3';
    world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields, address };
    world.cannotKeep = true;
    app.start();
    await settled();
    await app.fill();

    await app.answer('e3', NO);

    expect(fields.find(({ id }) => id === 'e3')?.value).toBe('No');
    expect(world.answersKept).toEqual([]);
  });

  it('keeps the new answer when one is gone back to and changed', async () => {
    const { app, world } = await filled();
    await app.answer('e3', NO);
    app.change();

    await app.answer('e3', YES);

    expect(world.keptAnswers).toEqual([
      [SPONSORSHIP, 'No'],
      [SPONSORSHIP, 'Yes'],
    ]);
  });
});

describe('a card skipped in the side panel', () => {
  it('sets its question aside, once, and asks the next; asking again brings every one back', async () => {
    const { app } = await filled();

    app.skip('e3');
    app.skip('e3');
    expect(application(app.seen())).toMatchObject({ aside: ['e3'], skipped: ['e3'] });
    expect(asking(app)).toBe(HEARD);
    // Still the person's: only where it's answered has changed.
    expect(application(app.seen()).run).toMatchObject({ yours: 3 });

    app.skip('e4');
    app.skip('e5');
    expect(asking(app)).toBeUndefined();

    app.askAgain();
    expect(application(app.seen())).toMatchObject({ aside: [], skipped: [] });
    expect(asking(app)).toBe(SPONSORSHIP);
  });

  it('ends the notice of a refused answer', async () => {
    const { app, world } = await filled();
    world.refuses = ['e3'];
    await app.answer('e3', NO);

    app.skip('e4');

    // The one the page wouldn't take is set aside for the page, and never skipped.
    expect(application(app.seen())).toMatchObject({
      aside: ['e3', 'e4'],
      skipped: ['e4'],
      said: null,
    });
  });

  it('sets nothing aside while a run is on, or off an application', async () => {
    const { app, world } = await opened(ASKED());
    const run = app.fill();
    app.skip('e3');
    await run;
    expect(application(app.seen()).aside).toEqual([]);

    world.beside = { is: 'elsewhere' };
    world.changed();
    await settled();
    app.skip('e3');
    app.askAgain();
    expect(app.seen()).toEqual({ is: 'elsewhere' });
  });

  it('starts with nothing set aside each time the page is looked at', async () => {
    const { app } = await filled();
    app.skip('e3');

    await app.again();

    expect(application(app.seen())).toMatchObject({ aside: [], skipped: [], said: null });
  });
});

describe('a card for a list that shows its choices only once it’s opened', () => {
  const PORT = 'Which port are you nearest?';
  const BOAT = 'Which boat do you know best?';
  const DOVER = choice('Dover');
  /** A form the profile fills one field of, with two shut lists and a box for words. */
  const LISTS = (): Field[] => [
    field('e1', 'First name'),
    field('e2', PORT, { kind: 'combobox' }),
    field('e3', BOAT, { kind: 'combobox' }),
    field('e4', WATER, { kind: 'longText' }),
  ];
  const ask = (app: Awaited<ReturnType<typeof filled>>['app']) => {
    const { steps, aside } = application(app.seen());
    return cardNow(steps, aside)?.ask;
  };

  it('after a run, opens the list the next card asks of, and the card offers its choices', async () => {
    const made = await opened(LISTS());
    made.world.lists = { e2: [DOVER, choice('Hull')], e3: [choice('A tug')] };

    await made.app.fill();

    // Only the list about to be asked: the one after it is opened when its turn comes.
    expect(made.world.opened).toEqual(['e2']);
    expect(asking(made.app)).toBe(PORT);
    expect(ask(made.app)).toEqual({ with: 'buttons', choices: [DOVER, choice('Hull')] });
    expect(application(made.app.seen())).toMatchObject({ opening: null, said: null, aside: [] });
  });

  it('puts the choice pressed into the list, and keeps what opening showed through the reads after', async () => {
    const made = await opened(LISTS());
    made.world.lists = { e2: [DOVER, choice('Hull')], e3: [choice('A tug')] };
    await made.app.fill();

    made.app.skip('e2');
    await settled();
    expect(asking(made.app)).toBe(BOAT);
    await made.app.answer('e3', choice('A tug'));

    expect(made.fields.find(({ id }) => id === 'e3')?.value).toBe('A tug');
    // Each list was opened once, and the one skipped still has its choices when asked again.
    expect(made.world.opened).toEqual(['e2', 'e3']);
    made.app.askAgain();
    await settled();
    expect(ask(made.app)).toEqual({ with: 'buttons', choices: [DOVER, choice('Hull')] });
    expect(made.world.opened).toEqual(['e2', 'e3']);
  });

  it('says which list it’s opening while it does', async () => {
    const made = await opened(LISTS());
    const shown: (string | null)[] = [];
    made.app.subscribe(() => {
      const seen = made.app.seen();
      if (seen.is === 'application') shown.push(seen.opening);
    });
    made.world.lists = { e2: [DOVER] };

    await made.app.fill();

    expect(shown).toContain('e2');
    expect(shown.at(-1)).toBeNull();
  });

  it('sets aside a list that gives nothing and opens the next, and asked again it’s tried again', async () => {
    const made = await opened(LISTS());
    // On a page that can't search such a box: one that can asks it as a search
    // (`application.search.test.ts`).
    made.world.canLookUp = false;
    made.world.lists = { e3: [choice('A tug')] };

    await made.app.fill();

    expect(made.world.opened).toEqual(['e2', 'e3']);
    // Quietly: it was opened ahead of its card, which the person never saw.
    expect(application(made.app.seen())).toMatchObject({
      aside: ['e2'],
      said: null,
      opening: null,
    });
    expect(asking(made.app)).toBe(BOAT);

    // Asked again, it's tried again.
    made.world.lists = { e2: [DOVER], e3: [choice('A tug')] };
    made.app.askAgain();
    await settled();
    expect(made.world.opened).toEqual(['e2', 'e3', 'e2']);
    expect(asking(made.app)).toBe(PORT);
    expect(ask(made.app)).toEqual({ with: 'buttons', choices: [DOVER] });
  });

  it('opens nothing on a page until the person has pressed something there', async () => {
    // Nothing here for fillfree to fill, so no run: the panel has only read the page.
    const made = await opened([
      field('e2', PORT, { kind: 'combobox' }),
      field('e3', BOAT, { kind: 'combobox' }),
    ]);
    made.world.lists = { e2: [DOVER], e3: [choice('A tug')] };
    await settled();

    expect(made.world.opened).toEqual([]);
    expect(ask(made.app)).toEqual({ with: 'opening' });

    // They ask to see the choices of one that gives none, on a page that can't search it: it's
    // said, and kept through the next list's opening, until they answer or skip.
    made.world.canLookUp = false;
    made.world.lists = { e3: [choice('A tug')] };
    await made.app.open('e2');
    expect(application(made.app.seen())).toMatchObject({
      aside: ['e2'],
      said: { id: 'e2', what: 'unread' },
    });
    expect(made.world.opened).toEqual(['e2', 'e3']);
    await made.app.again();
    made.world.lists = { e2: [DOVER], e3: [choice('A tug')] };
    made.world.opened = [];

    // They ask to see its choices: it's opened, and from then on so is each list in its turn.
    await made.app.open('e2');
    expect(made.world.opened).toEqual(['e2']);
    expect(ask(made.app)).toEqual({ with: 'buttons', choices: [DOVER] });
    await made.app.answer('e2', DOVER);
    expect(made.world.opened).toEqual(['e2', 'e3']);
    expect(asking(made.app)).toBe(BOAT);
  });

  it('opens no list before a run has done what it can, or while one is on', async () => {
    const made = await opened(LISTS());
    made.world.lists = { e2: [DOVER] };

    await made.app.open('e2');
    expect(made.world.opened).toEqual([]);

    const run = made.app.fill();
    await made.app.open('e2');
    expect(made.world.opened).toEqual([]);
    await run;
  });

  it('starts over with nothing opened and nothing begun at each new look', async () => {
    const made = await opened([field('e2', PORT, { kind: 'combobox' })]);
    made.world.lists = { e2: [DOVER] };
    await made.app.open('e2');
    expect(ask(made.app)?.with).toBe('buttons');

    await made.app.again();

    expect(ask(made.app)).toEqual({ with: 'opening' });
    expect(made.world.opened).toEqual(['e2']);
  });

  it('when the page goes from under an opening, looks at what’s there now', async () => {
    const made = await opened([field('e2', PORT, { kind: 'combobox' })]);
    made.world.gone = true;
    made.world.beside = { is: 'elsewhere' };

    await made.app.open('e2');

    expect(made.app.seen()).toEqual({ is: 'elsewhere' });
  });
});
