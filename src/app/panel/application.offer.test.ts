import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { application, field, opened, panel, PERSON, settled, TITLE } from './application-world';
import { cardNow } from './cards';

/*
 * An answer kept from an earlier form, where a form asks the same: put in by "Fill it" where it
 * fits, shown first in what goes in as theirs from an earlier form; offered on the question's
 * card where it doesn't.
 */

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const SPONSORSHIP = 'Will you now or in the future require visa sponsorship?';
const WATER = 'What draws you to working on the water?';

const ASKED = (): Field[] => [
  field('e1', 'First name'),
  field('e2', SPONSORSHIP, { kind: 'choice', options: [choice('Yes'), choice('No')] }),
  field('e3', WATER, { kind: 'longText' }),
];

/** The card the panel shows now, made as the view makes it. */
const card = (app: Awaited<ReturnType<typeof opened>>['app']) => {
  const { steps, aside, resumeKept, kept } = application(app.seen());
  return cardNow(steps, aside, { resumeKept, kept });
};

describe('an answer kept from an earlier form', () => {
  it('is read at each look and shown in what goes in as theirs, then put in by “Fill it”', async () => {
    const { app, world, fields } = await opened(ASKED());
    world.earlier = [
      [`${SPONSORSHIP} `.toUpperCase(), 'No'],
      [WATER, 'The tides, mostly.'],
    ];
    await app.again();

    expect(application(app.seen()).proposed).toEqual([
      {
        id: 'e1',
        asked: 'First name',
        value: 'Linnea',
        from: 'profile',
        sure: true,
        topic: 'first-name',
      },
      { id: 'e2', asked: SPONSORSHIP, value: 'No', from: 'kept', sure: true },
      { id: 'e3', asked: WATER, value: 'The tides, mostly.', from: 'kept', sure: true },
    ]);
    await app.fill();

    // Both went in with the profile's, and no card asks either again.
    expect(world.fills).toEqual(['e1', 'e2', 'e3']);
    expect(fields.map(({ value }) => value)).toEqual(['Linnea', 'No', 'The tides, mostly.']);
    expect(application(app.seen()).run).toMatchObject({ filled: 3, yours: 0 });
    expect(card(app)).toBeUndefined();
  });

  it('is taken out with the rest by “Undo the fill”', async () => {
    const { app, world, fields } = await opened(ASKED());
    world.earlier = [[WATER, 'The tides, mostly.']];
    await app.again();
    await app.fill();
    expect(fields[2]?.value).toBe('The tides, mostly.');

    await app.undo();

    expect(world.emptied.map(([id]) => id)).toEqual(['e3', 'e1']);
    expect(fields.map(({ value }) => value)).toEqual(['', '', '']);
  });

  it('fills its question, which no capture card is chosen for', async () => {
    const LED = 'Tell us about a time you took the lead on a crossing.';
    const { app, world } = panel([
      field('e1', 'First name'),
      field('e3', WATER, { kind: 'longText', required: true }),
      field('e5', LED, { kind: 'longText', required: true }),
    ]);
    // Known at the application's first look, where its capture is chosen.
    world.earlier = [[WATER, 'The tides, mostly.']];
    app.start();
    await settled();
    await app.fill();

    // The why card would have gone to the question about the water, the first the bank has
    // nothing for: answered at an earlier form, it's the story card's question after it instead.
    const { tap, story } = application(app.seen());
    expect(tap).toBeNull();
    expect(story).toMatchObject({ id: 'e5', question: LED });
    expect(world.fills).toEqual(['e1', 'e3']);
  });

  it('is offered on its card where it doesn’t fit, again after a skip, not once answered', async () => {
    const { app, world, fields } = await opened(ASKED());
    // A choice this form's list doesn't have.
    world.earlier = [[SPONSORSHIP, 'Not sure yet']];
    await app.again();
    expect(application(app.seen()).proposed.map(({ id }) => id)).toEqual(['e1']);
    await app.fill();
    expect(fields[1]?.value).toBe('');
    expect(card(app)).toMatchObject({ id: 'e2', last: { words: 'Not sure yet' } });
    expect(card(app)?.last?.choice).toBeUndefined();

    app.skip('e2');
    app.skip('e3');
    expect(card(app)).toBeUndefined();
    app.askAgain();
    expect(card(app)).toMatchObject({ id: 'e2', last: { words: 'Not sure yet' } });

    await app.answer('e2', choice('Yes'));
    expect(world.keptAnswers).toEqual([[SPONSORSHIP, 'Yes']]);
    expect(card(app)).toMatchObject({ id: 'e3' });
    expect(card(app)?.last).toBeUndefined();
  });

  it('goes in with the company the form is for named in place of the one it was for', async () => {
    const { app, world, fields } = await opened(ASKED());
    const address = 'https://jobs.lever.co/coastal-crossings/abc/apply';
    if (world.beside.is === 'application') world.beside = { ...world.beside, address };
    world.earlier = [[WATER, 'Harbour Ferries runs the crossing I grew up on.', 'Harbour Ferries']];
    world.companies[address] = { name: 'Coastal Crossings', names: ['Coastal Crossings'] };
    await app.again();

    const swapped = 'Coastal Crossings runs the crossing I grew up on.';
    // Said to be the answer for the company it was for, to read again before it goes in.
    expect(application(app.seen()).proposed[1]).toEqual({
      id: 'e3',
      asked: WATER,
      value: swapped,
      from: 'kept',
      company: 'Harbour Ferries',
      sure: true,
    });
    await app.fill();
    expect(fields[2]?.value).toBe(swapped);
    // In the application's record as it went in, and noted as a use of the answer kept.
    expect(world.answersKept).toEqual([
      {
        application: { address, title: TITLE },
        answered: { question: WATER, answer: swapped },
        from: 'kept-1',
      },
    ]);
  });

  it('is offered on its card as it was where the company the form is for has no name known', async () => {
    const { app, world, fields } = await opened(ASKED());
    const address = 'https://jobs.lever.co/coastal-crossings/abc/apply';
    if (world.beside.is === 'application') world.beside = { ...world.beside, address };
    world.earlier = [[WATER, 'Harbour Ferries runs the crossing I grew up on.', 'Harbour Ferries']];
    world.companies[address] = { names: ['coastal-crossings'] };
    await app.again();
    await app.fill();
    app.skip('e2');

    // They see their words as they were, to put right.
    expect(fields[2]?.value).toBe('');
    const was = 'Harbour Ferries runs the crossing I grew up on.';
    expect(card(app)).toMatchObject({ id: 'e3', last: { words: was } });
  });

  it('is offered on its card as it was where it names a company they’ve worked at', async () => {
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
    const { app, world } = await opened(ASKED(), { ...PERSON, profile });
    const address = 'https://jobs.lever.co/coastal-crossings/abc/apply';
    if (world.beside.is === 'application') world.beside = { ...world.beside, address };
    const was = 'I spent three years at Harbour Ferries and want more of it.';
    world.earlier = [[WATER, was, 'Harbour Ferries']];
    world.companies[address] = { name: 'Coastal Crossings', names: ['Coastal Crossings'] };
    await app.again();
    await app.fill();
    app.skip('e2');

    // Not put in: what they said of a past job is theirs to change.
    expect(world.fills).toEqual(['e1']);
    expect(card(app)).toMatchObject({ id: 'e3', last: { words: was } });
  });

  it('is left out where it can’t be read: the form is still read, filled and asked about', async () => {
    const { app, world, fields } = await opened(ASKED());
    world.earlier = 'unreadable';
    await app.again();

    expect(application(app.seen())).toMatchObject({ kept: [], run: { state: 'ready' } });
    await app.fill();

    expect(fields[0]?.value).toBe('Linnea');
    expect(card(app)).toMatchObject({ id: 'e2' });
    expect(card(app)?.last).toBeUndefined();
  });
});
