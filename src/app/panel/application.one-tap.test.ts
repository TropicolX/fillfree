import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { application, field, panel, PERSON, settled, TITLE } from './application-world';

/*
 * One thing first (SPEC 4.14, "If one piece is missing, it asks one tap question"; DESIGN 6): a
 * question a story of theirs would answer but for one piece asks it in its box's place, and once
 * it's kept on the story, the question's draft follows.
 */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const ALSO_DISAGREED = 'Describe a time you disagreed with your manager.';
const ADDRESS = 'https://jobs.example/harbourline/deck-officer';
const ROTA = 'The ferry rota left the harbour short, so I swapped the shifts round.';

/** A made-up deck officer, with one job on the resume. */
const DECK_OFFICER = (): typeof PERSON => ({
  ...PERSON,
  profile: Profile.parse({
    ...PERSON.profile,
    experience: [
      {
        id: 'j1',
        company: 'Harbour Ferries',
        title: 'Deck officer',
        start: '2019-09',
        current: true,
      },
    ],
  }),
});

const FERRIES = { kind: 'job', name: 'Harbour Ferries' } as const;

/** A story of theirs on the question's theme, as `more` has it. */
const story = (id: string, more: Partial<BankEntry> = {}): BankEntry =>
  BankEntry.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    shelf: 'stories',
    profileId: null,
    label: 'Swapped the ferry rota',
    words: ROTA,
    questionKinds: ['a-time-when', 'disagreement'],
    ...more,
  });

const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e5', DISAGREED, { kind: 'longText', required: true }),
];

/** The panel beside the form, looked at once, with the bank as given and the world as `before` sets it. */
async function looked(
  bank: BankEntry[],
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
  form = FORM(),
) {
  const made = panel(form, DECK_OFFICER());
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    address: ADDRESS,
    fields: form,
  };
  made.world.bank = bank;
  // They have an AI.
  made.world.hasAi = true;
  before(made.world);
  made.app.start();
  await settled();
  return made;
}

type Made = Awaited<ReturnType<typeof looked>>;
const oneTaps = (made: Made) => application(made.app.seen()).oneTaps;
const draftOf = (made: Made, id = 'e5') =>
  application(made.app.seen()).drafts.find((draft) => draft.id === id);
const bankOf = (made: Made) => (made.world.bank === 'unreadable' ? [] : made.world.bank);

describe('one thing first, in the box’s place', () => {
  it('asks where a story told without its place happened, and drafts from it once that’s kept', async () => {
    const made = await looked([story('s1')]);
    expect(oneTaps(made)).toEqual([
      {
        id: 'e5',
        from: { id: 's1', name: 'Swapped the ferry rota', shelf: 'stories' },
        ask: {
          piece: 'where',
          choices: [
            { id: 'job:Harbour Ferries', words: 'Harbour Ferries' },
            { id: 'school', words: 'School' },
            { id: 'volunteering', words: 'Volunteering' },
            { id: 'project', words: 'A side project' },
            { id: 'outside-work', words: 'Outside work' },
          ],
        },
        failed: false,
      },
    ]);
    // Not its capture card: the bank has the answer's substance.
    expect(application(made.app.seen()).story).toBeNull();
    expect(draftOf(made)).toBeUndefined();

    await made.app.answerOneTap('e5', { piece: 'where', choice: 'job:Harbour Ferries' });
    expect(made.world.settled).toEqual([['s1', { where: FERRIES }]]);
    expect(oneTaps(made)).toEqual([]);
    expect(draftOf(made)).toMatchObject({ from: { id: 's1' }, state: 'waiting' });

    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ state: 'written' });
    expect(made.world.writings[0]?.answering.entry.where).toEqual(FERRIES);
  });

  it('asks whether a fact heard is right: no takes it off and asks the next, yes keeps it confirmed', async () => {
    const made = await looked([
      story('s1', {
        where: FERRIES,
        facts: [
          { id: 'f1', text: 'led 4 people', confirmed: false },
          { id: 'f2', text: 'cut overtime by a third', confirmed: false },
        ],
      }),
    ]);
    expect(oneTaps(made)[0]?.ask).toEqual({ piece: 'fact', fact: 'led 4 people' });

    await made.app.answerOneTap('e5', { piece: 'fact', right: false });
    expect(oneTaps(made)[0]?.ask).toEqual({ piece: 'fact', fact: 'cut overtime by a third' });
    expect(draftOf(made)).toBeUndefined();

    await made.app.answerOneTap('e5', { piece: 'fact', right: true });
    expect(made.world.settled).toEqual([
      ['s1', { fact: 'f1', right: false }],
      ['s1', { fact: 'f2', right: true }],
    ]);
    expect(bankOf(made)[0]?.facts).toEqual([
      { id: 'f2', text: 'cut overtime by a third', confirmed: true },
    ]);
    expect(oneTaps(made)).toEqual([]);
    expect(draftOf(made)).toMatchObject({ from: { id: 's1' }, state: 'waiting' });
  });

  it('asks which of two figures is right, and puts the one picked in the other’s place', async () => {
    const made = await looked([
      story('s1', { where: FERRIES, facts: [{ id: 'f1', text: 'led 4 people', confirmed: true }] }),
      // Another story at the same job, off the question's theme.
      story('s2', {
        label: 'Ran the night handover',
        where: FERRIES,
        facts: [{ id: 'f2', text: 'led 6 people', confirmed: true }],
        questionKinds: ['a-time-when', 'lead'],
      }),
    ]);
    expect(oneTaps(made)[0]).toMatchObject({
      from: { id: 's1' },
      ask: { piece: 'which', figures: ['led 4 people', 'led 6 people'] },
    });

    await made.app.answerOneTap('e5', { piece: 'which', picked: 1 });
    expect(made.world.settled).toEqual([['s1', { fact: 'f1', text: 'led 6 people' }]]);
    expect(oneTaps(made)).toEqual([]);
    expect(draftOf(made)).toMatchObject({ from: { id: 's1' }, state: 'waiting' });
  });

  it('says where what it was told couldn’t be kept, and asks again', async () => {
    const made = await looked([story('s1')], (world) => {
      world.cannotSettle = true;
    });
    await made.app.answerOneTap('e5', { piece: 'where', choice: 'school' });
    expect(oneTaps(made)).toMatchObject([{ id: 'e5', ask: { piece: 'where' }, failed: true }]);
    expect(draftOf(made)).toBeUndefined();

    made.world.cannotSettle = false;
    await made.app.answerOneTap('e5', { piece: 'where', choice: 'school' });
    expect(oneTaps(made)).toEqual([]);
    expect(draftOf(made)).toMatchObject({ from: { id: 's1' } });
    expect(bankOf(made)[0]?.where).toEqual({ kind: 'school', name: 'School' });
  });

  it('leaves the box empty for the panel’s life there once they’d rather type it', async () => {
    const made = await looked([story('s1')]);
    made.app.typeOneTap('e5');
    expect(oneTaps(made)).toEqual([]);

    await made.app.again();
    expect(oneTaps(made)).toEqual([]);
    expect(made.world.settled).toEqual([]);
  });

  it('asks nothing where the bank covers the question, or has nothing for it', async () => {
    const ready = await looked([story('s1', { where: FERRIES })]);
    expect(oneTaps(ready)).toEqual([]);
    expect(draftOf(ready)).toMatchObject({ from: { id: 's1' } });

    // A story on another theme isn't asked about: the question gets its capture card.
    const none = await looked([story('s1', { questionKinds: ['a-time-when', 'lead'] })]);
    expect(oneTaps(none)).toEqual([]);
    expect(application(none.app.seen()).story?.id).toBe('e5');

    // An earlier form's answer to it is offered on its card instead.
    const before = await looked([story('s1')], (world) => {
      world.earlier = [[DISAGREED, 'I talked it through with them first.']];
    });
    expect(oneTaps(before)).toEqual([]);
  });

  it('gives way to the capture card they ask for on the question’s card', async () => {
    const made = await looked([story('s1')]);
    await made.app.fill();
    expect(oneTaps(made).map(({ id }) => id)).toEqual(['e5']);

    await made.app.tell('e5');
    expect(application(made.app.seen()).story?.id).toBe('e5');
    expect(oneTaps(made)).toEqual([]);
  });

  it('asks of a story two questions would use on both, and once it’s answered on one, it’s that one’s', async () => {
    const form = [...FORM(), field('e6', ALSO_DISAGREED, { kind: 'longText', required: false })];
    const made = await looked([story('s1')], () => undefined, form);
    expect(oneTaps(made).map(({ id }) => id)).toEqual(['e5', 'e6']);

    await made.app.answerOneTap('e5', { piece: 'where', choice: 'job:Harbour Ferries' });
    expect(oneTaps(made)).toEqual([]);
    expect(draftOf(made)).toMatchObject({ from: { id: 's1' } });

    // Looked at again, the story stays the first question's, and the second asks nothing of it.
    await made.app.again();
    expect(oneTaps(made)).toEqual([]);
    expect(draftOf(made)).toMatchObject({ from: { id: 's1' } });
    expect(draftOf(made, 'e6')).toBeUndefined();
  });
});
