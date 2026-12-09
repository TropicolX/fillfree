import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { application, field, panel, settled, TITLE } from './application-world';

/*
 * No story used twice in one application (SPEC 4.14's fit check: "two questions in one
 * application never get the same story"), on a made-up deckhand's form.
 */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const PUSHED_BACK = 'Describe a time you pushed back on a decision.';
const LED = 'Tell us about a time you took the lead.';

const FORM = (second: string): Field[] => [
  field('e1', 'First name'),
  field('e5', DISAGREED, { kind: 'longText', required: true }),
  field('e6', second, { kind: 'longText', required: true }),
];

/** A ready story of theirs on these themes, told at `createdAt`. */
const story = (id: string, createdAt: number, label: string, themes: string[]) =>
  BankEntry.parse({
    id,
    createdAt,
    updatedAt: createdAt,
    shelf: 'stories',
    profileId: null,
    label,
    where: { kind: 'job', name: 'Harbour Ferries' },
    words: `${label}, on the night crossing.`,
    questionKinds: ['a-time-when', ...themes],
  });

const BRIDGE = story('story-11', 3, 'Kept the bridge watch', ['disagreement', 'lead']);
const ROTA = story('story-7', 2, 'Swapped the ferry rota', ['disagreement', 'lead']);
const HANDOVER = story('story-9', 1, 'Ran the night handover', ['disagreement']);

/**
 * The panel beside the form, looked at once, with these stories in the bank, and no AI: each
 * draft is the story as they told it, so a swap is at once.
 */
async function looked(second: string, bank: readonly BankEntry[], fields = FORM(second)) {
  const made = panel(fields);
  made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields };
  made.world.bank = [...bank];
  made.world.heard = undefined;
  made.app.start();
  await settled();
  return made;
}

type Made = Awaited<ReturnType<typeof looked>>;
const draftOf = (made: Made, id: string) =>
  application(made.app.seen()).drafts.find((draft) => draft.id === id);

describe('one story a question, in one application', () => {
  it('gives each question its own story, in the form’s order, and swaps to none of the other’s', async () => {
    const made = await looked(PUSHED_BACK, [ROTA, HANDOVER]);
    expect(draftOf(made, 'e5')).toMatchObject({ from: { id: 'story-7' } });
    expect(draftOf(made, 'e6')).toMatchObject({ from: { id: 'story-9' } });
    // Each fits the other question too, but it's taken there.
    expect(draftOf(made, 'e5')).not.toHaveProperty('swap');
    expect(draftOf(made, 'e6')).not.toHaveProperty('swap');
    expect(application(made.app.seen()).story).toBeNull();
  });

  it('asks for a story on the question whose only one the question before it has', async () => {
    const made = await looked(PUSHED_BACK, [ROTA]);
    expect(draftOf(made, 'e5')).toMatchObject({ from: { id: 'story-7' } });
    expect(draftOf(made, 'e6')).toBeUndefined();
    expect(application(made.app.seen()).story).toMatchObject({ id: 'e6', question: PUSHED_BACK });
  });

  it('keeps none for a question in a one-line box, which has no draft to use it', async () => {
    const fields = [
      field('e4', PUSHED_BACK),
      field('e5', DISAGREED, { kind: 'longText', required: true }),
    ];
    const made = await looked(PUSHED_BACK, [ROTA], fields);
    expect(draftOf(made, 'e5')).toMatchObject({ from: { id: 'story-7' } });
  });

  it('swaps only to a story no other question has, and frees the one it leaves', async () => {
    // The bridge story is the newest on both themes: the first question has it.
    const made = await looked(LED, [BRIDGE, ROTA, HANDOVER]);
    expect(draftOf(made, 'e5')).toMatchObject({ from: { id: 'story-11' }, swap: 'best' });
    expect(draftOf(made, 'e6')).toMatchObject({ from: { id: 'story-7' } });
    expect(draftOf(made, 'e6')).not.toHaveProperty('swap');

    // The first swaps to the handover, and the bridge story is free for the second.
    made.app.swapDraft('e5', '');
    expect(draftOf(made, 'e5')).toMatchObject({ from: { id: 'story-9' } });
    expect(draftOf(made, 'e6')).toMatchObject({ swap: 'another' });
    made.app.swapDraft('e6', '');
    expect(draftOf(made, 'e6')).toMatchObject({ from: { id: 'story-11' } });
    // The rota story the second left is free for the first, and then the second has none.
    expect(draftOf(made, 'e5')).toMatchObject({ swap: 'another' });
    made.app.swapDraft('e5', '');
    expect(draftOf(made, 'e5')).toMatchObject({ from: { id: 'story-7' } });
    expect(draftOf(made, 'e6')).not.toHaveProperty('swap');

    // A later look keeps what each has.
    made.world.changed();
    await settled();
    expect(draftOf(made, 'e5')).toMatchObject({ from: { id: 'story-7' } });
    expect(draftOf(made, 'e6')).toMatchObject({ from: { id: 'story-11' } });
  });
});
