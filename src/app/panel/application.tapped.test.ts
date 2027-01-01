import { describe, expect, it } from 'vitest';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import type { Sorted } from '../../questions/sort';
import { application, field, panel, PERSON, settled, TITLE } from './application-world';

/*
 * "Write it" on a question's own card once they've tapped what's true for them (DESIGN 6, "Taps on
 * a question's own card"): a draft from what they tapped and typed, and nothing else.
 */

const CHARTS = 'Which charting packages have you worked with?';
const CHARTED = 'Drew the winter channel in Tidewater.';
const KNOWN: Sorted = {
  kind: 'skill-check',
  asked: true,
  taps: ['Tidewater', 'Kelpscript', 'Seamark'],
  more: 'What did you use them for?',
};

const PILOT = (): typeof PERSON => ({
  ...PERSON,
  profile: Profile.parse({
    ...PERSON.profile,
    experience: [
      {
        id: 'j2',
        company: 'Harbour Ferries',
        title: 'Deck officer',
        current: true,
        highlights: [CHARTED, 'Ran the monthly safety drills.'],
      },
    ],
  }),
});

const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e5', CHARTS, { kind: 'longText', required: true }),
  field('e6', 'Anything else we should know?', { kind: 'longText' }),
];

/** The panel with the question's card on screen, its taps read. */
async function tapping(
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
) {
  const made = panel(FORM(), PILOT());
  made.world.hasAi = true;
  made.world.sorts[CHARTS] = KNOWN;
  before(made.world);
  made.app.start();
  await settled();
  await made.app.fill();
  await settled();
  return made;
}

const draftOf = ({ app }: Awaited<ReturnType<typeof tapping>>) =>
  application(app.seen()).drafts.find(({ id }) => id === 'e5');

describe('an answer written from what they tapped', () => {
  it('takes what they tapped and typed, and the resume’s line that names it', async () => {
    const made = await tapping();
    await made.app.writeTapped('e5', ['Tidewater', 'Seamark'], 'Mostly for the winter channel.');
    expect(draftOf(made)).toMatchObject({
      state: 'waiting',
      from: { name: 'Tidewater, Seamark' },
    });
    await made.app.writeDraft('e5');

    expect(draftOf(made)?.state).toBe('written');
    expect(made.world.writings).toHaveLength(1);
    expect(made.world.writings[0]?.answering).toMatchObject({
      question: CHARTS,
      entry: {
        taps: ['Tidewater', 'Seamark'],
        words: `Mostly for the winter channel.\nDeck officer at Harbour Ferries, now: ${CHARTED}`,
      },
    });
  });

  it('is written only for the card on screen, from something they tapped', async () => {
    const made = await tapping();
    await made.app.writeTapped('e5', [], 'Mostly for the winter channel.');
    await made.app.writeTapped('e6', ['Tidewater'], '');
    expect(application(made.app.seen()).drafts).toEqual([]);

    made.app.skip('e5');
    await made.app.writeTapped('e5', ['Tidewater'], '');
    expect(application(made.app.seen()).drafts).toEqual([]);
  });

  it('gives the taps back at “Change what I tapped”, and is written again from others', async () => {
    const made = await tapping();
    await made.app.writeTapped('e5', ['Tidewater'], '');
    await made.app.writeDraft('e5');

    made.app.untap('e5');
    expect(draftOf(made)).toBeUndefined();
    expect(application(made.app.seen()).ownTaps['e5']).toMatchObject({ is: 'read' });

    await made.app.writeTapped('e5', ['Seamark'], '');
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ state: 'written', from: { name: 'Seamark' } });
    expect(made.world.writings.map(({ answering }) => answering.entry.taps)).toEqual([
      ['Tidewater'],
      ['Seamark'],
    ]);
  });

  it('says so where their AI doesn’t write it, and asks again at another press', async () => {
    const made = await tapping();
    made.world.written = 'fails';
    await made.app.writeTapped('e5', ['Tidewater'], '');
    await made.app.writeDraft('e5');
    expect(draftOf(made)).toMatchObject({ state: 'failed', words: '' });

    await made.app.writeTapped('e5', ['Tidewater'], '');
    expect(draftOf(made)?.state).toBe('waiting');
  });

  it('brings the taps back where they say it isn’t true: it’s theirs to put right', async () => {
    const made = await tapping();
    await made.app.writeTapped('e5', ['Tidewater'], '');
    await made.app.writeDraft('e5');
    await made.app.notQuite('e5', 'untrue');
    expect(draftOf(made)).toBeUndefined();
  });

  it('is kept in the application’s record naming no entry, as nothing in the bank gave it', async () => {
    const made = await tapping((world) => {
      const { beside } = world;
      if (beside.is === 'application') {
        world.beside = { ...beside, address: 'https://jobs.example/harbourline/pilot' };
      }
    });
    await made.app.writeTapped('e5', ['Tidewater'], '');
    await made.app.writeDraft('e5');
    await made.app.fillDraft('e5', 'I draw our charts in Tidewater.');
    await settled();
    const at = { address: 'https://jobs.example/harbourline/pilot', title: TITLE };
    const answered = { question: CHARTS, answer: 'I draw our charts in Tidewater.' };
    expect(made.world.answersKept).toEqual([
      { application: at, answered },
      // The answer kept from it for the next form names the application, as a card's does.
      { application: at, answered, from: 'answer-1' },
    ]);
  });
});
