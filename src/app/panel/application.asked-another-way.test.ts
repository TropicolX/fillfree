import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { application, field, panel, settled, TITLE } from './application-world';
import { cardNow } from './cards';

/*
 * An answer kept from an earlier form, offered on the card of a question asked here in other
 * words, where their AI matched the two (SPEC 4.2's saved answers "reused by autofill and Ask
 * AI"; DESIGN 7, "Earlier answers to a question asked another way").
 */

const NOW = 'What draws you to Coastal Crossings?';
const THEN = 'Why do you want to work at Harbour Ferries?';
const WORDS = 'Harbour Ferries runs the crossing I grew up on.';
const SWAPPED = 'Coastal Crossings runs the crossing I grew up on.';
const ADDRESS = 'https://jobs.lever.co/coastal-crossings/abc/apply';

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const FORM = (...more: Field[]) => [
  field('e1', 'First name'),
  field('e5', NOW, { kind: 'longText', required: true }),
  ...more,
];

/** A form whose choice is asked before the question, so its card is on screen after a run. */
const CHOICE_FIRST = () => [
  field('e1', 'First name'),
  field('e3', 'Which crossing?', {
    kind: 'choice',
    required: true,
    options: [choice('North'), choice('South')],
  }),
  field('e5', NOW, { kind: 'longText', required: true }),
];

type World = ReturnType<typeof panel>['world'];

/** The panel beside a form for Coastal Crossings, with an AI, as the test sets what it says. */
async function looked(fields: Field[], before: (world: World) => void = () => undefined) {
  const made = panel(fields);
  const { beside } = made.world;
  if (beside.is === 'application') made.world.beside = { ...beside, address: ADDRESS };
  made.world.companies[ADDRESS] = { name: 'Coastal Crossings', names: ['Coastal Crossings'] };
  made.world.hasAi = true;
  made.world.bank = [];
  made.world.earlier = [[THEN, WORDS, 'Harbour Ferries']];
  made.world.matches = { [NOW]: THEN };
  before(made.world);
  made.app.start();
  await settled();
  return made;
}

/** The card the panel shows now, made as the view makes it. */
const card = (app: ReturnType<typeof panel>['app']) => {
  const { steps, aside, resumeKept, kept } = application(app.seen());
  return cardNow(steps, aside, { resumeKept, kept });
};

describe('an answer kept from a question an earlier form asked another way', () => {
  it('is offered on the card their AI matched it to, saying what it answered, never at “Fill it”', async () => {
    const { app, world, fields } = await looked(FORM());

    expect(world.matchesAsked).toEqual([[[NOW], [THEN]]]);
    expect(world.askedFor).toContainEqual(['match', { address: ADDRESS, title: TITLE }]);
    expect(application(app.seen()).proposed.map(({ id }) => id)).toEqual(['e1']);
    await app.fill();

    expect(fields[1]?.value).toBe('');
    // With this company's name in place of the one it was for.
    expect(card(app)).toMatchObject({ id: 'e5', last: { words: SWAPPED, asked: THEN } });
    // No capture card in its place: it's theirs already.
    expect(application(app.seen()).tap).toBeNull();

    // Filled in, it's kept under this question's words, for the next form that asks it so.
    await app.answer('e5', SWAPPED);
    expect(fields[1]?.value).toBe(SWAPPED);
    expect(world.keptAnswers).toContainEqual([NOW, SWAPPED]);
  });

  it('is asked about once for each question: a look again sends nothing more', async () => {
    const { app, world } = await looked(FORM());

    await app.again();
    await settled();

    expect(world.matchesAsked).toHaveLength(1);
  });

  it('sends questions only, never one asked here in its own words, and the 40 kept most recently', async () => {
    const SAME = 'Which of our crossings would you most like to work on?';
    const others = Array.from({ length: 45 }, (_, at) => `Earlier question ${String(at + 1)}?`);
    const { world } = await looked(FORM(field('e6', SAME, { kind: 'longText' })), (each) => {
      each.earlier = [
        [SAME, 'The night crossing.'],
        ...others.map((q): [string, string] => [q, 'Yes.']),
      ];
    });

    expect(world.matchesAsked).toEqual([[[NOW], others.slice(0, 40)]]);
  });

  it('is never looked for on a question fillfree never guesses or a choice, nor with no AI to ask', async () => {
    const sponsorship = field('e2', 'Will you need visa sponsorship?');
    const crossing = field('e3', 'Which crossing?', {
      kind: 'choice',
      options: [choice('North'), choice('South')],
    });
    const { world } = await looked([field('e1', 'First name'), sponsorship, crossing]);
    expect(world.matchesAsked).toEqual([]);

    const none = await looked(FORM(), (each) => {
      each.hasAi = false;
    });
    expect(none.world.matchesAsked).toEqual([]);
  });

  it('holds the capture card off its question until their AI says, and deals it where it found none', async () => {
    const { app, world } = await looked(FORM(), (each) => {
      each.matches = {};
      each.matchesHeld = [];
    });

    // The why card would take the question: it waits.
    expect(application(app.seen()).tap).toBeNull();
    world.matchesHeld?.[0]?.();
    await settled();

    expect(application(app.seen()).tap).toMatchObject({ id: 'e5' });
  });

  it('sets aside what comes while its question’s card is on screen: the card stays as it is', async () => {
    const { app, world } = await looked(FORM(), (each) => {
      each.matchesHeld = [];
    });
    await app.fill();
    expect(card(app)).toMatchObject({ id: 'e5' });

    world.matchesHeld?.[0]?.();
    await settled();

    expect(card(app)?.last).toBeUndefined();
    expect(application(app.seen()).tap).toBeNull();
  });

  it('is put on its card where their AI says after the run, and the run’s fills and status stay', async () => {
    const { app, world, fields } = await looked(CHOICE_FIRST(), (each) => {
      each.matchesHeld = [];
    });
    await app.fill();
    const run = application(app.seen()).run;
    expect(run).toMatchObject({ state: 'filled', filled: 1 });
    expect(card(app)).toMatchObject({ id: 'e3' });

    world.matchesHeld?.[0]?.();
    await settled();

    // A look would begin the form afresh: what the run put in, and its status, would be gone.
    expect(application(app.seen()).run).toEqual(run);
    expect(fields[0]?.value).not.toBe('');
    expect(card(app)).toMatchObject({ id: 'e3' });
    app.skip('e3');
    expect(card(app)).toMatchObject({ id: 'e5', last: { words: SWAPPED, asked: THEN } });
  });

  it('deals the capture card it held where their AI finds none after the run, or fails', async () => {
    for (const matches of [{}, 'fails'] as const) {
      const { app, world } = await looked(CHOICE_FIRST(), (each) => {
        each.matches = matches;
        each.matchesHeld = [];
      });
      await app.fill();
      const run = application(app.seen()).run;
      expect(application(app.seen()).tap).toBeNull();

      world.matchesHeld?.[0]?.();
      await settled();

      // The question is asked as it would be, its card not on screen as it came.
      expect(application(app.seen()).tap).toMatchObject({ id: 'e5' });
      expect(application(app.seen()).run).toEqual(run);
      expect(card(app)).toMatchObject({ id: 'e3' });
    }
  });

  it('is put on its card where their AI says while the run fills the form, after it', async () => {
    const { app, world } = await looked(CHOICE_FIRST(), (each) => {
      each.matchesHeld = [];
    });
    world.beforeFill = (id) => {
      if (id === 'e1') world.matchesHeld?.[0]?.();
    };

    await app.fill();
    await settled();

    expect(application(app.seen()).run).toMatchObject({ state: 'filled', filled: 1 });
    app.skip('e3');
    expect(card(app)).toMatchObject({ id: 'e5', last: { words: SWAPPED, asked: THEN } });
  });

  it('is put on its card after a run pressed for while the look it asked for was under way', async () => {
    const { app, world } = await looked(CHOICE_FIRST(), (each) => {
      each.matchesHeld = [];
    });
    // Their AI's answer asks for a look, and "Fill it" is pressed before the page answers it.
    const page = Promise.withResolvers<typeof world.beside>();
    world.pending.push(page.promise);
    world.matchesHeld?.[0]?.();
    await settled();
    const filling = app.fill();
    page.resolve(world.beside);
    await filling;
    await settled();

    // Nothing changed on the page: no look again after the run, to begin the form afresh.
    expect(application(app.seen()).run).toMatchObject({ state: 'filled', filled: 1 });
    app.skip('e3');
    expect(card(app)).toMatchObject({ id: 'e5', last: { words: SWAPPED, asked: THEN } });
  });

  it('offers nothing where the request fails, and the question is asked as it would be', async () => {
    const { app } = await looked(FORM(), (each) => {
      each.matches = 'fails';
    });
    await app.fill();

    expect(card(app)?.last).toBeUndefined();
    expect(application(app.seen()).tap).toMatchObject({ id: 'e5' });
  });

  it('is offered to one question here, the first their AI matched it to', async () => {
    const ALSO = 'Why Coastal Crossings?';
    const { app } = await looked(FORM(field('e6', ALSO, { kind: 'longText' })), (each) => {
      each.matches = { [NOW]: THEN, [ALSO]: THEN };
    });
    await app.fill();

    expect(card(app)).toMatchObject({ id: 'e5', last: { asked: THEN } });
    app.skip('e5');
    expect(card(app)).toMatchObject({ id: 'e6' });
    expect(card(app)?.last).toBeUndefined();
  });
});
