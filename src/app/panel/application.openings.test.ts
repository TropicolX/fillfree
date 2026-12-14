import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { application, field, panel, settled, TITLE } from './application-world';

/*
 * Openings that vary across applications (SPEC 4.14): a question's draft, as they fill it in,
 * kept in its application's record, and how their answers opened elsewhere read before the next
 * draft is written, for code to hold it to.
 */

const LED = 'Tell us about a time you took the lead.';
const ADDRESS = 'https://jobs.example.com/coastal-crossings/apply/2';
const WRITTEN = 'I swapped the ferry rota round.';

const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e5', LED, { kind: 'longText', required: true }),
];

/** A made-up deckhand's story on the question's theme, ready to use. */
const STORY = BankEntry.parse({
  id: 'story-7',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'Ran the night rota',
  where: { kind: 'job', name: 'Harbour Ferries' },
  words: 'The night rota kept breaking, so I took it over and ran it for a year.',
  questionKinds: ['a-time-when', 'lead'],
});

/** The panel beside the form at a page, with an AI to write with, looked at once. */
async function looked(
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
  address: string | null = ADDRESS,
) {
  const made = panel(FORM());
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields: FORM(),
    ...(address === null ? {} : { address }),
  };
  made.world.bank = [STORY];
  made.world.heard = [];
  before(made.world);
  made.app.start();
  await settled();
  return made;
}

const draftOf = (made: Awaited<ReturnType<typeof looked>>) =>
  application(made.app.seen()).drafts.find(({ id }) => id === 'e5');

describe('openings that vary across applications', () => {
  it('keeps a draft as they fill it in, in its application’s record with the entry it was written from, each time it’s filled', async () => {
    const made = await looked();
    await made.app.writeDraft('e5');
    await made.app.fillDraft('e5', 'I took the night rota over myself.');
    await made.app.fillDraft('e5', 'I took the night rota over.');
    await settled();
    const at = { address: ADDRESS, title: TITLE };
    expect(made.world.answersKept).toEqual([
      {
        application: at,
        answered: { question: LED, answer: 'I took the night rota over myself.' },
        from: 'story-7',
      },
      {
        application: at,
        answered: { question: LED, answer: 'I took the night rota over.' },
        from: 'story-7',
      },
    ]);

    // With no AI, the draft is the story's own words, and what they fill in is kept as well.
    const own = await looked((world) => {
      world.heard = undefined;
    });
    expect(draftOf(own)).toMatchObject({ state: 'own' });
    await own.app.fillDraft('e5', STORY.words);
    await settled();
    expect(own.world.answersKept).toEqual([
      { application: at, answered: { question: LED, answer: STORY.words }, from: 'story-7' },
    ]);
  });

  it('names no entry where nothing was filled in: the story wasn’t used', async () => {
    const made = await looked();
    await made.app.writeDraft('e5');
    await made.app.fillDraft('e5', '  ');
    await settled();
    expect(made.world.answersKept).toEqual([
      {
        application: { address: ADDRESS, title: TITLE },
        answered: { question: LED, answer: '  ' },
      },
    ]);
  });

  it('writes the next draft held to how their answers opened elsewhere, read for its question and page', async () => {
    const made = await looked((world) => {
      world.openings = ['i ran the night', 'your night runs mostly'];
    });
    await made.app.writeDraft('e5');
    expect(made.world.openingsRead).toEqual([[LED, ADDRESS]]);
    expect(made.world.writings[0]?.answering.openings).toEqual([
      'i ran the night',
      'your night runs mostly',
    ]);
    expect(draftOf(made)).toMatchObject({ state: 'written', words: WRITTEN });
  });

  it('writes it all the same where the records can’t be read, or hold no opening for it', async () => {
    for (const openings of ['unreadable', []] as const) {
      const made = await looked((world) => {
        world.openings = openings;
      });
      await made.app.writeDraft('e5');
      expect(made.world.writings).toHaveLength(1);
      expect(made.world.writings[0]?.answering).not.toHaveProperty('openings');
      expect(draftOf(made)).toMatchObject({ state: 'written', words: WRITTEN });
    }
  });

  it('keeps nothing and reads nothing where the application has no page to know it by', async () => {
    const made = await looked(() => undefined, null);
    await made.app.writeDraft('e5');
    await made.app.fillDraft('e5', WRITTEN);
    await settled();
    expect(made.world.writings).toHaveLength(1);
    expect(made.world.openingsRead).toEqual([]);
    expect(made.world.answersKept).toEqual([]);
  });
});
