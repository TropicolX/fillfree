import { describe, expect, it } from 'vitest';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { application, field, panel, PERSON, settled, TITLE } from './application-world';
import { cardNow } from './cards';

/* The side panel asking for a story first, on a form's "time when" question (SPEC 4.14). */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const TOLD = 'The ferry rota left the harbour short, so I swapped the shifts round.';
const ADDRESS = 'https://jobs.example/harbourline/deck-officer';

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
  it('asks for a story on the form’s “time when”, with sparks for it and where it could have been', async () => {
    const { app } = await filled();
    const seen = application(app.seen());

    expect(cardNow(seen.steps, seen.aside)?.question).toBe(DISAGREED);
    expect(seen.story).toMatchObject({ id: 'e5', question: DISAGREED, closed: false, told: '' });
    expect(seen.story?.sparks).toHaveLength(3);
    expect(seen.story?.wheres.choices.map(({ words }) => words)).toContain('Volunteering');
  });

  it('keeps who the people in it are, as they said on the card', async () => {
    const { app, world } = await filled();
    const people = [{ name: 'Tunde', as: 'a colleague' }];
    await app.keepStory({ words: TOLD, people });
    expect(world.stories.at(-1)?.[0].people).toEqual(people);
  });

  it('gives the card what the profile names, and its skills, as no one to ask about', async () => {
    const profile = Profile.parse({
      ...PERSON.profile,
      experience: [{ id: 'j1', company: 'Harbour Ferries', title: 'Deckhand' }],
      skills: [{ id: 'k1', name: 'Python' }],
    });
    const { app } = await filled(undefined, { ...PERSON, profile });
    expect(application(app.seen()).story?.known).toEqual(['Harbour Ferries', 'Python']);
  });

  it('keeps what it’s told as one entry, and closes to the question’s own card with the story', async () => {
    const { app, world } = await filled();

    await app.keepStory({ spark: 'A plan you pushed back on' });
    await app.keepStory({ spark: 'A plan you pushed back on', words: TOLD });
    await app.closeStory();

    expect(world.stories.map(([story, id]) => [story.label, story.words, id])).toEqual([
      // Named by the spark until it's told, then by what happened.
      ['A plan you pushed back on', '', undefined],
      ['The ferry rota left the harbour short', TOLD, 'story-1'],
    ]);
    // On the question's theme, for the Stories page's coverage.
    expect(world.stories.at(-1)?.[0].questionKinds).toEqual(['a-time-when', 'disagreement']);
    expect(application(app.seen()).story).toMatchObject({ id: 'e5', closed: true, told: TOLD });
  });

  it('takes out what they went back and took out, and who’s who with a name gone from it', async () => {
    const { app, world } = await filled();
    const people = [{ name: 'Tunde', as: 'a colleague' }];
    await app.keepStory({ spark: 'A plan you pushed back on', words: TOLD, people });
    await app.keepStory({ words: TOLD, ending: 'Shipped on time' });
    expect(world.stories.at(-1)?.[0]).toMatchObject({ taps: ['Shipped on time'], people });

    await app.keepStory({ words: TOLD, ending: undefined, people: undefined });
    expect(world.stories.at(-1)).toEqual([
      expect.objectContaining({ words: TOLD, taps: [], people: [] }),
      'story-1',
    ]);
  });

  it('carries on with the same entry after a fresh look, and stays closed once closed', async () => {
    const { app, world } = await filled();
    await app.keepStory({ words: TOLD });

    world.changed();
    await settled();
    await app.keepStory({ words: TOLD, ending: 'Shipped on time' });
    expect(world.stories.map(([, id]) => id)).toEqual([undefined, 'story-1']);

    await app.closeStory();
    world.changed();
    await settled();
    expect(application(app.seen()).story).toMatchObject({ closed: true, told: TOLD });
  });

  it('never loses what was told to a card shown again from its start, after a tab away', async () => {
    const { app, world } = await filled();
    await app.keepStory({ words: TOLD, ending: 'Shipped on time' });

    // Back from another tab, the card starts again, and its first step gives only a spark.
    world.changed();
    await settled();
    await app.keepStory({ spark: 'A plan you pushed back on' });

    expect(world.stories.at(-1)).toEqual([
      expect.objectContaining({
        label: 'The ferry rota left the harbour short',
        words: TOLD,
        taps: ['Shipped on time'],
      }),
      'story-1',
    ]);
    await app.closeStory();
    expect(application(app.seen()).story).toMatchObject({ told: TOLD });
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

  it('can hear a story only where the person has an AI, with who’s who, and hears none where it fails', async () => {
    const without = await filled();
    expect(application(without.app.seen()).story?.canHear).toBe(false);

    const { app, world } = await filled((each) => {
      each.hasAi = true;
      each.heard = ['rewrote the rota'];
    });
    expect(application(app.seen()).story?.canHear).toBe(true);
    const told = [{ name: 'Tunde', as: 'a colleague' }];
    expect(await app.hearStory(TOLD, told)).toEqual(['rewrote the rota']);
    world.heard = 'fails';
    expect(await app.hearStory(TOLD, [])).toEqual([]);
    expect(world.hearings).toEqual([TOLD, TOLD]);
    // With who the people in it are, as they said on the card.
    expect(world.heardWho).toEqual([told, []]);
    // No address was read here, so no application is named.
    expect(world.heardFor).toEqual([undefined, undefined]);
  });

  it('hears a story for the application it’s told at, as its request counts toward it', async () => {
    const { app, world } = await filled((each) => {
      each.hasAi = true;
      each.heard = ['rewrote the rota'];
      if (each.beside.is === 'application') {
        each.beside = { ...each.beside, address: `${ADDRESS}?utm_source=feed#apply` };
      }
    });

    await app.hearStory(TOLD, []);

    // The page as the tracker and the usage log key it, named by its title.
    expect(world.heardFor).toEqual([{ address: ADDRESS, title: TITLE }]);
  });

  it('turns the kind off where they say not to ask again, keeping what was told', async () => {
    const { app, world } = await filled();
    await app.keepStory({ words: TOLD });

    await app.turnOffStory();

    expect(world.turnedOff).toEqual(['a-time-when']);
    expect(application(app.seen()).story).toMatchObject({ closed: true, told: TOLD });
    expect(world.stories.map(([story]) => story.words)).toEqual([TOLD]);
  });
});
