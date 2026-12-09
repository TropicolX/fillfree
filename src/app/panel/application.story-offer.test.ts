import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Answers } from '../../engine/plan';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { application, field, panel, PERSON, settled } from './application-world';
import { tapDraft } from './tapping';

/* "Keep this as a story?" in the side panel, for what a made-up deck officer types (SPEC 4.14). */

const LAST = 'What did you do on your last ship?';
const MORE = 'What else should we know?';
const ADD = 'Anything to add?';
const FACT = 'I mentored two juniors on the night watch';

const form = (): Field[] => [
  field('e1', 'First name'),
  field('e4', 'Will you now or in the future require visa sponsorship?'),
  field('e5', LAST, { kind: 'longText' }),
  field('e6', MORE, { kind: 'longText' }),
  field('e7', ADD, { kind: 'longText' }),
];

/** The panel once a run has filled what the profile answers. */
async function filled(fields: Field[] = form(), answers: Answers = PERSON) {
  const made = panel(fields, answers);
  // Each answer is kept in the bank as it goes in, as the real bank's is.
  made.world.answersInBank = true;
  made.app.start();
  await settled();
  await made.app.fill();
  return made;
}

const offerOf = (made: Awaited<ReturnType<typeof filled>>) =>
  application(made.app.seen()).storyOffer;

describe('"Keep this as a story?" in the side panel', () => {
  it('offers the new fact in a typed answer, and one tap keeps one story of it, confirmed', async () => {
    const made = await filled();

    await made.app.answer('e5', `I like the sea. ${FACT}.`);

    expect(offerOf(made)).toEqual({ facts: [FACT], source: 'typed', state: 'offered' });
    // Pressed twice before the first is kept: one story.
    await Promise.all([made.app.keepOffer(), made.app.keepOffer()]);
    expect(made.world.stories).toEqual([
      [
        {
          label: FACT,
          words: `${FACT}.`,
          where: null,
          taps: [],
          facts: [{ id: 'fact-1', text: FACT, confirmed: true }],
          questionKinds: [],
          source: 'typed',
        },
        undefined,
      ],
    ]);
    expect(offerOf(made)?.state).toBe('kept');
  });

  it('knows what it knew before the answer went in, as the bank keeps it as it goes', async () => {
    const made = await filled();
    if (made.world.bank === 'unreadable') throw new Error('The bank can’t be read.');
    // An answer kept from an earlier form, given again: known already.
    made.world.bank.push(
      BankEntry.parse({
        id: 'earlier',
        createdAt: 1,
        updatedAt: 1,
        profileId: null,
        shelf: 'answers',
        question: MORE,
        category: 'general',
        words: 'I wrote 3 safety drills.',
      }),
    );
    await made.app.answer('e6', 'I wrote 3 safety drills.');
    expect(offerOf(made)).toBeNull();

    // Typed afresh: offered, though the bank holds it by the time it's in.
    await made.app.answer('e5', `${FACT}.`);
    expect(made.world.bank).toContainEqual(
      expect.objectContaining({ shelf: 'answers', words: `${FACT}.` }),
    );
    expect(offerOf(made)?.facts).toEqual([FACT]);
  });

  it('offers nothing with no new fact, for a question fillfree never guesses, or for a choice', async () => {
    const made = await filled();

    await made.app.answer('e5', 'I like the sea.');
    expect(offerOf(made)).toBeNull();
    await made.app.answer('e4', 'No. I ran 2 ferries here already.');
    expect(offerOf(made)).toBeNull();
    await made.app.answer('e6', { label: FACT, value: FACT, chosen: false });
    expect(offerOf(made)).toBeNull();
  });

  it('offers nothing already on their resume, or for an answer the page didn’t take', async () => {
    const resume: Answers = {
      ...PERSON,
      profile: Profile.parse({
        ...PERSON.profile,
        experience: [
          {
            id: 'j1',
            company: 'Harbour Ferries',
            title: 'Deck officer',
            start: '2021',
            end: null,
            current: true,
            highlights: ['Mentored two juniors on the night watch'],
          },
        ],
      }),
    };
    const made = await filled(form(), resume);

    await made.app.answer('e5', `${FACT}.`);
    expect(offerOf(made)).toBeNull();
    made.world.refuses.push('e6');
    await made.app.answer('e6', 'I wrote 3 safety drills.');
    expect(offerOf(made)).toBeNull();
    // A change the page didn't take: the field still holds what was answered before.
    await made.app.answer('e7', 'Nothing to add.');
    made.app.change();
    made.world.refuses.push('e7');
    await made.app.answer('e7', 'I wrote 3 safety drills.');
    expect(application(made.app.seen()).said).toEqual({ id: 'e7', what: 'unchanged' });
    expect(offerOf(made)).toBeNull();
  });

  it('from a tap card, offers only what they typed, not what fillfree drafted', async () => {
    const made = await filled([
      field('e1', 'First name'),
      field('e5', 'How do you prioritise when everything is urgent?', {
        kind: 'longText',
        required: true,
      }),
    ]);
    const tap = application(made.app.seen()).tap;
    if (tap === null) throw new Error('No tap card.');
    const tapped = { treat: ['A habit'] };
    const line = 'I led 3 drills a week';
    // A draft can hold a fact they didn't write, as one their AI writes may: not theirs to keep.
    const drafted = `${tapDraft(tap, tapped, line)} My team cut the wait by half.`;

    await made.app.useTaps({
      words: `${drafted} I trained 4 deckhands to do the same.`,
      tapped,
      line,
      drafted,
    });

    expect(offerOf(made)).toEqual({
      facts: ['I led 3 drills a week', 'I trained 4 deckhands to do the same'],
      source: 'edited-draft',
      state: 'offered',
    });
  });

  it('closes on "No thanks", and doesn’t offer those facts again while the panel is open', async () => {
    const made = await filled();
    // Answers that can't be kept, so the bank doesn't know the fact: only "No thanks" stops it.
    made.world.cannotKeep = true;
    await made.app.answer('e5', `${FACT}.`);

    made.app.dropOffer();
    expect(offerOf(made)).toBeNull();
    await made.app.answer('e6', `${FACT}.`);
    expect(offerOf(made)).toBeNull();
    await made.app.answer('e7', 'I wrote 3 safety drills.');
    expect(offerOf(made)?.facts).toEqual(['I wrote 3 safety drills']);
  });

  it('leaves once kept with the next answer; one left unanswered stays, unless the next brings its own', async () => {
    const made = await filled();
    await made.app.answer('e5', `${FACT}.`);
    await made.app.keepOffer();

    await made.app.answer('e6', 'Nothing else.');
    expect(offerOf(made)).toBeNull();

    await made.app.answer('e7', 'I wrote 3 safety drills.');
    made.app.change();
    await made.app.answer('e7', 'Nothing to add.');
    expect(offerOf(made)).toEqual({
      facts: ['I wrote 3 safety drills'],
      source: 'typed',
      state: 'offered',
    });
    // The page's next look starts afresh.
    await made.app.again();
    expect(offerOf(made)).toBeNull();
  });

  it('says a keep that failed, and keeps it when tried again', async () => {
    const made = await filled();
    await made.app.answer('e5', `${FACT}.`);
    made.world.cannotKeepStory = true;

    await made.app.keepOffer();
    expect(offerOf(made)?.state).toBe('failed');
    expect(made.world.stories).toEqual([]);

    made.world.cannotKeepStory = false;
    await made.app.keepOffer();
    expect(offerOf(made)?.state).toBe('kept');
    expect(made.world.stories).toHaveLength(1);
  });
});
