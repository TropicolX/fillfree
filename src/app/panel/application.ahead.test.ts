import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { aheadOf } from './ahead';
import { application, field, panel, settled, TITLE } from './application-world';
import type { World } from './panel-world';

/*
 * A draft written before its card comes (SPEC 4.14), on a made-up deckhand's form: one of their
 * stories fits each of two questions, and a question neither fits has the story card.
 */

const WORDS = { kind: 'longText', required: true } as const;
const NOTICE = field('e2', 'What is your notice period?', { required: true });
const DISAGREED = field('e4', 'Tell us about a time you disagreed with a teammate.', WORDS);
const ADAPTED = field('e5', 'Tell us about a time you had to adapt quickly.', WORDS);
const SURPRISED = field('e6', 'Tell us about a time you surprised yourself.', WORDS);
const LATE = 'Tell us about a time a plan of yours came late.';
const PRIORITISE = field('e7', 'How do you prioritise when everything is urgent?', WORDS);

const story = (id: string, createdAt: number, label: string) =>
  BankEntry.parse({
    id,
    createdAt,
    updatedAt: createdAt,
    shelf: 'stories',
    profileId: null,
    label,
    where: { kind: 'job', name: 'Harbour Ferries' },
    words: `${label}, on the night crossing.`,
    questionKinds: ['a-time-when', 'lead'],
  });
const BANK = [
  story('story-11', 3, 'Led the winter refit'),
  story('story-7', 2, 'Swapped the ferry rota'),
];

const HABIT = BankEntry.parse({
  id: 'habit-1',
  createdAt: 4,
  updatedAt: 4,
  shelf: 'how-i-work',
  profileId: null,
  words: 'I list everything, then ask what matters most.',
  questionKinds: ['how-you-work'],
});

/** The panel beside a form of these questions, looked at once, with an AI and two stories. */
async function beside(fields: Field[], setUp?: (world: World) => void) {
  const all = [field('e1', 'First name'), ...fields.map((each) => ({ ...each }))];
  const made = panel(all);
  made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: all };
  made.world.bank = [...BANK];
  made.world.hasAi = true;
  made.world.storiesInBank = true;
  setUp?.(made.world);
  made.app.start();
  await settled();
  const now = () => application(made.app.seen());
  return {
    ...made,
    now,
    /** What's written ahead with this card up. */
    ahead: (card?: string) => aheadOf(now(), card),
    stateOf: (id: string) => now().drafts.find((draft) => draft.id === id)?.state,
  };
}

describe('the draft written ahead of its card', () => {
  it('is the first as the form is read, then the next after each card', async () => {
    const made = await beside([NOTICE, DISAGREED, ADAPTED, SURPRISED]);
    expect(made.now().story?.id).toBe('e4');
    for (const card of [undefined, 'e2', 'e4']) expect(made.ahead(card)).toBe('e5');

    await made.app.writeDraft('e5');
    // One ahead, and no further, till its own card comes.
    for (const card of [undefined, 'e2', 'e4']) expect(made.ahead(card)).toBeUndefined();
    expect(made.ahead('e5')).toBe('e6');
    await made.app.writeDraft('e6');
    expect(made.ahead('e5')).toBeUndefined();
  });

  it('waits for the draft being written, and for the one of the card that’s up', async () => {
    const made = await beside([ADAPTED, SURPRISED]);
    expect(made.ahead('e5')).toBeUndefined();
    const writing = made.app.writeDraft('e5');
    expect(made.stateOf('e5')).toBe('writing');
    for (const card of [undefined, 'e5']) expect(made.ahead(card)).toBeUndefined();
    await writing;
    expect(made.ahead('e5')).toBe('e6');
  });

  it('is none for a question set aside, or one an earlier form’s answer is offered on', async () => {
    const made = await beside([ADAPTED, SURPRISED]);
    expect(aheadOf({ ...made.now(), aside: ['e5'] }, undefined)).toBe('e6');
    made.world.earlier = [[ADAPTED.label, 'I swapped the shifts.', 'Kelpline']];
    made.world.changed();
    await settled();
    expect(made.stateOf('e5')).toBe('waiting');
    expect(made.ahead()).toBe('e6');
  });

  it('is asked for once more on its card, and not before, where nothing came', async () => {
    const made = await beside([NOTICE, ADAPTED, SURPRISED]);
    made.world.written = 'fails';
    await made.app.writeDraft('e5', true);
    expect(made.stateOf('e5')).toBe('waiting');
    for (const card of [undefined, 'e2', 'e5']) expect(made.ahead(card)).toBeUndefined();

    made.world.written = { ok: true, words: 'I swapped the rota.', broken: [] };
    await made.app.writeDraft('e5');
    expect(made.now().drafts[0]).toMatchObject({ state: 'written', words: 'I swapped the rota.' });
    expect(made.now().drafts[0]).not.toHaveProperty('missed');
    expect(made.ahead('e5')).toBe('e6');
  });

  it('is their own words where nothing came on its card either, or its card was skipped', async () => {
    const made = await beside([NOTICE, ADAPTED, SURPRISED]);
    made.world.written = 'fails';
    await made.app.writeDraft('e5', true);
    await made.app.writeDraft('e5');
    expect(made.stateOf('e5')).toBe('own');

    made.world.writingsHeld = [];
    const writing = made.app.writeDraft('e6', true);
    await settled();
    made.app.skip('e6');
    for (const go of made.world.writingsHeld) go();
    await writing;
    expect(made.stateOf('e6')).toBe('own');
  });

  it('is there after a run that was filling the form as it came', async () => {
    const made = await beside([NOTICE, ADAPTED]);
    const page = Promise.withResolvers<undefined>();
    made.world.fillHeld = page.promise;
    const run = made.app.fill();
    await settled();
    expect(made.now().run.state).toBe('filling');
    await made.app.writeDraft('e5');
    expect(made.stateOf('e5')).toBe('written');

    page.resolve(undefined);
    await run;
    expect(made.now().run.state).toBe('filled');
    expect(made.stateOf('e5')).toBe('written');
    expect(made.world.writings).toHaveLength(1);
  });

  it('is none after a run where its story was deleted as it came', async () => {
    const made = await beside([NOTICE, ADAPTED]);
    const page = Promise.withResolvers<undefined>();
    made.world.fillHeld = page.promise;
    const run = made.app.fill();
    await settled();
    made.world.bank = [];
    await made.app.writeDraft('e5', true);
    expect(made.now().drafts).toEqual([]);

    page.resolve(undefined);
    await run;
    expect(made.now().drafts).toEqual([]);
    expect(made.world.writings).toEqual([]);
  });

  it('that no story of theirs answers leaves what they did there, and its card asks for one', async () => {
    const made = await beside([
      NOTICE,
      field('e3', 'When can you start?', { required: true }),
      ADAPTED,
    ]);
    await made.app.fill();
    made.app.skip('e2');
    expect(made.now()).toMatchObject({ run: { state: 'filled' }, aside: ['e2'], story: null });

    made.world.written = { ok: false, why: 'not an answer to it' };
    await made.app.writeDraft('e5');
    await made.app.writeDraft('e5');
    await settled();
    expect(made.now()).toMatchObject({
      run: { state: 'filled' },
      aside: ['e2'],
      story: { id: 'e5' },
      drafts: [],
    });
  });

  it('that no story answers, said while a run is on, has its card ask once it’s over', async () => {
    const made = await beside([NOTICE, ADAPTED]);
    const page = Promise.withResolvers<undefined>();
    made.world.fillHeld = page.promise;
    const run = made.app.fill();
    await settled();
    made.world.written = { ok: false, why: 'not an answer to it' };
    await made.app.writeDraft('e5');
    await made.app.writeDraft('e5');
    expect(made.now()).toMatchObject({ run: { state: 'filling' }, story: null, drafts: [] });

    page.resolve(undefined);
    await run;
    expect(made.now()).toMatchObject({ run: { state: 'filled' }, story: { id: 'e5' } });
  });

  it('waits while their AI matches the next question to an earlier answer', async () => {
    const earlier = 'When did you last change your plans?';
    for (const { says, then } of [
      { says: { [ADAPTED.label]: earlier }, then: 'e6' },
      { says: {}, then: 'e5' },
    ]) {
      const made = await beside([ADAPTED, SURPRISED], (world) => {
        world.earlier = [[earlier, 'I swapped the shifts.', 'Kelpline']];
        world.matches = says;
        world.matchesHeld = [];
      });
      expect(made.stateOf('e5')).toBe('waiting');
      expect(made.ahead()).toBeUndefined();
      for (const go of made.world.matchesHeld ?? []) go();
      await settled();
      expect(made.ahead()).toBe(then);
    }
  });

  it('passes over a question whose tap card is open, and not one whose is closed', async () => {
    const made = await beside([NOTICE, PRIORITISE, ADAPTED]);
    expect(made.now().tap).toMatchObject({ id: 'e7', closed: false });
    made.world.bank = [...BANK, HABIT];
    made.world.changed();
    await settled();
    expect(made.stateOf('e7')).toBe('waiting');
    expect(made.ahead('e2')).toBe('e5');

    const { tap } = made.now();
    expect(aheadOf({ ...made.now(), tap: tap && { ...tap, closed: true } }, 'e2')).toBe('e7');
  });

  it('that a story doesn’t answer leaves the card that’s up as it is, and gives the story on', async () => {
    const optional = { ...SURPRISED, required: false };
    for (const { up, drafted } of [
      { up: [], drafted: [] },
      { up: [NOTICE], drafted: ['e6'] },
    ]) {
      const made = await beside([...up, optional, ADAPTED], (world) => {
        world.bank = [story('story-3', 1, 'Had to adapt the rota quickly')];
      });
      expect(made.now().drafts.map(({ id }) => id)).toEqual(['e5']);
      await made.app.fill();
      made.world.written = { ok: false, why: 'not an answer to it' };
      await made.app.writeDraft('e5', true);
      await settled();
      expect(made.now().drafts.map(({ id }) => id)).toEqual(drafted);
      expect(made.now().story?.id).toBe('e5');

      // Nor does a later look, as the page changes, put one in the box they may be typing in.
      made.world.changed();
      await settled();
      expect(made.now().drafts.map(({ id }) => id)).toEqual(drafted);
    }
  });

  it('that goes on to another story gives the first on before the next card comes', async () => {
    const led = field('e8', 'Tell us about a time you led a team.', { kind: 'longText' });
    const made = await beside([NOTICE, led, ADAPTED], (world) => {
      const calm = BankEntry.parse({
        ...story('story-4', 1, 'Calmed a passenger'),
        questionKinds: ['a-time-when', 'helping'],
      });
      world.bank = [story('story-3', 2, 'Had to adapt the rota quickly'), calm];
    });
    await made.app.fill();
    const from = () => made.now().drafts.map((draft) => [draft.id, draft.from.id]);
    expect(from()).toEqual([['e5', 'story-3']]);

    made.world.written = { ok: false, why: 'not an answer to it' };
    await made.app.writeDraft('e5', true);
    await settled();
    expect(from()).toEqual([
      ['e8', 'story-3'],
      ['e5', 'story-4'],
    ]);
  });

  it('is one and no more till a card is up, where no story of theirs answers', async () => {
    const made = await beside([ADAPTED, SURPRISED, { ...SURPRISED, id: 'e9', label: LATE }]);
    expect(made.ahead()).toBe('e5');
    made.world.written = { ok: false, why: 'not an answer to it' };
    await made.app.writeDraft('e5', true);
    // Before the cards are dealt again, and after.
    expect(made.ahead()).toBeUndefined();
    await settled();
    expect(made.ahead()).toBeUndefined();
    expect(made.world.writings).toHaveLength(1);
    expect(made.ahead('e5')).toBe('e6');
  });

  it('leaves the card that’s up as it is where a story they swapped from is free', async () => {
    const led = field('e8', 'Tell us about a time you led a team.', WORDS);
    const late = field('e9', LATE, WORDS);
    const on = (id: string, createdAt: number, label: string, ...themes: string[]) =>
      BankEntry.parse({
        ...story(id, createdAt, label),
        questionKinds: ['a-time-when', ...themes],
      });
    const both = on('story-1', 3, 'Led a team', 'lead', 'disagreement');
    const plan = on('story-3', 1, 'A plan of mine came late', 'deadline');
    const made = await beside([led, { ...DISAGREED, required: false }, late], (world) => {
      world.bank = [both, plan];
    });
    const from = () => made.now().drafts.map((draft) => [draft.id, draft.from.id]);
    await made.app.fill();
    await made.app.writeDraft('e8');
    expect(from()).toEqual([
      ['e8', 'story-1'],
      ['e9', 'story-3'],
    ]);

    // One told since is theirs to use there instead, so the first is free as the next card comes.
    made.world.bank = [both, on('story-2', 4, 'Led a team at night', 'lead'), plan];
    made.world.changed();
    await settled();
    made.app.swapDraft('e8', made.now().drafts[0]?.words ?? '');
    expect(from()[0]).toEqual(['e8', 'story-2']);
    await made.app.writeDraft('e8');
    await made.app.answer('e8', 'I led a team at night.');
    expect(from()).toEqual([
      ['e8', 'story-2'],
      ['e9', 'story-3'],
    ]);

    made.world.written = { ok: false, why: 'not an answer to it' };
    await made.app.writeDraft('e9');
    await settled();
    expect(from()).toEqual([
      ['e8', 'story-2'],
      ['e9', 'story-1'],
    ]);
  });

  it('takes nothing for the card that’s up from what they’ve told since', async () => {
    const open = [DISAGREED, PRIORITISE].map((each) => ({ ...each, required: false }));
    for (const up of open) {
      const made = await beside([up, { ...SURPRISED, required: false }], (world) => {
        world.bank = [];
      });
      await made.app.fill();
      expect(made.now().drafts).toEqual([]);
      made.world.bank = [
        BankEntry.parse({ ...BANK[0], questionKinds: ['a-time-when', 'disagreement'] }),
        HABIT,
      ];
      made.world.changed();
      await settled();
      expect(made.now().drafts.map(({ id, from }) => [id, from.id])).toEqual([['e6', 'story-11']]);
    }
  });

  it('that a story doesn’t answer gives it to a question still to come, not one they’re past', async () => {
    const first = { ...DISAGREED, required: false };
    const last = { ...SURPRISED, required: false };
    for (const past of ['answered', 'skipped']) {
      const made = await beside([first, NOTICE, ADAPTED, last], (world) => {
        world.bank = [
          BankEntry.parse({
            ...story('story-3', 1, 'Had to adapt the rota quickly'),
            questionKinds: ['a-time-when', 'disagreement'],
          }),
        ];
      });
      await made.app.fill();
      expect(made.now().drafts.map(({ id }) => id)).toEqual(['e5']);
      if (past === 'answered') await made.app.answer('e4', 'I asked what worried them.');
      else made.app.skip('e4');

      made.world.written = { ok: false, why: 'not an answer to it' };
      await made.app.writeDraft('e5', true);
      await settled();
      expect(made.now().drafts.map(({ id }) => id)).toEqual(['e6']);
    }
  });

  it('gives what they’ve told since to a question still to come, not one they skipped', async () => {
    const first = { ...DISAGREED, required: false };
    const last = { ...SURPRISED, required: false };
    const made = await beside([first, NOTICE, PRIORITISE, last], (world) => {
      world.bank = [HABIT];
    });
    await made.app.fill();
    made.app.skip('e4');
    const both = { ...BANK[0], questionKinds: ['a-time-when', 'disagreement'] };
    made.world.bank = [HABIT, BankEntry.parse(both)];
    // An answer overtakes the look that follows, so it's made again with what they did left as is.
    made.world.changed();
    await made.app.answer('e2', 'Two weeks');
    await settled();
    expect(made.now().aside).toEqual(['e4']);
    expect(made.now().drafts.map(({ id }) => id)).toEqual(['e7', 'e6']);
  });

  it('that a story doesn’t answer leaves one they’ve just told to swap back to', async () => {
    const made = await beside([DISAGREED, ADAPTED], (world) => {
      const both = { ...story('story-3', 1, 'Had to adapt the rota quickly') };
      world.bank = [BankEntry.parse({ ...both, questionKinds: ['a-time-when', 'disagreement'] })];
    });
    await made.app.fill();
    expect(made.now().story?.id).toBe('e4');
    const mine = { by: 'them', words: 'We disagreed over the night rota' } as const;
    await made.app.tellStory(
      { started: mine, did: mine, ended: mine },
      { kind: 'job', name: 'Kelpline' },
    );
    await made.app.writeDraft('e4');
    const from = () => made.now().drafts.find(({ id }) => id === 'e4')?.from.id;
    const told = from();
    expect(told).not.toBe('story-3');

    made.world.written = { ok: false, why: 'not an answer to it' };
    await made.app.writeDraft('e5', true);
    await settled();
    made.app.swapDraft('e4', '');
    expect(from()).toBe('story-3');
    made.world.written = { ok: true, words: 'I swapped the rota.', broken: [] };
    await made.app.writeDraft('e4');
    made.app.swapDraft('e4', 'I swapped the rota.');
    expect(from()).toBe(told);
  });

  it('that a story doesn’t answer leaves it to swap to on the card that’s up', async () => {
    const made = await beside([SURPRISED, ADAPTED]);
    await made.app.fill();
    await made.app.writeDraft('e6');
    expect(made.now().drafts[0]).not.toHaveProperty('swap');

    made.world.written = { ok: false, why: 'not an answer to it' };
    await made.app.writeDraft('e5', true);
    await settled();
    expect(made.now().drafts).toMatchObject([{ id: 'e6', state: 'written', swap: 'best' }]);
  });

  it('that no story answers, said while they change an answer, has its card ask after', async () => {
    for (const over of ['kept', 'changed']) {
      const made = await beside([NOTICE, field('e3', 'When can you start?', WORDS), ADAPTED]);
      await made.app.fill();
      await made.app.answer('e2', 'Two weeks');
      made.app.change();
      made.world.written = { ok: false, why: 'not an answer to it' };
      await made.app.writeDraft('e5');
      await made.app.writeDraft('e5');
      await settled();
      expect(made.now()).toMatchObject({ changing: { was: 'Two weeks' }, story: null, drafts: [] });

      if (over === 'kept') made.app.keep();
      else await made.app.answer('e2', 'Three weeks');
      await settled();
      expect(made.now()).toMatchObject({ changing: null, story: { id: 'e5' } });
    }
  });
});
