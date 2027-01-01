import { describe, expect, it } from 'vitest';
import { BankEntry, type Steps } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { application, field, panel, settled } from './application-world';
import { cardNow } from './cards';
import { nothingYet } from './three-taps';

/*
 * A capture card the person asks for on a question's own card (DESIGN 6, "Other ways to
 * answer"): the story card for "a time when", the tap card for the others.
 */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const MISTAKE = 'Tell us about a time you made a mistake.';
const PRIORITISE = 'How do you prioritise when everything is urgent?';
const SALARY = 'What are your salary expectations?';
const TOLD = 'The ferry rota left the harbour short, so I swapped the shifts round.';
const AGAIN = 'Two of the crew wanted the same week off, so I split it between them.';

/** A story of theirs on the disagreement question's theme, ready to use. */
const STORY = BankEntry.parse({
  id: 'story-7',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'Swapped the ferry rota',
  where: { kind: 'job', name: 'Harbour Ferries' },
  words: TOLD,
  questionKinds: ['a-time-when', 'disagreement'],
});

/** The panel once a run has filled what the profile answers, after `before` sets the world. */
async function filled(
  fields: Field[],
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
) {
  const made = panel(fields);
  before(made.world);
  made.app.start();
  await settled();
  await made.app.fill();
  return made;
}

/** A story in their own words, all of it in what was going on. */
const said = (words: string): Steps => ({
  started: { words, by: 'them' },
  did: null,
  ended: null,
});

const open = (id: string, question: string, required = true) =>
  field(id, question, { kind: 'longText', required });

describe('a capture card asked for on a question’s card', () => {
  it('can be asked for on each open question of a kind with a card, the optional ones too', async () => {
    const { app } = await filled([
      field('e1', 'First name'),
      open('e5', DISAGREED),
      open('e6', PRIORITISE, false),
      // Never guessed (SPEC 2.4), and one line: neither has a card.
      open('e7', SALARY),
      field('e8', 'Portfolio link'),
    ]);

    expect(application(app.seen()).tellable).toEqual({ e5: 'story', e6: 'taps' });
  });

  it('opens the story card on a question the bank covers, whose draft is there again after it', async () => {
    const { app, world } = await filled([field('e1', 'First name'), open('e5', DISAGREED)], (w) => {
      w.bank = [STORY];
      w.storiesInBank = true;
    });
    const before = application(app.seen());
    expect(before.story).toBeNull();
    const draft = before.drafts.find(({ id }) => id === 'e5');
    expect(draft?.from.id).toBe('story-7');

    await app.tell('e5');

    expect(application(app.seen()).story).toMatchObject({
      id: 'e5',
      question: DISAGREED,
      closed: false,
      told: '',
    });
    // Left with nothing told, the question's card has the draft it had.
    app.skipStory();
    expect(application(app.seen()).story).toMatchObject({ id: 'e5', closed: true, told: '' });
    expect(application(app.seen()).drafts.find(({ id }) => id === 'e5')).toEqual(draft);
    expect(world.stories).toEqual([]);
  });

  it('takes the application’s one capture, so fillfree opens none of its own after it', async () => {
    const { app, world } = await filled(
      [field('e1', 'First name'), open('e5', DISAGREED), open('e6', MISTAKE)],
      (w) => {
        w.bank = [STORY];
        w.storiesInBank = true;
      },
    );
    // Nothing in the bank fits the mistake, so fillfree would ask for a story there.
    expect(application(app.seen()).story?.id).toBe('e6');

    await app.tell('e5');
    expect(application(app.seen()).story?.id).toBe('e5');

    world.changed();
    await settled();
    expect(application(app.seen()).story?.id).toBe('e5');
  });

  it('tells a new story, leaving the one told there before as it was kept', async () => {
    const { app, world } = await filled([field('e1', 'First name'), open('e5', DISAGREED)]);
    await app.tellStory(said(TOLD), undefined);

    await app.tell('e5');
    const begun = {
      telling: nothingYet(DISAGREED),
      typed: { started: 'Two of' },
      place: undefined,
      isLate: false,
    };
    app.holdStory(begun);
    await app.tell('e5');
    expect(application(app.seen()).story?.begun()).toBeUndefined();
    expect(application(app.seen()).story).toMatchObject({ id: 'e5', closed: false, told: '' });
    await app.tellStory(said(AGAIN), undefined);

    expect(world.stories.map(([story, id]) => [story.words, id])).toEqual([
      [TOLD, undefined],
      [AGAIN, undefined],
    ]);
  });

  it('opens a tap card closed on its question again', async () => {
    const { app } = await filled([field('e1', 'First name'), open('e5', PRIORITISE)]);
    expect(application(app.seen()).tap).toMatchObject({ id: 'e5', closed: false });
    app.typeTaps();
    expect(application(app.seen()).tap).toMatchObject({ id: 'e5', closed: true });

    await app.tell('e5');

    expect(application(app.seen()).tap).toMatchObject({ id: 'e5', closed: false });
  });

  it('waits for the page to be free, and counts only where its question’s card is still shown', async () => {
    const choice = (label: string) => ({ label, value: label, chosen: false });
    const made = panel([
      field('e1', 'First name'),
      field('e6', 'Country', { kind: 'combobox', required: true }),
      open('e5', DISAGREED),
    ]);
    made.world.bank = [STORY];
    made.world.storiesInBank = true;
    made.world.lists['e6'] = [choice('Norway'), choice('Sweden')];
    const read = Promise.withResolvers<undefined>();
    made.world.listWait = read.promise;
    made.app.start();
    await settled();
    const filling = made.app.fill();
    await settled();
    // The run is over, and the panel reads the list on the page for its card.
    expect(application(made.app.seen()).opening).toBe('e6');

    let done = false;
    const pressed = made.app.tell('e5').then(() => {
      done = true;
    });
    await settled();
    expect(done).toBe(false);
    read.resolve(undefined);
    await filling;
    await pressed;

    // The list's card is the one shown: a press for another question opens nothing.
    const after = application(made.app.seen());
    expect(after.opening).toBeNull();
    expect(cardNow(after.steps, after.aside)?.id).toBe('e6');
    expect(after.story).toBeNull();
    made.world.changed();
    await settled();
    expect(application(made.app.seen()).story).toBeNull();
  });

  it('opens nothing on a question that can’t have a card', async () => {
    const { app } = await filled([field('e1', 'First name'), open('e7', SALARY)]);
    const before = app.seen();

    await app.tell('e7');
    await app.tell('e9');

    expect(app.seen()).toBe(before);
  });
});
