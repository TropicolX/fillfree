import { afterEach, describe, expect, it, vi } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { application, field, panel, settled, TITLE, versionOf } from './application-world';

/*
 * "Not quite me" on a draft their AI wrote (SPEC 4.14; DESIGN 6): one reason, kept as their choice
 * as a pick is, and the draft written again from the same story, or their own words for "Not true".
 */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const WRITTEN = 'I swapped the ferry rota round.';
const AGAIN = 'I told her the rota was wrong, and we fixed it.';
const ROTA = 'The ferry rota left the harbour short, so I swapped the shifts round.';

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
  words: ROTA,
  questionKinds: ['a-time-when', 'disagreement'],
});

/** The panel beside the form, with an AI to write with, its draft written once. */
async function written(
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
) {
  const made = panel(FORM());
  made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: FORM() };
  made.world.bank = [STORY];
  made.world.heard = [];
  before(made.world);
  made.app.start();
  await settled();
  await made.app.writeDraft('e5');
  made.world.written = { ok: true, words: AGAIN, broken: [] };
  return made;
}

/** Another story of theirs on the same theme, for "Use another story". */
const OTHER = BankEntry.parse({
  ...STORY,
  id: 'story-8',
  label: 'Pushed back on the tide tables',
  words: 'The tide tables were a day out, so I told the skipper and we checked them again.',
});

const draftOf = (made: Awaited<ReturnType<typeof written>>) =>
  application(made.app.seen()).drafts.find(({ id }) => id === 'e5');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('“Not quite me” on a draft', () => {
  it('takes “too formal” as everyday words, then writes it again from the same story, saying what they found', async () => {
    const made = await written();
    expect(draftOf(made)).toMatchObject({ state: 'written', words: WRITTEN });

    const pressed = made.app.notQuite('e5', 'formal');
    // It says it's writing again at once, and the card takes no more reasons.
    expect(draftOf(made)).toMatchObject({
      state: 'writing',
      notQuite: { reason: 'formal', taught: false },
    });
    await pressed;
    expect(made.world.chosen).toEqual({ tone: 'everyday' });
    // Kept: what it learned is said, and the card asks for the draft again as it waits.
    expect(draftOf(made)).toMatchObject({
      state: 'waiting',
      notQuite: { reason: 'formal', taught: true },
    });

    await made.app.writeDraft('e5');
    expect(made.world.writings).toHaveLength(2);
    const again = made.world.writings[1]?.answering;
    expect(again).toMatchObject({ question: DISAGREED, entry: { id: 'story-7' }, found: 'formal' });
    expect(again?.voice).toContain('Everyday words.');
    expect(made.world.writings[0]?.answering).not.toHaveProperty('found');
    expect(draftOf(made)).toMatchObject({
      state: 'written',
      words: AGAIN,
      notQuite: { reason: 'formal', taught: true },
    });
  });

  it('takes “too long” as sentences a band shorter than they chose', async () => {
    const made = await written((world) => {
      world.chosen = { sentences: 'long' };
    });
    await made.app.notQuite('e5', 'long');
    expect(made.world.chosen).toEqual({ sentences: 'medium' });

    await made.app.writeDraft('e5');
    const again = made.world.writings[1]?.answering;
    expect(again?.found).toBe('long');
    expect(again?.voice).toEqual(
      expect.arrayContaining([expect.stringMatching(/^Medium sentences/u)]),
    );
  });

  it('takes “too much” as keeping closer to how they said it, in the request too', async () => {
    const made = await written();
    await made.app.notQuite('e5', 'much');
    expect(made.world.polish).toBe('close');

    await made.app.writeDraft('e5');
    expect(made.world.writings[1]?.answering).toMatchObject({ polish: 'close', found: 'much' });
  });

  it('takes “not true” as their own words in the box at once, with no request', async () => {
    const made = await written();
    const pressed = made.app.notQuite('e5', 'untrue');
    expect(draftOf(made)).toMatchObject({
      state: 'own',
      words: ROTA,
      notQuite: { reason: 'untrue', taught: false },
    });
    await pressed;
    await settled();

    expect(made.world.polish).toBe('close');
    expect(draftOf(made)).toMatchObject({
      state: 'own',
      words: ROTA,
      notQuite: { reason: 'untrue', taught: true },
    });
    expect(made.world.writings).toHaveLength(1);
  });

  it('takes “not true” as their story with how it ended, where they tapped it', async () => {
    const made = await written((world) => {
      world.bank = [BankEntry.parse({ ...STORY, taps: ['Late but better'] })];
    });
    void made.app.notQuite('e5', 'untrue');
    expect(draftOf(made)).toMatchObject({
      state: 'own',
      words: `${ROTA} It was late, but better.`,
    });
    await settled();
  });

  it('takes one reason a card', async () => {
    const made = await written();
    await made.app.notQuite('e5', 'formal');
    await made.app.writeDraft('e5');

    await made.app.notQuite('e5', 'long');
    await made.app.writeDraft('e5');
    expect(made.world.chosen).toEqual({ tone: 'everyday' });
    expect(made.world.writings).toHaveLength(2);
    expect(draftOf(made)).toMatchObject({ state: 'written', notQuite: { reason: 'formal' } });
  });

  it('keeps its reason on a story swapped to, so the card takes no other', async () => {
    const made = await written((world) => {
      world.bank = [STORY, OTHER];
    });
    const was = draftOf(made)?.from.id;
    await made.app.notQuite('e5', 'formal');
    await made.app.writeDraft('e5');

    made.app.swapDraft('e5', AGAIN);
    expect(draftOf(made)?.from.id).not.toBe(was);
    expect(draftOf(made)).toMatchObject({ state: 'waiting', notQuite: { reason: 'formal' } });
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ state: 'written', notQuite: { reason: 'formal' } });
    // A first draft of the other story: what they found was about the last one.
    expect(made.world.writings).toHaveLength(3);
    expect(made.world.writings[2]?.answering).not.toHaveProperty('found');
  });

  it('replaces what they left in the box of a story swapped back to', async () => {
    const LEFT = 'I raised the rota with my manager before the night run.';
    for (const reason of ['untrue', 'formal'] as const) {
      const made = await written((world) => {
        world.bank = [STORY, OTHER];
      });
      const first = [STORY, OTHER].find(({ id }) => id === draftOf(made)?.from.id);
      made.app.swapDraft('e5', LEFT);
      await made.app.writeDraft('e5');
      made.app.swapDraft('e5', '');
      expect(draftOf(made)).toMatchObject({ state: 'written', box: LEFT });

      await made.app.notQuite('e5', reason);
      await made.app.writeDraft('e5');
      expect(draftOf(made), reason).not.toHaveProperty('box');
      expect(draftOf(made)?.words, reason).toBe(reason === 'untrue' ? first?.words : AGAIN);
    }
  });

  it('writes it again where the choice can’t be kept, saying nothing of what it learned', async () => {
    const made = await written((world) => {
      world.cannotPick = true;
    });
    await made.app.notQuite('e5', 'formal');
    expect(made.world.chosen).toEqual({});

    await made.app.writeDraft('e5');
    expect(made.world.writings[1]?.answering.found).toBe('formal');
    expect(draftOf(made)).toMatchObject({
      state: 'written',
      words: AGAIN,
      notQuite: { reason: 'formal', taught: false },
    });
  });

  it('puts their own words in the box where the request to write it again fails', async () => {
    const made = await written();
    made.world.written = 'fails';
    await made.app.notQuite('e5', 'formal');
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({
      state: 'own',
      words: ROTA,
      notQuite: { reason: 'formal', taught: true },
    });
  });

  it('writes it again as one draft, where the card could still have asked for two', async () => {
    // The first request asked for two, and code took only one: the card wasn't counted.
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const refused = { ok: false, why: 'a list' } as const;
    const made = await written((world) => {
      world.twoShown = 0;
      world.twoWritten = (versions) => [refused, versionOf(versions[1])];
    });
    expect(made.world.twoWritings).toHaveLength(1);
    expect(draftOf(made)?.state).toBe('written');

    await made.app.notQuite('e5', 'formal');
    await made.app.writeDraft('e5');
    expect(made.world.twoWritings).toHaveLength(1);
    expect(made.world.writings.map(({ answering }) => answering.found)).toEqual(['formal']);
  });

  it('isn’t taken on their own words, where there’s no AI', async () => {
    const made = await written((world) => {
      world.heard = undefined;
    });
    expect(draftOf(made)?.state).toBe('own');
    await made.app.notQuite('e5', 'formal');
    expect(made.world.chosen).toEqual({});
    expect(draftOf(made)).not.toHaveProperty('notQuite');
  });
});
