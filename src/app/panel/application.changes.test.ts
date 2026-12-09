import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import type { DraftChange } from '../../writing/draft-change';
import { application, field, panel, settled, TITLE } from './application-world';

/*
 * The drafts they changed (DESIGN 6, "Their changes teach it"): kept as they fill one in, then
 * read before the next draft is written, for how they write and as examples.
 */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const WRITTEN = 'I swapped the ferry rota round.';

const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e5', DISAGREED, { kind: 'longText', required: true }),
];

/** A made-up deckhand's story on the question's theme, ready to use. */
const STORY = BankEntry.parse({
  id: 'story-7',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'Swapped the ferry rota',
  where: { kind: 'job', name: 'Harbour Ferries' },
  words: 'The ferry rota left the harbour short, so I swapped the shifts round.',
  questionKinds: ['a-time-when', 'disagreement'],
});

/** A story they keep private: no change made from it is sent or counted. */
const HIDDEN = BankEntry.parse({
  ...STORY,
  id: 'story-hidden',
  label: 'Fell out with the skipper',
  private: true,
});

/** A change of theirs, under the profile in use and on the question's theme unless it says. */
const change = (id: string, filled: string, more: Partial<DraftChange> = {}): DraftChange => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  profileId: 'p1',
  entryId: 'story-7',
  question: DISAGREED,
  kind: 'a-time-when',
  theme: 'disagreement',
  drafted: 'When the rota was wrong, I raised it with my manager and we fixed it.',
  filled,
  ...more,
});

/** The panel beside the form, with an AI to write with, looked at once. */
async function looked(
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
) {
  const made = panel(FORM());
  made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: FORM() };
  made.world.bank = [STORY, HIDDEN];
  made.world.heard = [];
  before(made.world);
  made.app.start();
  await settled();
  return made;
}

const draftOf = (made: Awaited<ReturnType<typeof looked>>) =>
  application(made.app.seen()).drafts.find(({ id }) => id === 'e5');

describe('the drafts they changed', () => {
  it('keeps a draft their AI wrote that they changed, as they fill it in, under the profile in use', async () => {
    const made = await looked();
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ state: 'written', words: WRITTEN });

    await made.app.fillDraft('e5', 'I swapped the rota round myself.');
    await settled();
    expect(made.world.changes).toEqual([
      {
        id: 'change-1',
        createdAt: 1,
        updatedAt: 1,
        profileId: 'p1',
        entryId: 'story-7',
        question: DISAGREED,
        kind: 'a-time-when',
        theme: 'disagreement',
        drafted: WRITTEN,
        filled: 'I swapped the rota round myself.',
      },
    ]);
  });

  it('keeps nothing of a draft filled in as it was written, or of their own words', async () => {
    const asWritten = await looked();
    await asWritten.app.writeDraft('e5');
    await asWritten.app.fillDraft('e5', ` ${WRITTEN}\n`);
    await settled();
    expect(asWritten.world.changes).toEqual([]);

    // With no AI, the draft is the story's own words, and what they make of it isn't a change.
    const own = await looked((world) => {
      world.heard = undefined;
    });
    expect(draftOf(own)).toMatchObject({ state: 'own' });
    await own.app.fillDraft('e5', 'The rota left us short, so I swapped the shifts myself.');
    await settled();
    expect(own.world.changes).toEqual([]);
  });

  it('keeps one change a card: filled in again, the last fill’s change is replaced, or dropped where it’s filled in as written', async () => {
    const made = await looked();
    await made.app.writeDraft('e5');
    await made.app.fillDraft('e5', 'I swapped the rota round myself.');
    await settled();

    made.app.change();
    await settled();
    await made.app.fillDraft('e5', 'I swapped the whole rota round myself.');
    await settled();
    expect(made.world.changes).toMatchObject([
      { id: 'change-2', drafted: WRITTEN, filled: 'I swapped the whole rota round myself.' },
    ]);

    made.app.change();
    await settled();
    await made.app.fillDraft('e5', WRITTEN);
    await settled();
    expect(made.world.changes).toEqual([]);
  });

  it('writes the next draft with their two latest changes on its kind as examples, and counts them in how they write, leaving out a private or deleted story’s', async () => {
    const changes = [
      change('c5', 'I said the rota was wrong. She came round to it.'),
      change('c4', 'I took it up with the bosun, and he backed down in the end.', {
        entryId: 'story-deleted',
      }),
      change('c3', 'I left the rope loose. The ferry drifted off.', { theme: 'mistake' }),
      change('c2', 'I told the skipper he was wrong, and we fell out.', {
        entryId: 'story-hidden',
      }),
      change('c1', 'We argued it out on deck. I kept it short.'),
    ];
    const made = await looked((world) => {
      world.changes = changes;
    });

    await made.app.writeDraft('e5');
    const [asked] = made.world.writings;
    expect(made.world.changesRead).toEqual(['p1']);
    expect(asked?.answering.changes).toEqual(
      [changes[0], changes[4]].map((each) => ({ drafted: each?.drafted, filled: each?.filled })),
    );
    // Seven sentences: the story's 13 words, then 6, 5, 5, 4, 6 and 4 in what they filled in,
    // whose middle is 5. The private or the deleted story's change, one sentence of 11 or 12,
    // would make it 6.
    expect(asked?.answering.voice).toContain('Short sentences, about 5 words each.');

    // The story alone is too short to say how long their sentences run.
    const none = await looked();
    await none.app.writeDraft('e5');
    expect(none.world.writings[0]?.answering.voice ?? []).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^Short sentences/u)]),
    );
  });

  it('writes the draft as before where their changes can’t be read', async () => {
    const made = await looked((world) => {
      world.changes = 'unreadable';
    });
    await made.app.writeDraft('e5');
    expect(made.world.writings[0]?.answering).not.toHaveProperty('changes');
    expect(draftOf(made)).toMatchObject({ state: 'written', words: WRITTEN });
  });
});
