import { describe, expect, it } from 'vitest';
import type { Steps } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { ownChoices } from '../../questions/choices/choices';
import { workAt } from '../../questions/choices/line-of-work';
import { application, field, panel, PERSON, settled, TITLE } from './application-world';
import { cardNow } from './cards';
import type { Begun } from './three-taps';

/* The side panel asking for a story first, on a form's "time when" question (SPEC 4.14). */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const TOLD = 'The ferry rota left the harbour short, so I swapped the shifts round.';

/** A story in their own words, all of it in what was going on. */
const said = (words: string): Steps => ({
  started: { words, by: 'them' },
  did: null,
  ended: null,
});
/** And one from three taps. */
const TAPPED: Steps = {
  started: { words: 'I disagreed on how to build it', by: 'tap' },
  did: { words: 'I rang him', by: 'tap' },
  ended: { words: 'He was right', by: 'tap' },
};

const DECKHAND = Profile.parse({
  ...PERSON.profile,
  experience: [{ id: 'j1', company: 'Harbour Ferries', title: 'Backend Developer' }],
  skills: [{ id: 'k1', name: 'Python' }],
});

/** A form the profile fills one field of, leaving a "time when" for the person. */
const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e5', DISAGREED, { kind: 'longText', required: true }),
];

/** The panel once a run has filled what the profile answers, after `before` sets the world. */
async function filled(
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
  answers = PERSON,
) {
  const made = panel(FORM(), answers);
  before(made.world);
  made.app.start();
  await settled();
  await made.app.fill();
  return made;
}

describe('the story card in the side panel', () => {
  it('asks for a story on the form’s “time when”, with choices for it and where it could have been', async () => {
    const { app } = await filled();
    const seen = application(app.seen());

    expect(cardNow(seen.steps, seen.aside)?.question).toBe(DISAGREED);
    expect(seen.story).toMatchObject({ id: 'e5', question: DISAGREED, closed: false, told: '' });
    expect(seen.story?.choicesAt({ where: undefined, about: undefined })).toEqual({
      started: ownChoices(DISAGREED).about,
      did: ownChoices(DISAGREED).did,
      ended: ownChoices(DISAGREED).ended,
    });
    expect(seen.story?.wheres.choices.map(({ words }) => words)).toContain('Volunteering');
  });

  it('takes it to be at the job they have, with that work’s choices', async () => {
    const { app } = await filled(undefined, { ...PERSON, profile: DECKHAND });
    const story = application(app.seen()).story;
    expect(story?.wheres.first).toBe('job:Harbour Ferries');
    const where = story?.wheres.whereOf('job:Harbour Ferries');
    expect(story?.choicesAt({ where, about: undefined }).started).toEqual(
      ownChoices(DISAGREED, { work: workAt(where, DECKHAND) }).about,
    );
    // What the profile names, and its skills: nobody, where they say one themselves.
    expect(story?.known).toEqual(['Harbour Ferries', 'Python']);
  });

  it('says whether their AI writes it', async () => {
    for (const hasAi of [true, false]) {
      const { app } = await filled((world) => {
        world.hasAi = hasAi;
      });
      expect(application(app.seen()).story?.writes).toBe(hasAi);
    }
  });

  it('keeps what it’s told as one entry, its steps apart, and closes to the question’s own card', async () => {
    const { app, world } = await filled();

    await app.tellStory(TAPPED, { kind: 'job', name: 'Harbour Ferries' });

    expect(world.stories).toEqual([
      [
        expect.objectContaining({
          label: 'I disagreed on how to build it',
          words: 'I disagreed on how to build it. I rang him. He was right.',
          where: { kind: 'job', name: 'Harbour Ferries' },
          steps: TAPPED,
          // On the question's theme, for the Stories page's coverage.
          questionKinds: ['a-time-when', 'disagreement'],
        }),
        undefined,
      ],
    ]);
    expect(application(app.seen()).story).toMatchObject({
      id: 'e5',
      closed: true,
      told: 'I disagreed on how to build it. I rang him. He was right.',
    });
  });

  it('says nobody’s name in what they said themselves, but for what their profile names', async () => {
    const { app, world } = await filled(undefined, { ...PERSON, profile: DECKHAND });
    const words = 'I rang Femi at Harbour Ferries about the Python script.';
    await app.tellStory(said(words), undefined);
    expect(world.stories.at(-1)?.[0]).toMatchObject({
      words,
      where: null,
      people: [{ name: 'Femi', as: 'someone' }],
    });
  });

  it('stays closed after a fresh look, with what it was told', async () => {
    const { app, world } = await filled();
    await app.tellStory(said(TOLD), undefined);

    world.changed();
    await settled();
    expect(application(app.seen()).story).toMatchObject({ closed: true, told: TOLD });
    // And skipped, with nothing told.
    const skipped = await filled();
    skipped.app.skipStory();
    skipped.world.changed();
    await settled();
    expect(application(skipped.app.seen()).story).toMatchObject({ closed: true, told: '' });
    expect(skipped.world.stories).toEqual([]);
  });

  it('holds the card as they left it, for when they’re back from another tab', async () => {
    const { app, world } = await filled();
    const begun = {
      telling: {
        kind: 'disagreement',
        given: { started: TAPPED.started ?? undefined },
        passed: [],
      },
      typed: { did: 'I rang' },
      place: 'school',
      isLate: false,
    } as Begun;
    const story = () => application(app.seen()).story;
    expect(story()?.begun()).toBeUndefined();
    const before = story();
    app.holdStory(begun);
    // At once, with no new look: another card can take its place for a while.
    expect(before?.begun()).toEqual(begun);

    world.beside = { is: 'application', tabId: 8, frame: 'board', title: 'Purser', fields: FORM() };
    world.changed();
    await settled();
    // Another application's card is its own.
    expect(story()).toMatchObject({ closed: false });
    expect(story()?.begun()).toBeUndefined();
    world.beside = { is: 'application', tabId: 7, frame: 'board', title: TITLE, fields: FORM() };
    world.changed();
    await settled();
    expect(story()?.begun()).toEqual(begun);

    // Told, it's let go, and nothing of a card that's closed is held.
    await app.tellStory(TAPPED, undefined);
    app.holdStory(begun);
    world.changed();
    await settled();
    expect(story()).toMatchObject({ closed: true });
    expect(story()?.begun()).toBeUndefined();
  });

  it('gives their own words to the question’s card where they’d rather write it', async () => {
    const { app, world } = await filled();
    await app.typeStory(said(TOLD), undefined);
    expect(world.stories.map(([story]) => story.words)).toEqual([TOLD]);
    expect(application(app.seen()).story).toMatchObject({ closed: true, told: TOLD });

    const bare = await filled();
    await bare.app.typeStory(undefined, undefined);
    expect(bare.world.stories).toEqual([]);
    expect(application(bare.app.seen()).story).toMatchObject({ closed: true, told: '' });
  });

  it('asks for none where the bank can’t be read, or the kind is turned off, and the card still asks', async () => {
    for (const before of [
      (world: ReturnType<typeof panel>['world']) => {
        world.bank = 'unreadable';
      },
      (world: ReturnType<typeof panel>['world']) => {
        world.notAsked = ['a-time-when'];
      },
    ]) {
      const { app } = await filled(before);
      const seen = application(app.seen());

      expect(seen.story).toBeNull();
      expect(cardNow(seen.steps, seen.aside)?.question).toBe(DISAGREED);
    }
  });

  it('asks for none on a question fillfree never guesses, whatever its wording reads as', async () => {
    // Each reads as a "time when" ("give an example", "the biggest… you"), and its field is one
    // fillfree never guesses: the card asks it, and no story card does.
    for (const question of [
      'What is the biggest weakness you have?',
      'Give an example of your salary expectations.',
    ]) {
      const made = panel([
        field('e1', 'First name'),
        field('e5', question, { kind: 'longText', required: true }),
      ]);
      made.app.start();
      await settled();
      await made.app.fill();
      const seen = application(made.app.seen());

      expect(seen.story, question).toBeNull();
      expect(cardNow(seen.steps, seen.aside)?.question).toBe(question);
    }
  });

  it('turns the kind off where they say not to ask again', async () => {
    const { app, world } = await filled();

    await app.turnOffStory(undefined, undefined);

    expect(world.turnedOff).toEqual(['a-time-when']);
    expect(application(app.seen()).story).toMatchObject({ closed: true, told: '' });
    expect(world.stories).toEqual([]);
  });

  it('stays as it was, and says it’ll ask again, where turning the kind off can’t be kept', async () => {
    const { app, world } = await filled();
    world.cannotTurnOff = true;

    await app.turnOffStory(said(TOLD), undefined);

    const seen = application(app.seen());
    expect(seen.story?.closed).toBe(false);
    expect(seen.said).toEqual({ id: 'e5', what: 'still-asked' });
    expect(world.stories).toEqual([]);
  });

  it('offers a story it couldn’t keep to the question’s card all the same, and says it isn’t kept', async () => {
    const { app, world } = await filled();
    world.cannotKeepStory = true;

    await app.tellStory(said(TOLD), undefined);

    const seen = application(app.seen());
    expect(seen.story).toMatchObject({ closed: true, told: TOLD });
    expect(seen.said).toEqual({ id: 'e5', what: 'story-unkept' });
  });

  it('keeps what they’d said in their own words as the kind’s turned off', async () => {
    const { app, world } = await filled();

    await app.turnOffStory(said(TOLD), undefined);

    expect(world.turnedOff).toEqual(['a-time-when']);
    expect(application(app.seen()).story).toMatchObject({ closed: true, told: TOLD });
    expect(world.stories.map(([story]) => story.words)).toEqual([TOLD]);
  });
});
