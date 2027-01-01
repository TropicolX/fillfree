import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { application, field, panel, settled, TITLE } from './application-world';

/* "Use another story" on a question's card (SPEC 4.14's "one tap to swap"; DESIGN 6, "Another story"). */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const ADDRESS = 'https://jobs.example/harbourline/deck-officer';
const ROTA = 'The ferry rota left the harbour short, so I swapped the shifts round.';
const HANDOVER = 'The night crew was short, so I ran the handover myself.';

const FORM: Field[] = [
  field('e1', 'First name'),
  field('e5', DISAGREED, { kind: 'longText', required: true }),
];

/** A ready story of theirs: both are on the question's theme, and the newer is the best fit. */
const story = (id: string, createdAt: number, words: string, kinds: string[], label: string) =>
  BankEntry.parse({
    id,
    createdAt,
    updatedAt: createdAt,
    shelf: 'stories',
    profileId: null,
    label,
    where: { kind: 'job', name: 'Harbour Ferries' },
    words,
    questionKinds: ['a-time-when', ...kinds],
  });
const ON_THEME = story('story-7', 2, ROTA, ['disagreement'], 'Swapped the ferry rota');
/** Another story on the question's theme, told before it. */
const ALSO_ON = story('story-9', 1, HANDOVER, ['disagreement', 'lead'], 'Ran the night handover');

/** The panel beside the form, looked at once, with the world as `before` sets it. */
async function looked(
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
  form = FORM,
) {
  // Its own copy, as filling it in changes its fields.
  const fields = form.map((each) => ({ ...each }));
  const made = panel(fields);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    address: ADDRESS,
    fields,
  };
  made.world.bank = [ON_THEME, ALSO_ON];
  // They have an AI.
  made.world.heard = [];
  before(made.world);
  made.app.start();
  await settled();
  return made;
}

const draftOf = (made: Awaited<ReturnType<typeof looked>>) =>
  application(made.app.seen()).drafts.find(({ id }) => id === 'e5');

const sent = (made: Awaited<ReturnType<typeof looked>>) =>
  made.world.writings.map(({ answering, application }) => [answering.entry.id, application?.title]);

describe('“Use another story” on a question’s card', () => {
  it('writes from the next story once, logged against the application, and swaps back to the first as they left it', async () => {
    const made = await looked();
    expect(draftOf(made)).toMatchObject({ from: { id: 'story-7' }, swap: 'best' });
    await made.app.writeDraft('e5');

    // They change the first draft, then swap.
    made.app.swapDraft('e5', 'I swapped the ferry rota round, and asked first.');
    expect(draftOf(made)).toEqual({
      id: 'e5',
      from: { id: 'story-9', name: 'Ran the night handover', shelf: 'stories' },
      state: 'waiting',
      words: '',
      broken: [],
      swap: 'another',
    });
    made.world.written = { ok: true, words: 'I ran the night handover myself.', broken: [] };
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({
      state: 'written',
      words: 'I ran the night handover myself.',
    });
    expect(sent(made)).toEqual([
      ['story-7', TITLE],
      ['story-9', TITLE],
    ]);

    // After the last, the first, as they left it; and the second again, as it was. Nothing more is asked.
    made.app.swapDraft('e5', 'I ran the night handover myself.');
    expect(draftOf(made)).toMatchObject({
      from: { id: 'story-7' },
      state: 'written',
      words: 'I swapped the ferry rota round.',
      box: 'I swapped the ferry rota round, and asked first.',
      swap: 'best',
    });
    made.app.swapDraft('e5', 'I swapped the ferry rota round, and asked first.');
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({
      from: { id: 'story-9' },
      state: 'written',
      words: 'I ran the night handover myself.',
    });
    expect(made.world.writings).toHaveLength(2);
  });

  it('offers to keep what they typed into a draft before swapping away and back', async () => {
    const made = await looked();
    await made.app.fill();
    await made.app.writeDraft('e5');
    const changed = 'I swapped the ferry rota round. I trained two new deckhands that week.';
    made.app.swapDraft('e5', changed);
    made.world.written = { ok: true, words: 'I ran the night handover myself.', broken: [] };
    await made.app.writeDraft('e5');
    made.app.swapDraft('e5', 'I ran the night handover myself.');

    await made.app.fillDraft('e5', changed);
    expect(made.fields.find(({ id }) => id === 'e5')?.value).toBe(changed);
    expect(application(made.app.seen()).storyOffer).toEqual({
      facts: ['I trained two new deckhands that week'],
      source: 'edited-draft',
      state: 'offered',
    });
  });

  it('tells another question’s story beside what they left in the box before they swapped back', async () => {
    const third = story('story-5', 3, 'The fog came in, so I moved the crossing.', [], '');
    const made = await looked(
      (world) => {
        world.bank = [ON_THEME, ALSO_ON, third];
      },
      [
        ...FORM,
        field('e6', 'Tell us about a time you had to adapt quickly.', { kind: 'longText' }),
      ],
    );
    await made.app.writeDraft('e5');
    made.app.swapDraft('e5', 'I swapped the ferry rota round, and asked first.');
    await made.app.writeDraft('e5');
    made.app.swapDraft('e5', 'I ran the night handover myself.');
    expect(draftOf(made)?.from.id).toBe('story-7');
    await made.app.writeDraft('e6');
    expect(made.world.writings.at(-1)?.answering.shown?.beside).toEqual([
      'I swapped the ferry rota round, and asked first.',
    ]);
  });

  it('asks nothing more once a request fails or is given up: a swap puts the next story in as they told it', async () => {
    const failed = await looked((world) => {
      world.written = 'fails';
    });
    await failed.app.writeDraft('e5');
    failed.app.swapDraft('e5', ROTA);
    expect(draftOf(failed)).toMatchObject({
      from: { id: 'story-9' },
      state: 'own',
      words: HANDOVER,
    });
    await failed.app.writeDraft('e5');
    expect(failed.world.writings).toHaveLength(1);

    // Skipped while it was being written, then gone back to.
    const skipped = await looked((world) => {
      world.writingsHeld = [];
    });
    const writing = skipped.app.writeDraft('e5');
    await settled();
    skipped.app.skip('e5');
    for (const go of skipped.world.writingsHeld ?? []) go();
    await writing;
    skipped.app.swapDraft('e5', ROTA);
    expect(draftOf(skipped)).toMatchObject({
      from: { id: 'story-9' },
      state: 'own',
      words: HANDOVER,
    });
    expect(skipped.world.writings).toHaveLength(1);

    // Skipped before its request went.
    const early = await looked();
    const going = early.app.writeDraft('e5');
    early.app.skip('e5');
    await going;
    early.app.swapDraft('e5', ROTA);
    await early.app.writeDraft('e5');
    expect(draftOf(early)).toMatchObject({
      from: { id: 'story-9' },
      state: 'own',
      words: HANDOVER,
    });
    expect(early.world.writings).toEqual([]);
  });

  it('swaps between the stories as they told them without an AI, asking nothing', async () => {
    const made = await looked((world) => {
      world.heard = undefined;
    });
    expect(draftOf(made)).toMatchObject({ state: 'own', words: ROTA, swap: 'best' });
    made.app.swapDraft('e5', ROTA);
    expect(draftOf(made)).toMatchObject({ state: 'own', words: HANDOVER, swap: 'another' });
    expect(made.world.writings).toEqual([]);
  });

  it('doesn’t swap while a draft is being written', async () => {
    const made = await looked((world) => {
      world.writingsHeld = [];
    });
    const writing = made.app.writeDraft('e5');
    made.app.swapDraft('e5', '');
    expect(draftOf(made)).toMatchObject({ from: { id: 'story-7' }, state: 'writing' });
    // Once the request is on its way, too.
    await settled();
    made.app.swapDraft('e5', '');
    expect(draftOf(made)).toMatchObject({ from: { id: 'story-7' }, state: 'writing' });
    for (const go of made.world.writingsHeld ?? []) go();
    await writing;
    expect(draftOf(made)).toMatchObject({ from: { id: 'story-7' }, state: 'written' });
  });

  it('offers a swap only where another story fits, as the bank is at each look', async () => {
    const made = await looked((world) => {
      world.bank = [ON_THEME];
    });
    expect(draftOf(made)).not.toHaveProperty('swap');

    // Another story on its theme, kept since, fits too.
    made.world.bank = [ON_THEME, ALSO_ON];
    made.world.changed();
    await settled();
    expect(draftOf(made)).toMatchObject({ swap: 'best' });

    // And one deleted since doesn't.
    made.world.bank = [ON_THEME];
    made.world.changed();
    await settled();
    expect(draftOf(made)).not.toHaveProperty('swap');
  });

  it('never offers a swap on a draft from another shelf', async () => {
    const made = await looked(
      (world) => {
        world.bank = [1, 2].map((at) =>
          BankEntry.parse({
            ...ON_THEME,
            id: `how-${String(at)}`,
            createdAt: at,
            shelf: 'how-i-work',
            words: `I write the plan down before shift ${String(at)}.`,
            questionKinds: ['how-you-work'],
          }),
        );
      },
      [field('e5', 'What’s your working style?', { kind: 'longText', required: true })],
    );
    expect(draftOf(made)).toMatchObject({ from: { id: 'how-2', shelf: 'how-i-work' } });
    expect(draftOf(made)).not.toHaveProperty('swap');
  });
});
