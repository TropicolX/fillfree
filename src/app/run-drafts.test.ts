import { describe, expect, it } from 'vitest';
import { BankEntry } from '../bank/entry';
import { Profile } from '../profiles/profile';
import type { Checked } from '../writing/checked';
import type { Answering } from '../writing/write';
import { runDrafts, type RunDrafting } from './run-drafts';

/* A queued run's drafts, written from a made-up deck officer's stories and notes. */

const ADAPT = 'Tell us about a time you had to adapt quickly.';
const DEADLINE = 'Tell us about a time you met a tight deadline.';
const STYLE = 'What’s your working style?';
const SALARY = 'What are your salary expectations?';
const AT = 'https://job-boards.greenhouse.io/northwind/jobs/2';

let next = 0;

/** An entry on a shelf, ready to use, told after the one before it. */
function entry(shelf: string, more: Record<string, unknown> = {}): BankEntry {
  next++;
  return BankEntry.parse({
    id: `e${String(next)}`,
    createdAt: next,
    updatedAt: next,
    shelf,
    profileId: null,
    where: { kind: 'job', name: 'Harbour Ferries' },
    words: 'The ferry rota left the harbour short, so I swapped the shifts round.',
    ...more,
  });
}

const story = (words: string) => entry('stories', { questionKinds: ['a-time-when'], words });

/**
 * The drafts over `entries`, their AI answering each request with `answer`: each request's
 * question and entry go in `asked`.
 */
function drafts(
  entries: readonly BankEntry[] | (() => Promise<readonly BankEntry[]>),
  answer: (answering: Answering) => Checked | undefined = ({ entry: { words } }) => ({
    ok: true,
    words: `Written: ${words}`,
    broken: [],
  }),
  more: Partial<RunDrafting> = {},
) {
  const asked: Answering[] = [];
  const write = runDrafts({
    entries: typeof entries === 'function' ? entries : () => Promise.resolve(entries),
    profile: () => Promise.resolve(undefined),
    polish: () => Promise.resolve('close'),
    chosen: () => Promise.resolve({}),
    changes: () => Promise.resolve([]),
    openings: () => Promise.resolve([]),
    write: (answering) => {
      asked.push(answering);
      const answered = answer(answering);
      return answered === undefined
        ? Promise.reject(new Error('No answer.'))
        : Promise.resolve(answered);
    },
    ...more,
  });
  return { write, asked };
}

describe('a queued run’s drafts', () => {
  it('writes an open question from the entry that fits it, as the side panel’s draft is, naming it', async () => {
    const rota = story('I swapped the ferry rota round in a day when two crews were off sick.');
    const { write, asked } = drafts([rota]);

    const written = await write(
      [
        { id: 'q1', question: ADAPT, maxLength: 800, hint: 'No more than 150 words.' },
        { id: 'q2', question: SALARY },
      ],
      AT,
    );

    // With the story it told, for the bank to note the application on once it's in the page.
    expect(written).toEqual([{ id: 'q1', words: `Written: ${rota.words}`, from: rota.id }]);
    // Nothing covers the salary, and nothing is asked of their AI for it.
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({
      question: ADAPT,
      entry: { id: rota.id },
      maxLength: 800,
      hint: 'No more than 150 words.',
      polish: 'close',
    });
  });

  it('writes from the story that fits the profile’s track, of two that fit the question as well', async () => {
    const hard = 'Tell us about a time you solved a hard problem.';
    const technical = story(
      'The payments service kept timing out, so I rebuilt its queue in Rust.',
    );
    const writing = story('The style guide confused everyone, so I rewrote it in plain words.');
    const engineer = Profile.parse({
      id: 'p1',
      createdAt: 1,
      updatedAt: 1,
      name: 'Engineering roles',
      contact: { fullName: 'Kofi Asante' },
      headline: 'Payments engineer',
      skills: [{ id: 'k1', name: 'Rust' }],
    });
    const resumes: (string | undefined)[] = [];
    const from = async (profile: Profile | undefined) => {
      const { write, asked } = drafts([technical, writing], undefined, {
        profile: () => Promise.resolve(profile),
      });
      await write([{ id: 'q1', question: hard }], AT);
      resumes.push(asked[0]?.resume);
      return asked.map(({ entry }) => entry.id);
    };

    expect(await from(engineer)).toEqual([technical.id]);
    // With no profile to go by, the newer.
    expect(await from(undefined)).toEqual([writing.id]);
    // The resume goes with it, where there is one.
    expect(resumes).toEqual([expect.stringContaining('Rust'), undefined]);
  });

  it('writes from a note on another shelf for every question it fits', async () => {
    const howIWork = entry('how-i-work', { words: 'I write the plan down before the shift.' });
    const { write } = drafts([howIWork]);

    expect(
      await write(
        [
          { id: 'q1', question: STYLE },
          { id: 'q2', question: 'How would you describe your working style?' },
        ],
        AT,
      ),
    ).toEqual([
      { id: 'q1', words: `Written: ${howIWork.words}`, from: howIWork.id },
      { id: 'q2', words: `Written: ${howIWork.words}`, from: howIWork.id },
    ]);
  });

  it('tells each story beside their others that fit, and what the form’s other drafts say', async () => {
    const stories = [
      story('I swapped the ferry rota round in a day when two crews were off sick.'),
      story('I moved the night crossing to the morning when the fog came in.'),
      story('I rewrote the safety drill for the new boats in a week.'),
    ];
    const { write, asked } = drafts(stories);

    await write(
      [
        { id: 'q1', question: ADAPT },
        { id: 'q2', question: 'Tell us about a time you solved a problem for a passenger.' },
      ],
      AT,
    );
    const [first, second] = asked;
    // Its own, and the one no question here has.
    const others = first?.shown?.stories?.map(({ id }) => id) ?? [];
    expect(others).toHaveLength(2);
    expect(others).not.toContain(second?.entry.id);
    expect(first?.shown?.beside).toEqual([]);
    expect(second?.shown?.beside).toEqual([`Written: ${first?.entry.words ?? ''}`]);
  });

  it('tells a later page’s story beside what an earlier page’s says, unless it’s private or gone since', async () => {
    const beside = async (since: (one: BankEntry) => readonly BankEntry[]) => {
      const stories = [
        story('I swapped the ferry rota round in a day when two crews were off sick.'),
        story('I moved the night crossing to the morning when the fog came in.'),
      ];
      let bank: readonly BankEntry[] = stories;
      const { write, asked } = drafts(() => Promise.resolve(bank));
      await write([{ id: 'q1', question: ADAPT }], AT);
      bank = stories.flatMap((one) => (one.id === asked[0]?.entry.id ? since(one) : [one]));
      await write(
        [{ id: 'q2', question: 'Tell us about a time you solved a problem for a passenger.' }],
        AT,
      );
      expect(asked).toHaveLength(2);
      return asked[1]?.shown?.beside;
    };
    expect(await beside((one) => [one])).toEqual([expect.stringMatching(/^Written: I /)]);
    expect(await beside((one) => [{ ...one, private: true }])).toEqual([]);
    expect(await beside(() => [])).toEqual([]);
  });

  it('never tells one story twice in an application, on its next page either', async () => {
    const rota = story('I swapped the ferry rota round in a day when two crews were off sick.');
    const { write, asked } = drafts([rota]);

    expect(await write([{ id: 'q1', question: ADAPT }], AT)).toHaveLength(1);
    // The next page asks another time when: the one story is taken, so it's the run's.
    expect(await write([{ id: 'q1', question: DEADLINE }], `${AT}/step-2`)).toEqual([]);
    expect(asked.map(({ question }) => question)).toEqual([ADAPT]);
  });

  it('never tells a story twice where one is written from on a second try', async () => {
    const stories = [
      story('I swapped the ferry rota round in a day when two crews were off sick.'),
      story('I moved the night crossing to the morning when the fog came in.'),
      story('I rewrote the safety drill for the new boats in a week.'),
      story('I covered the ticket desk and the gangway at once on a bank holiday.'),
    ];
    // Their AI turns down the first story each question is written from.
    const turnedDown = new Set<string>();
    const { write } = drafts(stories, ({ question, entry }) => {
      if (!turnedDown.has(question)) {
        turnedDown.add(question);
        return { ok: false, why: 'not an answer to it' };
      }
      return { ok: true, words: entry.id, broken: [] };
    });

    const written = await write(
      [
        { id: 'q1', question: ADAPT },
        { id: 'q2', question: DEADLINE },
        { id: 'q3', question: 'Tell us about a time you solved a problem for a passenger.' },
      ],
      AT,
    );

    const told = written.map(({ words }) => words);
    expect(told.length).toBeGreaterThan(1);
    expect(new Set(told).size).toBe(told.length);
  });

  it('tells no story an earlier run of the application told, and keeps each it tells', async () => {
    const rota = story('I swapped the ferry rota round in a day when two crews were off sick.');
    const fog = story('I moved the night crossing to the morning when the fog came in.');
    const kept: { question: string; entryId: string }[] = [];
    const { write, asked } = drafts([rota, fog], undefined, {
      stories: {
        held: () => Promise.resolve([{ question: DEADLINE, entryId: rota.id }]),
        keep: (used) => Promise.resolve(kept.push(used)),
      },
    });

    expect(await write([{ id: 'q1', question: ADAPT }], `${AT}/step-2`)).toEqual([
      { id: 'q1', words: `Written: ${fog.words}`, from: fog.id },
    ]);
    expect(asked.map(({ entry }) => entry.id)).toEqual([fog.id]);
    expect(kept).toEqual([{ question: ADAPT, entryId: fog.id }]);
  });

  it('asks their AI each question once a run, though nothing came of it', async () => {
    const rota = story('I swapped the ferry rota round in a day when two crews were off sick.');
    const { write, asked } = drafts([rota], () => undefined);

    expect(await write([{ id: 'q1', question: ADAPT }], AT)).toEqual([]);
    // The model's turn comes, and the page is read again: the question is still empty.
    expect(await write([{ id: 'q1', question: ADAPT }], AT)).toEqual([]);
    expect(asked).toHaveLength(1);
  });

  it('goes on to the next story where their AI says one doesn’t answer it, two at most', async () => {
    const first = story('I swapped the ferry rota round in a day when two crews were off sick.');
    const second = story('I moved the night crossing to the morning when the fog came in.');
    const third = story('I rewrote the safety drill for the new boats in a week.');
    const { write, asked } = drafts([first, second, third], () => ({
      ok: false,
      why: 'not an answer to it',
    }));

    expect(await write([{ id: 'q1', question: ADAPT }], AT)).toEqual([]);
    expect(asked).toHaveLength(2);
  });

  it('fills nothing that breaks a rule the form sets, as nothing on the page would say so', async () => {
    const rota = story('I swapped the ferry rota round in a day when two crews were off sick.');
    const { write } = drafts([rota], () => ({
      ok: true,
      words: 'A long answer.',
      broken: [{ rule: { kind: 'most-words', count: 2 }, why: '3 words, over 2' }],
    }));

    expect(await write([{ id: 'q1', question: ADAPT }], AT)).toEqual([]);
  });

  it('fills nothing with a part of the question left out, as nobody’s there to add it', async () => {
    const rota = story('I swapped the ferry rota round in a day when two crews were off sick.');
    const answered = (left: readonly string[]) =>
      drafts([rota], () => ({ ok: true, words: 'I swapped it.', broken: [], left })).write(
        [{ id: 'q1', question: ADAPT }],
        AT,
      );

    expect(await answered(['What would you do differently now?'])).toEqual([]);
    expect(await answered([])).toMatchObject([{ id: 'q1', words: 'I swapped it.' }]);
  });

  it('lets go of what it’s writing at the run’s stop, and asks nothing more', async () => {
    const rota = story('I swapped the ferry rota round in a day when two crews were off sick.');
    const howIWork = entry('how-i-work', { words: 'I write the plan down before the shift.' });
    const stop = new AbortController();
    const signals: (AbortSignal | undefined)[] = [];
    const { write, asked } = drafts([rota, howIWork], undefined, {
      write: (answering, signal) => {
        asked.push(answering);
        signals.push(signal);
        stop.abort();
        return Promise.resolve({ ok: true, words: 'Written.', broken: [] });
      },
    });

    const written = await write(
      [
        { id: 'q1', question: ADAPT },
        { id: 'q2', question: STYLE },
      ],
      AT,
      stop.signal,
    );

    expect(written).toEqual([]);
    expect(asked.map(({ question }) => question)).toEqual([ADAPT]);
    expect(signals).toEqual([stop.signal]);
  });

  it('sends nothing private, nor anything where the bank can’t be read', async () => {
    const hidden = entry('stories', {
      questionKinds: ['a-time-when'],
      words: 'I covered for a colleague who was unwell.',
      private: true,
    });
    const quiet = drafts([hidden]);
    expect(await quiet.write([{ id: 'q1', question: ADAPT }], AT)).toEqual([]);
    expect(quiet.asked).toEqual([]);

    const unread = drafts(() => Promise.reject(new Error('The bank can’t be read.')));
    expect(await unread.write([{ id: 'q1', question: ADAPT }], AT)).toEqual([]);
    expect(unread.asked).toEqual([]);
  });
});
