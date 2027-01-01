import { describe, expect, it } from 'vitest';
import type { Answers } from '../../engine/plan';
import { Profile } from '../../profiles/profile';
import type { Moment } from '../../questions/choices/suggested';
import { application, field, panel, PERSON, settled } from './application-world';

/*
 * What the person's AI suggests could be tapped to tell a story (SPEC 4.14): asked for as the form
 * is read, once, and on the story card whenever it comes.
 */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const POSTING = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';
const MOMENTS: readonly Moment[] = [
  {
    about: 'The mate wanted to sail early and I didn’t',
    did: ['I rang the bridge', 'I asked the mate why', 'I checked the tide', 'I went with it'],
    ended: ['We sailed on time', 'We sailed late', 'The mate was right', 'Nobody was happy'],
  },
];
const DECKHAND: Answers = {
  ...PERSON,
  profile: Profile.parse({
    ...PERSON.profile,
    experience: [{ id: 'j1', company: 'Harbour Ferries', title: 'Deckhand', current: true }],
  }),
};

/** The panel once it has read a form with a "time when", at the job's posting, their AI held back. */
async function read({ hasAi = true, answers = DECKHAND } = {}) {
  const made = panel(
    [
      field('e1', 'First name'),
      field('e2', 'Last name'),
      field('e5', DISAGREED, { kind: 'longText', required: true }),
    ],
    answers,
  );
  const { world, app } = made;
  if (world.beside.is === 'application') world.beside = { ...world.beside, address: POSTING };
  const held: (() => void)[] = [];
  Object.assign(world, { hasAi, moments: MOMENTS, momentsHeld: held });
  app.start();
  await settled();
  const comes = () => {
    for (const go of held) go();
  };
  return { world, app, held, comes, story: () => application(app.seen()).story };
}

describe('what their AI suggests could be tapped', () => {
  it('is asked for as the form is read, once, for the job the story is taken to be at', async () => {
    const { app, world, comes, story } = await read();

    expect(world.momentsAsked).toEqual([[DISAGREED, 'Deckhand at Harbour Ferries']]);
    expect(world.askedFor.filter(([what]) => what === 'moments')).toEqual([
      ['moments', expect.objectContaining({ address: POSTING })],
    ]);
    // Another look while they're still to come asks no more.
    world.changed();
    await settled();
    expect(story()?.theirs).toEqual([]);
    comes();
    await settled();
    expect(story()?.theirs).toEqual(MOMENTS);

    world.changed();
    await settled();
    await app.fill();
    expect(story()?.theirs).toEqual(MOMENTS);
    expect(world.momentsAsked).toHaveLength(1);
  });

  it('is on the card where it comes while a run fills the form', async () => {
    const { app, world, comes, story } = await read();
    world.beforeFill = (id) => {
      if (id === 'e1') comes();
    };
    await app.fill();
    expect(story()?.theirs).toEqual(MOMENTS);
  });

  it('is on its own application’s card alone', async () => {
    const { world, comes, story } = await read();
    const here = world.beside;
    if (here.is !== 'application') throw new Error('No form');
    world.beside = { ...here, tabId: 8, title: 'Purser at Kelp Ferries' };
    world.momentsHeld = [];
    world.changed();
    await settled();
    comes();
    await settled();
    expect(story()?.theirs).toEqual([]);

    world.beside = here;
    world.changed();
    await settled();
    expect(story()?.theirs).toEqual(MOMENTS);
    expect(world.momentsAsked).toHaveLength(2);
  });

  it('is asked for once they’ve a resume, where they had none as the form was read', async () => {
    const answers: Answers = { ...DECKHAND, profile: undefined };
    const { world, comes, story } = await read({ answers });
    expect(world.momentsAsked).toEqual([]);

    answers.profile = DECKHAND.profile;
    world.changed();
    await settled();
    comes();
    await settled();
    expect(world.momentsAsked).toEqual([[DISAGREED, 'Deckhand at Harbour Ferries']]);
    expect(story()?.theirs).toEqual(MOMENTS);
  });

  it('is asked for again for another profile, and never the last one’s', async () => {
    const answers = { ...DECKHAND };
    const { world, held, comes, story } = await read({ answers });
    const first = held.splice(0);
    answers.profile = Profile.parse({ ...DECKHAND.profile, id: 'another' });
    world.changed();
    await settled();
    expect(world.momentsAsked).toHaveLength(2);
    // The first one's come late, and aren't this one's.
    for (const go of first) go();
    await settled();
    expect(story()?.theirs).toEqual([]);
    comes();
    await settled();
    expect(story()?.theirs).toEqual(MOMENTS);

    // They're off the card as the profile changes, before the next have come.
    answers.profile = DECKHAND.profile;
    world.changed();
    await settled();
    expect(story()?.theirs).toEqual([]);
  });

  it('is never asked for without an AI, nor for a card that’s closed', async () => {
    const without = await read({ hasAi: false });
    expect(without.world.momentsAsked).toEqual([]);

    without.app.skipStory();
    without.world.hasAi = true;
    without.world.changed();
    await settled();
    expect(without.story()).toMatchObject({ closed: true, writes: true });
    expect(without.world.momentsAsked).toEqual([]);
  });

  it('is off the card once they have no AI here', async () => {
    const { world, comes, story } = await read();
    comes();
    await settled();
    world.hasAi = false;
    world.changed();
    await settled();
    expect(story()?.theirs).toEqual([]);
  });

  it('is nothing where their AI fails, and the card is as it was', async () => {
    const { world, comes, story } = await read();
    world.moments = 'fails';
    comes();
    await settled();
    expect(story()).toMatchObject({ closed: false, theirs: [] });
    world.changed();
    await settled();
    expect(world.momentsAsked).toHaveLength(1);
  });
});
