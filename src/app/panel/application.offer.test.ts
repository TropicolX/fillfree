import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { application, field, opened, panel, PERSON, settled } from './application-world';
import { cardNow } from './cards';

/* An answer kept from an earlier form, offered on the card of a form that asks the same. */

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
  it('is read at each look and offered on its question’s card, and a run puts none of it in', async () => {
    const { app, world, fields } = await opened(ASKED());
    world.earlier = [
      [`${SPONSORSHIP} `.toUpperCase(), 'No'],
      [WATER, 'The tides, mostly.'],
    ];
    await app.again();

    await app.fill();

    // The run filled what the profile answers, and left both questions as they were.
    expect(world.fills).toEqual(['e1']);
    expect(fields.map(({ value }) => value)).toEqual(['Linnea', '', '']);
    expect(application(app.seen()).run).toMatchObject({ filled: 1, yours: 2 });
    expect(card(app)).toMatchObject({ id: 'e2', last: { words: 'No', choice: 1 } });

    // It goes in at their press, as any answer does, and the next card offers its own.
    await app.answer('e2', choice('No'));
    expect(fields.map(({ value }) => value)).toEqual(['Linnea', 'No', '']);
    expect(card(app)).toMatchObject({ id: 'e3', last: { words: 'The tides, mostly.' } });
  });

  it('is offered on its question’s own card, which no capture card takes the place of', async () => {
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
    expect(card(app)).toMatchObject({ id: 'e3', last: { words: 'The tides, mostly.' } });
  });

  it('is offered again after it’s skipped and asked again, and not once it’s answered another way', async () => {
    const { app, world } = await opened(ASKED());
    world.earlier = [[SPONSORSHIP, 'No']];
    await app.again();
    await app.fill();

    app.skip('e2');
    app.skip('e3');
    expect(card(app)).toBeUndefined();
    app.askAgain();
    expect(card(app)).toMatchObject({ id: 'e2', last: { words: 'No', choice: 1 } });

    await app.answer('e2', choice('Yes'));
    expect(world.keptAnswers).toEqual([[SPONSORSHIP, 'Yes']]);
    expect(card(app)).toMatchObject({ id: 'e3' });
    expect(card(app)?.last).toBeUndefined();
  });

  it('has the company the form is for named in place of the one it was for, else is as it was', async () => {
    const { app, world } = await opened(ASKED());
    const address = 'https://jobs.lever.co/coastal-crossings/abc/apply';
    if (world.beside.is === 'application') world.beside = { ...world.beside, address };
    world.earlier = [[WATER, 'Harbour Ferries runs the crossing I grew up on.', 'Harbour Ferries']];
    world.companies[address] = { name: 'Coastal Crossings', names: ['Coastal Crossings'] };
    await app.again();
    await app.fill();
    app.skip('e2');

    const swapped = 'Coastal Crossings runs the crossing I grew up on.';
    expect(card(app)).toMatchObject({ id: 'e3', last: { words: swapped } });

    // Where its name isn't known, they see their words as they were, to put right.
    world.companies[address] = { names: ['coastal-crossings'] };
    await app.again();
    app.skip('e2');
    const was = 'Harbour Ferries runs the crossing I grew up on.';
    expect(card(app)).toMatchObject({ id: 'e3', last: { words: was } });
  });

  it('is as it was where the company it was for is one they’ve worked at', async () => {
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
