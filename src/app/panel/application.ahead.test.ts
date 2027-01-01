import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { aheadOf } from './ahead';
import { application, field, panel, settled, TITLE } from './application-world';

/*
 * A draft written before its card comes (SPEC 4.14), on a made-up deckhand's form: one of their
 * stories fits each of two questions, and a question neither fits has the story card.
 */

const WORDS = { kind: 'longText', required: true } as const;
const NOTICE = field('e2', 'What is your notice period?', { required: true });
const DISAGREED = field('e4', 'Tell us about a time you disagreed with a teammate.', WORDS);
const ADAPTED = field('e5', 'Tell us about a time you had to adapt quickly.', WORDS);
const SURPRISED = field('e6', 'Tell us about a time you surprised yourself.', WORDS);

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

/** The panel beside a form of these questions, looked at once, with an AI and two stories. */
async function beside(...fields: Field[]) {
  const all = [field('e1', 'First name'), ...fields];
  const made = panel(all);
  made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: all };
  made.world.bank = [...BANK];
  made.world.hasAi = true;
  made.world.storiesInBank = true;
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
    const made = await beside(NOTICE, DISAGREED, ADAPTED, SURPRISED);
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
    const made = await beside(ADAPTED, SURPRISED);
    expect(made.ahead('e5')).toBeUndefined();
    const writing = made.app.writeDraft('e5');
    expect(made.stateOf('e5')).toBe('writing');
    for (const card of [undefined, 'e5']) expect(made.ahead(card)).toBeUndefined();
    await writing;
    expect(made.ahead('e5')).toBe('e6');
  });

  it('is none for a question set aside, or one an earlier form’s answer is offered on', async () => {
    const made = await beside(ADAPTED, SURPRISED);
    expect(aheadOf({ ...made.now(), aside: ['e5'] }, undefined)).toBe('e6');
    made.world.earlier = [[ADAPTED.label, 'I swapped the shifts.', 'Kelpline']];
    made.world.changed();
    await settled();
    expect(made.stateOf('e5')).toBe('waiting');
    expect(made.ahead()).toBe('e6');
  });

  it('is asked for once more on its card, and not before, where nothing came', async () => {
    const made = await beside(NOTICE, ADAPTED, SURPRISED);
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
    const made = await beside(NOTICE, ADAPTED, SURPRISED);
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

  it('is only for what the agent stopped to ask, where it did', async () => {
    const made = await beside(ADAPTED, SURPRISED);
    expect(aheadOf({ ...made.now(), held: ['e6'] }, undefined)).toBe('e6');
    expect(aheadOf({ ...made.now(), held: ['e1'] }, undefined)).toBeUndefined();
  });

  it('is there after a run that was filling the form as it came', async () => {
    const made = await beside(NOTICE, ADAPTED);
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
    const made = await beside(NOTICE, ADAPTED);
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
    const made = await beside(
      NOTICE,
      field('e3', 'When can you start?', { required: true }),
      ADAPTED,
    );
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
    const made = await beside(NOTICE, ADAPTED);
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
});
