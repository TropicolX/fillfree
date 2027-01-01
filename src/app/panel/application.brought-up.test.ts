import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Answers } from '../../engine/plan';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { application, field, opened, PERSON, settled } from './application-world';
import { cardNow } from './cards';

/* The side panel on a form that asks more once some of it is answered. */

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const YES_NO = () => [choice('Yes'), choice('No')];

const ANSWERS: Answers = {
  ...PERSON,
  saved: [
    { topic: 'ethnicity', choice: 'groups', groups: ['asian'] },
    { topic: 'moving', choice: 'yes' },
  ],
};
const LATINO = () => field('latino', 'Are you Hispanic or Latino?', { kind: 'combobox' });
const RACE = () => field('race', 'Please identify your race', { kind: 'combobox' });
const LICENCE = () =>
  field('licence', 'Do you hold a pilot’s licence?', { kind: 'choice', options: YES_NO() });
const TERMS = () =>
  field('terms', 'I’ve read the harbour rules', { kind: 'checkbox', value: false });
const RACES = ['White', 'Asian'].map(choice);

/** The panel beside such a form: `brought` is drawn right under a field once that's filled. */
async function asking(fields: Field[], brought: Record<string, () => Field>, answers = ANSWERS) {
  const made = await opened(fields, answers);
  made.world.lists = { latino: YES_NO(), race: RACES };
  const draw = (id: string) => {
    const more = brought[id]?.();
    if (more !== undefined && !fields.some((each) => each.id === more.id)) {
      fields.splice(fields.findIndex((each) => each.id === id) + 1, 0, more);
    }
  };
  made.world.beforeFill = draw;
  const holds = (id: string) => fields.find((each) => each.id === id)?.value;
  return { ...made, fields, draw, holds };
}

/** The question on the card shown now. */
const asked = ({ app }: Awaited<ReturnType<typeof asking>>) => {
  const { steps, aside, typed, resumeKept } = application(app.seen());
  return cardNow(steps, aside, { typed, resumeKept });
};

describe('a question a run’s own answer brings up', () => {
  it('is filled in the same run, and counted', async () => {
    const made = await asking([field('e1', 'First name'), LATINO()], { latino: RACE });

    await made.app.fill();

    expect(made.holds('race')).toBe('Asian');
    expect(application(made.app.seen())).toMatchObject({
      run: { state: 'filled', filled: 3, total: 3, yours: 0 },
      filled: [{ id: 'e1' }, { id: 'latino' }, { id: 'race', topic: 'ethnicity', from: 'saved' }],
    });
    expect(asked(made)).toBeUndefined();
  });
});

describe('a question a card’s answer brings up', () => {
  it('is filled where a saved answer says it, told of in the log, and undone as a fill is', async () => {
    const made = await asking([LICENCE()], { licence: RACE });
    expect(asked(made)?.id).toBe('licence');

    await made.app.answer('licence', choice('No'));

    expect(made.holds('race')).toBe('Asian');
    expect(application(made.app.seen())).toMatchObject({
      run: { state: 'filled', filled: 2, total: 2, yours: 0 },
      filled: [
        { from: 'person', asked: 'Do you hold a pilot’s licence?' },
        { id: 'race', from: 'saved' },
      ],
      undoable: true,
      said: null,
    });
    expect(asked(made)).toBeUndefined();

    await made.app.undo();
    expect(made.world.emptied).toEqual([['race', 'Asian']]);
    expect(made.holds('licence')).toBe('No');
  });

  it('is filled after a tick too', async () => {
    const made = await asking([TERMS()], {});

    const ticked = made.app.tick('terms');
    made.fields.push(RACE());
    await ticked;

    expect(made.holds('race')).toBe('Asian');
    expect(asked(made)).toBeUndefined();
  });

  it('is the person’s where nothing they’ve saved says it, with nothing to undo', async () => {
    const made = await asking([LICENCE()], { licence: () => field('port', 'Which port?') });

    await made.app.answer('licence', choice('Yes'));

    expect(made.world.fills).toEqual(['licence']);
    // Asked of the page once, for the answer: there was nothing more to do there.
    expect(made.world.forms).toHaveLength(1);
    expect(asked(made)?.id).toBe('port');
    expect(application(made.app.seen()).undoable).toBe(false);
  });

  it('is left for the page where the page won’t take it, and tried once', async () => {
    const made = await asking([LICENCE(), field('port', 'Which port?')], { licence: RACE });
    made.world.refuses = ['race'];

    await made.app.answer('licence', choice('No'));
    await made.app.answer('port', 'Kelpwick');

    expect(made.world.fills).toEqual(['licence', 'race', 'port']);
    expect(application(made.app.seen())).toMatchObject({
      run: { state: 'filled', filled: 2, total: 3, yours: 1 },
      undoable: false,
    });
  });

  it('leaves what a run tried before as it is', async () => {
    const made = await asking([field('e1', 'First name'), LICENCE()], { licence: RACE });
    made.world.refuses = ['e1'];

    await made.app.fill();
    await made.app.answer('licence', choice('No'));

    expect(made.world.fills).toEqual(['e1', 'licence', 'race']);
  });

  it('isn’t filled over an undo pressed as the answer went in', async () => {
    const made = await asking([field('e1', 'First name'), LICENCE()], { licence: RACE });
    await made.app.fill();

    await Promise.all([made.app.answer('licence', choice('No')), made.app.undo()]);

    expect(made.world.emptied).toEqual([['e1', 'Linnea']]);
    expect(made.world.fills).toEqual(['e1', 'licence']);
  });

  /** The panel with the race question drawn and its fill waiting on the page, until `go`. */
  const filling = async (made: Awaited<ReturnType<typeof asking>>) => {
    const page = Promise.withResolvers<undefined>();
    made.world.beforeFill = (id) => {
      made.draw(id);
      if (id === 'licence') made.world.fillHeld = page.promise;
    };
    const answered = made.app.answer('licence', choice('No'));
    await settled();
    expect(made.world.fills).toEqual(['licence']);
    return async () => {
      page.resolve(undefined);
      await answered;
    };
  };

  it('has no other card to press while it goes in', async () => {
    const made = await asking([LICENCE(), field('port', 'Which port?')], { licence: RACE });

    const go = await filling(made);
    expect(application(made.app.seen()).opening).toBe('race');

    await go();
    expect(application(made.app.seen()).opening).toBeNull();
    expect(asked(made)?.id).toBe('port');
  });

  it('leaves a draft that came as it went in', async () => {
    const story = field('story', 'Tell us about a time you disagreed with a teammate.', {
      kind: 'longText',
    });
    const made = await asking([LICENCE(), story], { licence: RACE });
    made.world.bank = [
      BankEntry.parse({
        id: 'story-7',
        createdAt: 1,
        updatedAt: 1,
        shelf: 'stories',
        profileId: null,
        label: 'Swapped the ferry rota',
        where: { kind: 'job', name: 'Harbour Ferries' },
        words: 'The ferry rota left the harbour short, so I swapped the shifts round.',
        questionKinds: ['a-time-when', 'disagreement'],
      }),
    ];
    // They have an AI, which is still writing.
    made.world.hasAi = true;
    made.world.writingsHeld = [];
    made.world.changed();
    await settled();
    const written = made.app.writeDraft('story');
    await settled();
    const drafted = () => application(made.app.seen()).drafts.map(({ state }) => state);
    expect(drafted()).toEqual(['writing']);

    const go = await filling(made);
    for (const come of made.world.writingsHeld) come();
    await written;
    expect(drafted()).toEqual(['written']);

    await go();
    expect(made.holds('race')).toBe('Asian');
    expect(drafted()).toEqual(['written']);
  });

  it('notes a kept answer it used in the application’s record', async () => {
    const made = await asking([LICENCE()], { licence: () => field('port', 'Which port?') });
    const address = 'https://jobs.lever.co/coastal-crossings/abc/apply';
    if (made.world.beside.is === 'application') {
      made.world.beside = { ...made.world.beside, address };
    }
    made.world.earlier = [['Which port?', 'Kelpwick']];
    // The form as it's looked at again, with what was kept from earlier forms.
    made.world.changed();
    await settled();

    await made.app.answer('licence', choice('Yes'));

    expect(made.holds('port')).toBe('Kelpwick');
    expect(made.world.answersKept.map(({ answered }) => answered.answer)).toEqual([
      'Yes',
      'Kelpwick',
    ]);
  });
});

describe('a list opened for its card', () => {
  it.each([
    ['searched on its card', true, { typed: ['place'], aside: [] }],
    ['set aside where the page can’t be searched', false, { typed: [], aside: ['place'] }],
  ])(
    'that opens empty, and refused what the profile has, is %s and not typed into again',
    async (_, canLookUp, kept) => {
      const PLACED: Answers = {
        ...ANSWERS,
        profile: Profile.parse({
          ...PERSON.profile,
          contact: { ...PERSON.profile?.contact, location: { city: 'Kelpwick', country: 'NO' } },
        }),
      };
      const place = field('place', 'Current location', { kind: 'combobox' });
      const made = await asking([field('e1', 'First name'), place], {}, PLACED);
      Object.assign(made.world, { canLookUp, refuses: ['place'] });

      await made.app.fill();
      await settled();

      expect(made.world.fills).toEqual(['e1', 'place']);
      expect(application(made.app.seen())).toMatchObject({ ...kept, opening: null });
    },
  );

  it('has a saved answer put in where one of its choices says it, rather than being searched', async () => {
    const made = await asking([LICENCE()], { licence: RACE });
    // The page takes a moment to have the list's choices: none the first time it's opened.
    made.world.lists = { race: [] };
    const { listWait } = made.world;
    Object.defineProperty(made.world, 'listWait', {
      get: () => {
        if (made.world.opened.length > 1) made.world.lists = { race: RACES };
        return listWait;
      },
    });

    await made.app.answer('licence', choice('No'));

    expect(made.world.opened).toEqual(['race', 'race']);
    expect(made.holds('race')).toBe('Asian');
    expect(application(made.app.seen())).toMatchObject({ typed: [], aside: [], opening: null });
    expect(asked(made)).toBeUndefined();
  });
});
