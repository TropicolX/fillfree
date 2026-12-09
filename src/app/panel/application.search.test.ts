import { describe, expect, it } from 'vitest';
import type { Field } from '../../page/snapshot/fields';
import { AT, application, field, opened } from './application-world';
import { cardNow, cardsFor } from './cards';

/*
 * The side panel searching a box that lists only what's typed into it, at the person's press,
 * and putting in the one they pick by the same words.
 */

const LOCATION = 'Current location';
const PLACES = ['Portland, OR, USA', 'Portland, ME, USA', 'Porto, Portugal'];

/** A form the profile fills one field of, with a box of places for the person. */
const ASKED = (): Field[] => [
  field('e1', 'First name'),
  field('e2', LOCATION, { kind: 'combobox' }),
  field('e3', 'How did you hear about this job?'),
];

/** The panel once a run has filled what the profile answers, beside a box of places. */
async function filled(fields: Field[] = ASKED()) {
  const made = await opened(fields);
  made.world.typeahead['e2'] = PLACES;
  await made.app.fill();
  return made;
}

describe('searching a box that lists only what’s typed into it', () => {
  it('finds what the box lists for the words, and keeps it for the card, with the words', async () => {
    const { app, world, fields } = await filled();

    await app.search('e2', '  Portland ');

    expect(world.searched).toEqual([['e2', 'Portland']]);
    expect(application(app.seen()).found).toEqual({
      id: 'e2',
      words: 'Portland',
      options: [
        { label: 'Portland, OR, USA', value: 'Portland, OR, USA', chosen: false },
        { label: 'Portland, ME, USA', value: 'Portland, ME, USA', chosen: false },
      ],
    });
    // Nothing is filled by a search.
    expect(fields[1]?.value).toBe('');
    expect(application(app.seen()).run).toMatchObject({ filled: 1, yours: 2 });
  });

  it('keeps what a search found nothing for, as nothing found', async () => {
    const { app } = await filled();

    await app.search('e2', 'Atlantis');

    expect(application(app.seen()).found).toEqual({ id: 'e2', words: 'Atlantis', options: [] });
  });

  it('puts in the one picked by the same words, counts it, and asks the next', async () => {
    const { app, world, fields } = await filled();
    // Read ahead of its card, the box showed nothing when opened, so it's asked as a search.
    expect(application(app.seen())).toMatchObject({ aside: [], typed: ['e2'] });
    await app.search('e2', 'Port');
    const [, maine] = application(app.seen()).found?.options ?? [];
    if (maine === undefined) throw new Error('nothing found');

    await app.answer('e2', maine);

    expect(world.picks).toEqual([['e2', 'Portland, ME, USA', 'Port']]);
    expect(fields[1]?.value).toBe('Portland, ME, USA');
    const seen = application(app.seen());
    expect(seen).toMatchObject({ found: null, said: null });
    expect(seen.run).toEqual({ state: 'filled', filled: 2, total: 3, yours: 1 });
    expect(seen.filled.at(-1)).toEqual({
      topic: 'location',
      from: 'person',
      asked: LOCATION,
      at: AT,
    });
    // Kept for the next form, by what was picked.
    expect(world.keptAnswers).toEqual([[LOCATION, 'Portland, ME, USA']]);
  });

  it('searches nothing for no words, in a field that isn’t such a box, or while a run is on', async () => {
    const made = await opened(ASKED());
    made.world.typeahead['e2'] = PLACES;
    const run = made.app.fill();
    await made.app.search('e2', 'Port');
    await run;
    await made.app.search('e2', '   ');
    await made.app.search('e2', 'P'.repeat(201));
    await made.app.search('e3', 'A friend');
    await made.app.search('e9', 'Port');

    expect(made.world.searched).toEqual([]);
    expect(application(made.app.seen()).found).toBeNull();
  });

  it('sends no words longer than a search takes, and keeps all it holds', async () => {
    const { app, world } = await filled();
    const before = application(app.seen());
    const looks = world.looks;

    await app.search('e2', 'P'.repeat(201));

    expect(world.searched).toEqual([]);
    // Nothing is looked at afresh: what the run did, and the cards, are as they were.
    expect(world.looks).toBe(looks);
    expect(app.seen()).toBe(before);
    await app.search('e2', 'P'.repeat(200));
    expect(world.searched).toEqual([['e2', 'P'.repeat(200)]]);
  });

  it('searches nothing where the page can’t look things up', async () => {
    const { app, world } = await filled();
    world.canLookUp = false;

    await app.search('e2', 'Port');

    expect(world.searched).toEqual([]);
    expect(application(app.seen()).found).toBeNull();
  });

  it('looks afresh when the page goes from under a search', async () => {
    const { app, world } = await filled();
    world.gone = true;
    world.beside = { is: 'elsewhere' };

    await app.search('e2', 'Port');

    expect(app.seen()).toEqual({ is: 'elsewhere' });
  });

  it('asks a box that shows nothing when opened as a search, quietly, read ahead or asked for', async () => {
    const { app } = await filled();
    const { steps, aside, said, typed } = application(app.seen());
    expect({ aside, said, typed }).toEqual({ aside: [], said: null, typed: ['e2'] });
    expect(cardNow(steps, aside, { typed })?.ask).toEqual({ with: 'search' });

    // Asked to see its choices, with nothing pressed yet: a search too, with no word of a fault.
    const made = await opened([field('e2', LOCATION, { kind: 'combobox' })]);
    await made.app.open('e2');
    expect(application(made.app.seen())).toMatchObject({ aside: [], said: null, typed: ['e2'] });
  });

  it('gone back to, a searched answer is asked as a search card, not as a list to open', async () => {
    const { app } = await filled();
    await app.search('e2', 'Port');
    const [maine] = application(app.seen()).found?.options.slice(1) ?? [];
    if (maine === undefined) throw new Error('nothing found');
    await app.answer('e2', maine);

    app.change();

    const { changing, steps, resumeKept, typed } = application(app.seen());
    expect(changing).toMatchObject({ was: 'Portland, ME, USA' });
    const again =
      changing === null ? [] : cardsFor([changing.step], { resumeKept, form: steps, typed });
    expect(again.map(({ ask }) => ask)).toEqual([{ with: 'search' }]);
  });

  it('searches only a box marked as one: not one never opened', async () => {
    const made = await opened(ASKED());
    made.world.typeahead['e2'] = PLACES;

    await made.app.search('e2', 'Port');

    expect(made.world.searched).toEqual([]);
  });
});
