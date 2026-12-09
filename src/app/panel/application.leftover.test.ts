import { describe, expect, it } from 'vitest';
import type { Field } from '../../page/snapshot/fields';
import type { Answers } from '../../engine/plan';
import { Profile } from '../../profiles/profile';
import { application, field, opened, PERSON } from './application-world';
import { cardNow } from './cards';

/*
 * The side panel's check before an answer goes in (SPEC 4.14's company names): never one that
 * names another company they're applying to, unless they've worked there.
 */

const WATER = 'What draws you to working on the water?';
const ASKED = (): Field[] => [field('e1', 'First name'), field('e2', WATER, { kind: 'longText' })];
const ADDRESS = 'https://jobs.lever.co/coastal-crossings/abc/apply';
const COASTAL = { name: 'Coastal Crossings', names: ['Coastal Crossings', 'coastal-crossings'] };

/** The panel beside Coastal Crossings's form, filled as far as the profile goes. */
async function beside(
  theirs: { applying: string[]; worked: string[] } | 'unreadable',
  answers: Answers = PERSON,
) {
  const made = await opened(ASKED(), answers);
  const { world } = made;
  if (world.beside.is === 'application') world.beside = { ...world.beside, address: ADDRESS };
  world.companies[ADDRESS] = COASTAL;
  world.theirs = theirs;
  await made.app.again();
  await made.app.fill();
  return made;
}

describe('an answer on a card, checked before it goes in', () => {
  const theirs = { applying: ['Harbour Ferries', 'Coastal Crossings'], worked: ['Pier Cafe'] };

  it('isn’t put in where it names another company they’re applying to, nor kept', async () => {
    const { app, world } = await beside(theirs);
    expect(application(app.seen()).leftover).toEqual({ ...theirs, company: COASTAL });
    // Read leaving out this page's own application, which is never "another".
    expect(world.theirsLeaving.at(-1)).toBe(ADDRESS);

    await app.answer('e2', 'Harbour Ferries runs the crossing I grew up on.');

    expect(world.fills).toEqual(['e1']);
    expect(world.keptAnswers).toEqual([]);
    const { steps, aside } = application(app.seen());
    expect(cardNow(steps, aside)?.question).toBe(WATER);
  });

  it('is put in where it names one they’ve worked at, or the company it’s for', async () => {
    const { app, world } = await beside(theirs);

    await app.answer('e2', 'Pier Cafe taught me knots, and Coastal Crossings has the boats.');

    expect(world.fills).toEqual(['e1', 'e2']);
  });

  it('counts the jobs on the profile in use as theirs, whatever else is read', async () => {
    const profile = Profile.parse({
      ...PERSON.profile,
      experience: [
        {
          id: 'j1',
          company: 'Harbour Ferries',
          title: 'Deckhand',
          start: '2021-04',
          end: '2024-03',
          current: false,
          highlights: [],
        },
      ],
    });
    const { app, world } = await beside(
      { applying: ['Harbour Ferries'], worked: [] },
      { ...PERSON, profile },
    );

    await app.answer('e2', 'Three years at Harbour Ferries taught me the crossing.');

    expect(world.fills).toEqual(['e1', 'e2']);
  });

  it('isn’t checked where whose names count can’t be read', async () => {
    const { app, world } = await beside('unreadable');
    expect(application(app.seen()).leftover).toBeNull();

    await app.answer('e2', 'Harbour Ferries runs the crossing I grew up on.');

    expect(world.fills).toEqual(['e1', 'e2']);
  });

  it('reads every job of theirs for a kept answer it offers, not only the profile’s', async () => {
    const made = await opened(ASKED());
    const { app, world } = made;
    if (world.beside.is === 'application') world.beside = { ...world.beside, address: ADDRESS };
    world.companies[ADDRESS] = COASTAL;
    // A story of theirs happened at Night Ferries, which no profile has.
    world.theirs = { applying: [], worked: ['Night Ferries'] };
    const was = 'Two winters on Night Ferries’s late boat.';
    world.earlier = [[WATER, was, 'Night Ferries']];
    await app.again();
    await app.fill();

    const { steps, aside, kept } = application(app.seen());
    expect(cardNow(steps, aside, { kept })).toMatchObject({ last: { words: was } });
  });
});
