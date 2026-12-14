import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { application, field, panel, settled, TITLE } from './application-world';

/*
 * A story their AI says doesn't answer a question on no theme (SPEC 4.14's fit check: "a story is
 * used only if it actually answers the question; otherwise fillfree asks"), on a made-up
 * deckhand's form.
 */

const ADAPTED = 'Tell us about a time you had to adapt quickly.';
const NOT_AN_ANSWER = { ok: false, why: 'not an answer to it' } as const;

const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e5', ADAPTED, { kind: 'longText', required: true }),
];
/** With a question after it on a theme none of their stories is kept on. */
const WITH_DISAGREED = (): Field[] => [
  ...FORM(),
  field('e6', 'Tell us about a time you disagreed with a teammate.', {
    kind: 'longText',
    required: true,
  }),
];

/** A ready story of theirs, told at `createdAt`, on a theme the question isn't on. */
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

const REFIT = story('story-11', 3, 'Led the winter refit');
const ROTA = story('story-7', 2, 'Swapped the ferry rota');
const RADIOS = story('story-9', 1, 'Raised money for new radios');

/** The panel beside the form, looked at once, with these stories in the bank and an AI. */
async function looked(bank: readonly BankEntry[] = [REFIT, ROTA, RADIOS], fields = FORM()) {
  const made = panel(fields);
  made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields };
  made.world.bank = [...bank];
  made.world.heard = [];
  made.world.storiesInBank = true;
  made.app.start();
  await settled();
  return made;
}

type Made = Awaited<ReturnType<typeof looked>>;
const draftOf = (made: Made) => application(made.app.seen()).drafts.find(({ id }) => id === 'e5');
const writtenFrom = (made: Made) => made.world.writings.map(({ answering }) => answering.entry.id);

describe('a story that doesn’t answer the question', () => {
  it('has the next story written instead, and never comes back on that question', async () => {
    const made = await looked();
    expect(draftOf(made)).toMatchObject({ from: { id: 'story-11' }, state: 'waiting' });

    made.world.written = NOT_AN_ANSWER;
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ from: { id: 'story-7' }, state: 'waiting' });
    made.world.written = { ok: true, words: 'I rebuilt the rota overnight.', broken: [] };
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({
      from: { id: 'story-7' },
      state: 'written',
      words: 'I rebuilt the rota overnight.',
    });

    // A swap goes to the third, and back to the second: never the one that doesn't answer it.
    made.app.swapDraft('e5', 'I rebuilt the rota overnight.');
    expect(draftOf(made)).toMatchObject({ from: { id: 'story-9' } });
    await made.app.writeDraft('e5');
    made.app.swapDraft('e5', 'I rebuilt the rota overnight.');
    expect(draftOf(made)).toMatchObject({ from: { id: 'story-7' } });
    expect(writtenFrom(made)).toEqual(['story-11', 'story-7', 'story-9']);
  });

  it('goes back to a story written there, as they left it, where one swapped to doesn’t answer it', async () => {
    const made = await looked();
    made.world.written = NOT_AN_ANSWER;
    await made.app.writeDraft('e5');
    made.world.written = { ok: true, words: 'I rebuilt the rota overnight.', broken: [] };
    await made.app.writeDraft('e5');

    // They change its words, swap, and the story swapped to doesn't answer it either.
    made.app.swapDraft('e5', 'I rebuilt the rota overnight, with the night crew.');
    made.world.written = NOT_AN_ANSWER;
    await made.app.writeDraft('e5');
    await settled();

    expect(draftOf(made)).toMatchObject({
      from: { id: 'story-7' },
      state: 'written',
      words: 'I rebuilt the rota overnight.',
      box: 'I rebuilt the rota overnight, with the night crew.',
    });
    expect(application(made.app.seen()).story).toBeNull();
    expect(writtenFrom(made)).toEqual(['story-11', 'story-7', 'story-9']);
    // A later look keeps it, and asks nothing more.
    made.world.changed();
    await settled();
    expect(draftOf(made)).toMatchObject({ from: { id: 'story-7' }, state: 'written' });
    expect(writtenFrom(made)).toEqual(['story-11', 'story-7', 'story-9']);
  });

  it('keeps a story written there for the question, where another question had it when it gave up', async () => {
    const SURPRISED = 'Tell us about a time you surprised yourself.';
    const fields = [
      field('e1', 'First name'),
      field('e4', 'Tell us about a time you disagreed with a teammate.', {
        kind: 'longText',
        required: true,
      }),
      field('e5', ADAPTED, { kind: 'longText', required: true }),
      field('e6', SURPRISED, { kind: 'longText', required: true }),
    ];
    const made = await looked(undefined, fields);
    const on = (id: string) =>
      application(made.app.seen()).drafts.find((draft) => draft.id === id)?.from.id;
    expect([application(made.app.seen()).story?.id, on('e5'), on('e6')]).toEqual([
      'e4',
      'story-11',
      'story-7',
    ]);
    await made.app.writeDraft('e5');
    await made.app.writeDraft('e6');
    // Each swaps, so the second question has the story written on the first.
    made.app.swapDraft('e5', 'I rebuilt the rota overnight.');
    made.app.swapDraft('e6', 'I rebuilt the rota overnight.');
    await made.app.writeDraft('e6');
    expect([on('e5'), on('e6')]).toEqual(['story-9', 'story-11']);

    // Neither story left for the first answers it, and the one written there is the second's.
    made.world.written = NOT_AN_ANSWER;
    await made.app.writeDraft('e5');
    await made.app.writeDraft('e5');
    await settled();
    expect(on('e5')).toBeUndefined();

    // Once the second swaps back, the first can have it again.
    made.app.swapDraft('e6', 'I rebuilt the rota overnight.');
    made.world.changed();
    await settled();
    expect([on('e5'), on('e6')]).toEqual(['story-11', 'story-7']);
  });

  it('asks for a story on the question once two don’t answer it, and tries no more', async () => {
    const made = await looked();
    made.world.written = NOT_AN_ANSWER;
    await made.app.writeDraft('e5');
    await made.app.writeDraft('e5');
    await settled();

    expect(draftOf(made)).toBeUndefined();
    expect(application(made.app.seen()).story).toMatchObject({ id: 'e5', question: ADAPTED });
    expect(writtenFrom(made)).toEqual(['story-11', 'story-7']);
    // A later look keeps to it: the third story isn't tried.
    made.world.changed();
    await settled();
    expect(draftOf(made)).toBeUndefined();
    expect(writtenFrom(made)).toEqual(['story-11', 'story-7']);
  });

  it('leaves the question to them where the story card is on another, and writes no more there', async () => {
    const made = await looked(undefined, WITH_DISAGREED());
    expect(application(made.app.seen()).story).toMatchObject({ id: 'e6' });
    made.world.written = NOT_AN_ANSWER;
    await made.app.writeDraft('e5');
    await made.app.writeDraft('e5');
    await settled();

    // The application's one story card stays where it is, and no story said not to answer the
    // question comes back on it, on this look or a later one.
    made.world.changed();
    await settled();
    expect(application(made.app.seen()).story).toMatchObject({ id: 'e6' });
    expect(draftOf(made)).toBeUndefined();
    expect(writtenFrom(made)).toEqual(['story-11', 'story-7']);
  });

  it('is the same where it comes as two versions to pick from', async () => {
    const made = await looked();
    made.world.twoShown = 0;
    made.world.twoWritten = () => [NOT_AN_ANSWER, NOT_AN_ANSWER];
    await made.app.writeDraft('e5');

    expect(draftOf(made)).toMatchObject({ from: { id: 'story-7' }, state: 'waiting' });
    expect(made.world.twoWritings.map(({ answering }) => answering.entry.id)).toEqual(['story-11']);
  });

  it('is never asked again of a story written there, as for “Not quite me”', async () => {
    const made = await looked();
    await made.app.writeDraft('e5');
    await made.app.notQuite('e5', 'much');
    await made.app.writeDraft('e5');

    expect(
      made.world.writings.map(({ answering }) => [answering.entry.id, answering.answersIt]),
    ).toEqual([
      ['story-11', undefined],
      ['story-11', true],
    ]);
  });

  it('is never asked of the story told for the question on its card', async () => {
    const made = await looked([]);
    expect(application(made.app.seen()).story).toMatchObject({ id: 'e5' });
    await made.app.keepStory({ words: 'The crossing was cancelled, so I rebuilt the rota.' });
    await made.app.closeStory();
    await made.app.writeDraft('e5');

    expect(made.world.writings.map(({ answering }) => answering.answersIt)).toEqual([true]);
    expect(draftOf(made)).toMatchObject({ state: 'written' });
  });
});

const ABOUT_YOU = 'Tell us a little about yourself.';
const ABOUT_FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e5', ABOUT_YOU, { kind: 'longText', required: true }),
];

/** A note of theirs about them, kept at `createdAt`. */
const note = (id: string, createdAt: number, words: string) =>
  BankEntry.parse({
    id,
    createdAt,
    updatedAt: createdAt,
    shelf: 'about-me',
    profileId: null,
    words,
  });

// None says a word of the profile's name ("Harbour work"), so they go newest first.
const NOTES = [
  note('note-3', 3, 'I row on weekends.'),
  note('note-2', 2, 'I run a small chess club.'),
  note('note-1', 1, 'I sing in a choir.'),
];

describe('a note that doesn’t answer the question', () => {
  it('has the next note written instead, with no swap between them, and never comes back on that question', async () => {
    const made = await looked(NOTES, ABOUT_FORM());
    expect(draftOf(made)).toMatchObject({ from: { id: 'note-3' }, state: 'waiting' });

    made.world.written = NOT_AN_ANSWER;
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ from: { id: 'note-2' }, state: 'waiting' });
    made.world.written = { ok: true, words: 'I run a small chess club.', broken: [] };
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ from: { id: 'note-2' }, state: 'written' });
    expect(draftOf(made)?.swap).toBeUndefined();

    // A later look keeps it, and asks nothing more.
    made.world.changed();
    await settled();
    expect(draftOf(made)).toMatchObject({ from: { id: 'note-2' }, state: 'written' });
    expect(writtenFrom(made)).toEqual(['note-3', 'note-2']);
  });

  it('asks about them on the tap card once two don’t answer it, and tries no more', async () => {
    const made = await looked(NOTES, ABOUT_FORM());
    made.world.written = NOT_AN_ANSWER;
    await made.app.writeDraft('e5');
    await made.app.writeDraft('e5');
    await settled();

    expect(draftOf(made)).toBeUndefined();
    expect(application(made.app.seen()).tap).toMatchObject({ id: 'e5', kind: 'about-you' });
    expect(writtenFrom(made)).toEqual(['note-3', 'note-2']);
    // A later look keeps to it: the third note isn't tried.
    made.world.changed();
    await settled();
    expect(draftOf(made)).toBeUndefined();
    expect(writtenFrom(made)).toEqual(['note-3', 'note-2']);
  });

  it('asks about them on the tap card where their one note doesn’t answer it', async () => {
    const made = await looked(NOTES.slice(0, 1), ABOUT_FORM());
    made.world.written = NOT_AN_ANSWER;
    await made.app.writeDraft('e5');
    await settled();

    expect(draftOf(made)).toBeUndefined();
    expect(application(made.app.seen()).tap).toMatchObject({ id: 'e5', kind: 'about-you' });
    expect(writtenFrom(made)).toEqual(['note-3']);
  });
});
