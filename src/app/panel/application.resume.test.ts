import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { application, field, panel, PERSON, settled, TITLE } from './application-world';

/*
 * "Draft from my resume for now" on a question's card (DESIGN 6, "Other ways to answer"): a draft
 * from the line of their resume that best answers it, where the bank has nothing for it.
 */

const ROTA = 'Rebuilt the crew rota for 14 night crossings, cutting overtime by a third.';
const DRILLS = 'Ran the monthly safety drills for a crew of 12.';

const ROTA_QUESTION = 'Tell us about a time you changed how a rota worked.';
const DRILL_QUESTION = 'How do you approach a safety drill?';
const WHY = 'Why do you want to work on our crossings?';
const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const SALARY = 'What are your salary expectations for the rota role?';

/** A made-up deck officer, with a resume. */
const DECK_OFFICER = (): typeof PERSON => ({
  ...PERSON,
  profile: Profile.parse({
    ...PERSON.profile,
    experience: [
      {
        id: 'j2',
        company: 'Harbour Ferries',
        title: 'Deck officer',
        start: '2019-09',
        current: true,
        highlights: [ROTA, DRILLS],
      },
    ],
  }),
});

const ADDRESS = 'https://jobs.example/harbourline/deck-officer#apply';

const open = (id: string, question: string) =>
  field(id, question, { kind: 'longText', required: false });

const FORM = (): Field[] => [
  field('e1', 'First name'),
  open('e5', ROTA_QUESTION),
  open('e6', DRILL_QUESTION),
  open('e7', WHY),
  open('e8', DISAGREED),
  // Never guessed (SPEC 2.4), whatever it shares; and one line.
  open('e9', SALARY),
  field('e10', 'Rota software you know'),
];

/** The panel once a run has filled what the profile answers, after `before` sets the world. */
async function filled(
  before: (world: ReturnType<typeof panel>['world']) => void = (world) => {
    // They have an AI.
    world.hasAi = true;
  },
) {
  const made = panel(FORM(), DECK_OFFICER());
  made.world.beside = { ...made.world.beside, address: ADDRESS } as typeof made.world.beside;
  before(made.world);
  made.app.start();
  await settled();
  await made.app.fill();
  return made;
}

const draftOf = (made: Awaited<ReturnType<typeof filled>>, id = 'e5') =>
  application(made.app.seen()).drafts.find((draft) => draft.id === id);

describe('a draft from the resume for now', () => {
  it('is offered where a line of the resume shares a word with a question a resume speaks to', async () => {
    const { app } = await filled();
    // Not why, an opinion or about them, nor a question nothing on the resume speaks to.
    expect(application(app.seen()).resumable).toEqual(['e5', 'e6']);

    const noAi = await filled((world) => {
      world.hasAi = false;
    });
    expect(application(noAi.app.seen()).resumable).toEqual([]);
  });

  it('writes the question’s draft from that line once its card asks, logged against the application', async () => {
    const made = await filled();
    expect(draftOf(made)).toBeUndefined();

    await made.app.resume('e5');
    expect(draftOf(made)).toMatchObject({
      from: { name: 'Deck officer at Harbour Ferries', shelf: 'stories' },
      state: 'waiting',
    });
    await made.app.writeDraft('e5');

    expect(draftOf(made)).toMatchObject({
      state: 'written',
      words: 'I swapped the ferry rota round.',
    });
    expect(made.world.writings).toHaveLength(1);
    expect(made.world.writings[0]?.answering.entry.words).toBe(ROTA);
    expect(made.world.writings[0]?.application).toEqual({
      address: 'https://jobs.example/harbourline/deck-officer',
      title: TITLE,
    });
  });

  it('is shown to the request for a story on the same form, though the bank has no entry for it', async () => {
    const made = await filled((world) => {
      world.hasAi = true;
      world.bank = [
        BankEntry.parse({
          id: 'story-7',
          createdAt: 1,
          updatedAt: 1,
          shelf: 'stories',
          profileId: null,
          where: { kind: 'job', name: 'Harbour Ferries' },
          words: 'I disagreed with a teammate on sailing in fog, and we waited an hour.',
          questionKinds: ['a-time-when', 'disagreement'],
        }),
      ];
    });
    await made.app.resume('e5');
    await made.app.writeDraft('e5');
    await made.app.writeDraft('e8');
    expect(made.world.writings.at(-1)?.answering).toMatchObject({
      entry: { id: 'story-7' },
      shown: { beside: ['I swapped the ferry rota round.'] },
    });
  });

  it('keeps its fill in the application’s record naming no entry: a line of the resume isn’t the bank’s', async () => {
    const made = await filled();
    await made.app.resume('e5');
    await made.app.writeDraft('e5');
    await made.app.fillDraft('e5', 'I swapped the ferry rota round.');
    await settled();
    const at = { address: 'https://jobs.example/harbourline/deck-officer', title: TITLE };
    const answered = { question: ROTA_QUESTION, answer: 'I swapped the ferry rota round.' };
    expect(made.world.answersKept).toEqual([
      { application: at, answered },
      // The answer kept from it for the next form names the application, as a card's does.
      { application: at, answered, from: 'answer-1' },
    ]);
  });

  it('leaves the box as it was where their AI says the line doesn’t answer it, and isn’t asked again', async () => {
    const made = await filled((world) => {
      world.hasAi = true;
      world.written = { ok: false, why: 'not an answer to it' };
    });
    await made.app.resume('e5');
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ state: 'unanswered', words: '' });

    await made.app.resume('e5');
    await made.app.writeDraft('e5');
    expect(draftOf(made)?.state).toBe('unanswered');
    expect(made.world.writings).toHaveLength(1);
  });

  it('asks again on another press where the request failed', async () => {
    const made = await filled((world) => {
      world.hasAi = true;
      world.written = 'fails';
    });
    await made.app.resume('e5');
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ state: 'failed', words: '' });

    made.world.written = { ok: true, words: 'I rebuilt the night rota.', broken: [] };
    await made.app.resume('e5');
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ state: 'written', words: 'I rebuilt the night rota.' });
    expect(made.world.writings).toHaveLength(2);
  });

  it('is let go as its card is skipped, and offered there as before', async () => {
    const made = await filled((world) => {
      world.hasAi = true;
      world.writingsHeld = [];
    });
    await made.app.resume('e5');
    const writing = made.app.writeDraft('e5');
    await settled();
    expect(draftOf(made)?.state).toBe('writing');

    made.app.skip('e5');
    for (const go of made.world.writingsHeld ?? []) go();
    await writing;

    expect(made.world.writings[0]?.signal.aborted).toBe(true);
    expect(draftOf(made)).toBeUndefined();
    expect(application(made.app.seen()).resumable).toContain('e5');
  });

  it('isn’t written where the bank has a draft for the question, nor for a card not shown', async () => {
    const note = BankEntry.parse({
      id: 'how-2',
      createdAt: 2,
      updatedAt: 2,
      shelf: 'how-i-work',
      profileId: 'p1',
      words: 'I walk the new crew through each drill before we run one for real.',
      questionKinds: ['how-you-work'],
    });
    const made = await filled((world) => {
      world.hasAi = true;
      world.bank = [note];
    });
    // The rota question's card is shown first.
    await made.app.resume('e6');
    expect(draftOf(made, 'e6')?.from.id).toBe('how-2');

    made.app.skip('e5');
    await made.app.resume('e6');
    expect(draftOf(made, 'e6')?.from.id).toBe('how-2');
    expect(made.world.writings).toEqual([]);
  });
});
