import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { application, field, panel, settled } from './application-world';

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

    app.tell('e5');

    expect(application(app.seen()).story).toMatchObject({
      id: 'e5',
      question: DISAGREED,
      closed: false,
      told: '',
    });
    // Left with nothing told, the question's card has the draft it had.
    await app.closeStory();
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

    app.tell('e5');
    expect(application(app.seen()).story?.id).toBe('e5');

    world.changed();
    await settled();
    expect(application(app.seen()).story?.id).toBe('e5');
  });

  it('tells a new story, leaving the one told there before as it was kept', async () => {
    const { app, world } = await filled([field('e1', 'First name'), open('e5', DISAGREED)]);
    await app.keepStory({ words: TOLD });
    await app.closeStory();

    app.tell('e5');
    expect(application(app.seen()).story).toMatchObject({ id: 'e5', closed: false, told: '' });
    await app.keepStory({ words: AGAIN });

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

    app.tell('e5');

    expect(application(app.seen()).tap).toMatchObject({ id: 'e5', closed: false });
  });

  it('opens nothing on a question that can’t have a card', async () => {
    const { app } = await filled([field('e1', 'First name'), open('e7', SALARY)]);
    const before = app.seen();

    app.tell('e7');
    app.tell('e9');

    expect(app.seen()).toBe(before);
  });
});
