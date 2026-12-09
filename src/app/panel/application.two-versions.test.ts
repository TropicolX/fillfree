import { afterEach, describe, expect, it, vi } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { voiceFor, voiceLines } from '../../writing/voice';
import { application, field, panel, PERSON, settled, TITLE, versionOf } from './application-world';

/*
 * The first three drafts as two versions to pick from (SPEC 4.14's "two short versions with
 * "which sounds more like you?""; DESIGN 6, "Two versions, the first three times").
 */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const ROTA = 'The ferry rota left the harbour short, so I swapped the shifts round.';
const HANDOVER = 'The night crew was short, so I ran the handover myself.';
const SHORT = 'Short sentences, 12 words or fewer.';
const LONG = 'Long sentences, more than 20 words.';

const FORM = (question = DISAGREED): Field[] => [
  field('e1', 'First name'),
  field('e5', question, { kind: 'longText', required: true }),
];

/** A ready story of theirs: the older one is on the question's theme, so it's the best fit. */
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

/**
 * The panel beside the form, looked at once, as someone who has seen no card of two yet, with
 * the world as `before` sets it.
 */
async function looked(
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
  form = FORM(),
  answers = PERSON,
) {
  const fields = form.map((each) => ({ ...each }));
  const made = panel(fields, answers);
  made.world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields };
  made.world.bank = [ON_THEME, ALSO_ON];
  // They have an AI.
  made.world.heard = [];
  made.world.twoShown = 0;
  before(made.world);
  made.app.start();
  await settled();
  return made;
}

const draftOf = (made: Awaited<ReturnType<typeof looked>>) =>
  application(made.app.seen()).drafts.find(({ id }) => id === 'e5');

/** Which end comes first: the low end (short, contractions…) where `random` is under a half. */
const firstEnd = (random: number) => vi.spyOn(Math, 'random').mockReturnValue(random);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('two versions on a question’s card', () => {
  it('writes the first draft as two that differ in one trait, in one request, and counts the card once', async () => {
    firstEnd(0.9);
    const made = await looked();

    await made.app.writeDraft('e5');

    expect(made.world.writings).toEqual([]);
    expect(made.world.twoWritings.map(({ answering, versions }) => [answering, versions])).toEqual([
      [
        {
          question: DISAGREED,
          entry: ON_THEME,
          polish: 'polish',
          jobs: { now: [], left: [] },
          named: [],
        },
        [LONG, SHORT],
      ],
    ]);
    expect(draftOf(made)).toEqual({
      id: 'e5',
      from: { id: 'story-7', name: 'Swapped the ferry rota', shelf: 'stories' },
      state: 'two',
      words: '',
      broken: [],
      swap: 'best',
      two: [
        { words: `I ran the handover. (${LONG})`, broken: [], end: { sentences: 'long' } },
        { words: `I ran the handover. (${SHORT})`, broken: [], end: { sentences: 'short' } },
      ],
    });
    expect(made.world.twoShown).toBe(1);
  });

  it('puts the low end first or second, at random', async () => {
    firstEnd(0.1);
    const made = await looked();
    await made.app.writeDraft('e5');
    expect(made.world.twoWritings[0]?.versions).toEqual([SHORT, LONG]);
  });

  it('leaves the trait out of how they write, where it’s one their writing shows', async () => {
    firstEnd(0.1);
    const writer = {
      ...PERSON,
      profile: Profile.parse({
        ...PERSON.profile,
        summary:
          'I run the night crossings. I check the ropes first. I keep the rota fair. I fix what breaks. I train the new crew.',
      }),
    };
    const chosen = { contractions: 'use', tone: 'everyday', self: 'i' } as const;
    // Their writing shows short sentences: the one trait left, which the two then differ in.
    expect(voiceLines(voiceFor(writer.profile, [ON_THEME, ALSO_ON]), chosen)[0]).toMatch(
      /^Short sentences, about \d+ words each\.$/,
    );
    const made = await looked(
      (world) => {
        world.chosen = chosen;
      },
      FORM(),
      writer,
    );

    await made.app.writeDraft('e5');

    const [asked] = made.world.twoWritings;
    expect(asked?.versions).toEqual([SHORT, LONG]);
    expect(asked?.answering.voice).toEqual([
      'Uses contractions.',
      'Everyday words.',
      'Says “I”, rarely “we”.',
    ]);
  });

  it('keeps a pick as their choice and its version as the draft, then has one draft a story', async () => {
    firstEnd(0.1);
    const made = await looked();
    await made.app.writeDraft('e5');

    made.app.pickVersion('e5', 1);
    expect(draftOf(made)).toMatchObject({
      from: { id: 'story-7' },
      state: 'written',
      words: `I ran the handover. (${LONG})`,
    });
    expect(draftOf(made)).not.toHaveProperty('two');
    await settled();
    expect(made.world.versionPicks).toEqual([{ sentences: 'long' }]);
    expect(draftOf(made)?.learned).toEqual({ sentences: 'long' });

    // Another story now is one draft, written as they picked.
    made.app.swapDraft('e5', `I ran the handover. (${LONG})`);
    await made.app.writeDraft('e5');
    expect(made.world.twoWritings).toHaveLength(1);
    expect(
      made.world.writings.map(({ answering }) => [answering.entry.id, answering.voice]),
    ).toEqual([['story-9', [LONG]]]);
    expect(made.world.twoShown).toBe(1);
  });

  it('writes another story as two the same way before a pick, uncounted, and after it shows its version at the picked end', async () => {
    firstEnd(0.1);
    const made = await looked();
    await made.app.writeDraft('e5');

    made.app.swapDraft('e5', '');
    firstEnd(0.9);
    await made.app.writeDraft('e5');
    expect(
      made.world.twoWritings.map(({ answering, versions }) => [answering.entry.id, versions]),
    ).toEqual([
      ['story-7', [SHORT, LONG]],
      ['story-9', [SHORT, LONG]],
    ]);
    expect(made.world.twoShown).toBe(1);

    // They pick the short one of the second story, and swap back: the first story's short one,
    // with nothing more asked.
    made.app.pickVersion('e5', 0);
    made.app.swapDraft('e5', `I ran the handover. (${SHORT})`);
    expect(draftOf(made)).toMatchObject({
      from: { id: 'story-7' },
      state: 'written',
      words: `I ran the handover. (${SHORT})`,
    });
    expect(draftOf(made)).not.toHaveProperty('two');
    expect(draftOf(made)).not.toHaveProperty('box');
    expect(made.world.twoWritings).toHaveLength(2);
    expect(made.world.writings).toEqual([]);
  });

  it('writes one draft once three cards have shown two, where no trait is left, or where the question wants more words', async () => {
    const seenThree = await looked((world) => {
      world.twoShown = 3;
    });
    await seenThree.app.writeDraft('e5');

    const allChosen = await looked((world) => {
      world.chosen = { sentences: 'medium', contractions: 'use', tone: 'everyday', self: 'we' };
    });
    await allChosen.app.writeDraft('e5');

    const long = await looked(
      () => undefined,
      FORM('Tell us about a time you disagreed with a teammate, in at least 150 words.'),
    );
    await long.app.writeDraft('e5');

    for (const made of [seenThree, allChosen, long]) {
      expect(made.world.twoWritings).toEqual([]);
      expect(made.world.writings).toHaveLength(1);
      expect(draftOf(made)?.state).toBe('written');
    }
  });

  it('takes the one version code takes, uncounted, and their own words where it takes neither or the request fails', async () => {
    firstEnd(0.1);
    const refused = { ok: false, why: 'a list' } as const;
    const one = await looked((world) => {
      world.twoWritten = (versions) => [refused, versionOf(versions[1])];
    });
    await one.app.writeDraft('e5');
    expect(draftOf(one)).toMatchObject({
      state: 'written',
      words: `I ran the handover. (${LONG})`,
    });
    expect(draftOf(one)).not.toHaveProperty('two');
    expect(one.world.twoShown).toBe(0);

    const neither = await looked((world) => {
      world.twoWritten = () => [refused, refused];
    });
    await neither.app.writeDraft('e5');
    expect(draftOf(neither)).toMatchObject({ state: 'own', words: ROTA });

    const fails = await looked((world) => {
      world.twoWritten = 'fails';
    });
    await fails.app.writeDraft('e5');
    expect(draftOf(fails)).toMatchObject({ state: 'own', words: ROTA });
    expect(fails.world.twoShown).toBe(0);
  });

  it('says nothing it learned where the pick can’t be kept, and the version is still the draft', async () => {
    const made = await looked((world) => {
      world.cannotPick = true;
    });
    await made.app.writeDraft('e5');
    made.app.pickVersion('e5', 0);
    await settled();
    expect(draftOf(made)?.state).toBe('written');
    expect(draftOf(made)).not.toHaveProperty('learned');
  });

  it('lets the request go when its card is skipped, and the story as told is its draft after', async () => {
    const made = await looked((world) => {
      world.writingsHeld = [];
    });
    const writing = made.app.writeDraft('e5');
    await settled();
    made.app.skip('e5');
    for (const go of made.world.writingsHeld ?? []) go();
    await writing;
    expect(made.world.twoWritings).toHaveLength(1);
    expect(draftOf(made)).toMatchObject({ state: 'own', words: ROTA });
    expect(made.world.twoShown).toBe(0);
  });
});
