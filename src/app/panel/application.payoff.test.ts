import { describe, expect, it } from 'vitest';
import type { Steps } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { application, field, panel, settled, TITLE } from './application-world';

/*
 * The story card's payoff (SPEC 4.14's story card, step 6; DESIGN 6): the question it was told
 * for, asked on its own card with a draft from the story just kept.
 */

const LED = 'Tell us about a time you took the lead on a project.';
const TOLD = 'The ferry rota left the harbour short, so I swapped the shifts round.';
const ADDRESS = 'https://jobs.example/harbourline/deck-officer';
/** The story as they told it, all of it in what was going on. */
const STORY: Steps = { started: { words: TOLD, by: 'them' }, did: null, ended: null };

const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e5', LED, { kind: 'longText', required: true }),
];

type World = ReturnType<typeof panel>['world'];

const HERE = {
  is: 'application',
  tabId: 7,
  frame: 'board',
  title: TITLE,
  fields: FORM(),
  address: ADDRESS,
} as const;

/** The panel beside the form, its story card asking, with the world as `before` sets it. */
async function asking(before: (world: World) => void = () => undefined) {
  const made = panel(FORM());
  made.world.beside = { ...HERE, fields: FORM() };
  // They have an AI, and the bank keeps what the card is told, as the real one does.
  made.world.hasAi = true;
  made.world.storiesInBank = true;
  before(made.world);
  made.app.start();
  await settled();
  return made;
}

const draftOf = ({ app }: Awaited<ReturnType<typeof asking>>) =>
  application(app.seen()).drafts.find(({ id }) => id === 'e5');

describe('the story card’s payoff', () => {
  it('drafts the question from the story just told, written once as its card shows', async () => {
    const made = await asking();
    expect(application(made.app.seen()).story).toMatchObject({ id: 'e5', closed: false });

    await made.app.tellStory(STORY, undefined);

    expect(application(made.app.seen()).story).toMatchObject({ closed: true, told: TOLD });
    expect(draftOf(made)).toEqual({
      id: 'e5',
      from: { id: 'story-1', name: 'The ferry rota left the harbour short', shelf: 'stories' },
      state: 'waiting',
      words: '',
      broken: [],
      covers: [],
    });
    expect(made.world.writings).toEqual([]);

    await made.app.writeDraft('e5');
    expect(
      made.world.writings.map(({ answering, application: at }) => [
        answering.question,
        answering.entry.id,
        answering.entry.words,
        at,
      ]),
    ).toEqual([[LED, 'story-1', TOLD, { address: ADDRESS, title: TITLE }]]);
    expect(draftOf(made)).toMatchObject({
      state: 'written',
      words: 'I swapped the ferry rota round.',
    });

    // A fresh look shows it as it was, and nothing is written again.
    made.world.changed();
    await settled();
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ state: 'written' });
    expect(made.world.writings).toHaveLength(1);
  });

  it('offers the story as they told it without an AI, asking nothing', async () => {
    const made = await asking((world) => {
      world.hasAi = false;
    });
    await made.app.tellStory(STORY, undefined);

    expect(draftOf(made)).toMatchObject({
      state: 'own',
      words: TOLD,
    });
    await made.app.writeDraft('e5');
    expect(made.world.writings).toEqual([]);
  });

  it('drafts nothing from the story where they’d rather type it themselves', async () => {
    const made = await asking();
    await made.app.typeStory(STORY, undefined);

    expect(application(made.app.seen()).story).toMatchObject({ closed: true, told: TOLD });
    expect(draftOf(made)).toBeUndefined();
    made.world.changed();
    await settled();
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toBeUndefined();
    expect(made.world.writings).toEqual([]);
  });

  it('leaves the card what they told it where the story wasn’t saved or isn’t in the bank', async () => {
    for (const before of [
      (world: World) => {
        world.cannotKeepStory = true;
      },
      (world: World) => {
        world.storiesInBank = false;
      },
    ]) {
      const made = await asking(before);
      await made.app.tellStory(STORY, undefined);

      expect(application(made.app.seen()).story).toMatchObject({ closed: true, told: TOLD });
      expect(draftOf(made)).toBeUndefined();
      expect(made.world.writings).toEqual([]);
    }
  });

  it('drafts nothing where nothing was told, and the card asks the question as it always has', async () => {
    const made = await asking();
    made.app.skipStory();

    expect(application(made.app.seen()).story).toMatchObject({ closed: true, told: '' });
    expect(draftOf(made)).toBeUndefined();
  });

  it('closes where it was told, and drafts there, where the panel moved to another tab meanwhile', async () => {
    const made = await asking((world) => {
      world.storiesHeld = [];
    });
    const closing = made.app.tellStory(STORY, undefined);

    // To another application asking the same, before the story is saved.
    made.world.beside = { ...HERE, tabId: 8, title: 'Purser at Berth 7 Ferries', fields: FORM() };
    made.world.changed();
    await settled();
    for (const go of made.world.storiesHeld ?? []) go();
    await closing;

    // Its story card is its own, still asking, with no draft.
    expect(application(made.app.seen())).toMatchObject({
      tabId: 8,
      story: { closed: false, told: '' },
    });
    expect(draftOf(made)).toBeUndefined();

    // Back, it's closed, with its question drafted from the story.
    made.world.beside = { ...HERE, fields: FORM() };
    made.world.changed();
    await settled();
    expect(application(made.app.seen()).story).toMatchObject({ closed: true, told: TOLD });
    expect(draftOf(made)).toMatchObject({ state: 'waiting' });
  });

  it('says nothing on the other tab’s card where the story couldn’t be kept', async () => {
    const made = await asking((world) => {
      world.storiesHeld = [];
    });
    const closing = made.app.tellStory(STORY, undefined);
    made.world.beside = { ...HERE, tabId: 8, title: 'Purser at Berth 7 Ferries', fields: FORM() };
    made.world.changed();
    await settled();
    // The store gives out as it's saved.
    made.world.cannotKeepStory = true;
    for (const go of made.world.storiesHeld ?? []) go();
    await closing;

    expect(application(made.app.seen())).toMatchObject({
      tabId: 8,
      story: { closed: false, told: '' },
      said: null,
    });
  });

  it('turns stories off on the card it was said on, with what they’d said, where the panel moved to another tab meanwhile', async () => {
    for (const [steps, told] of [
      [STORY, TOLD],
      [undefined, ''],
    ] as const) {
      const made = await asking((world) => {
        world.turningOffHeld = [];
      });
      const turning = made.app.turnOffStory(steps, undefined);
      made.world.beside = { ...HERE, tabId: 8, title: 'Purser at Berth 7 Ferries', fields: FORM() };
      made.world.changed();
      await settled();
      for (const go of made.world.turningOffHeld ?? []) go();
      await turning;

      expect(application(made.app.seen())).toMatchObject({
        tabId: 8,
        story: { closed: false, told: '' },
      });
      made.world.beside = { ...HERE, fields: FORM() };
      made.world.changed();
      await settled();
      expect(application(made.app.seen()).story).toMatchObject({ closed: true, told });
    }
  });
});
