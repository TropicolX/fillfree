import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import { kindFromWording } from '../../questions/kinds';
import type { Told } from '../../writing/write';
import type { Card } from './cards';
import { drafting } from './drafting';
import { changeOf, entriesFor, storyEach, takenFrom, type KindOf } from './drafts';
import type { Draft } from './seen';

/* Which of a made-up person's entries a question's draft is written from, best fit first. */

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const AT_HARBOUR = { kind: 'job', name: 'Harbour Ferries' };
const asking = { profileId: 'p1' };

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
    where: AT_HARBOUR,
    words: 'The ferry rota left the harbour short, so I swapped the shifts round.',
    ...more,
  });
}

const ids = (entries: readonly BankEntry[]) => entries.map(({ id }) => id);

describe('the entries a question’s draft is written from', () => {
  it('takes only the stories on the question’s theme, newest first: one off it doesn’t fit', () => {
    const olderOn = entry('stories', { questionKinds: ['a-time-when', 'disagreement'] });
    const newerOff = entry('stories', { questionKinds: ['a-time-when', 'deadline'] });
    const newerOn = entry('stories', { questionKinds: ['a-time-when', 'disagreement'] });
    const newestOff = entry('stories', { questionKinds: ['a-time-when'] });

    expect(ids(entriesFor(DISAGREED, [olderOn, newerOff, newerOn, newestOff], asking))).toEqual(
      ids([newerOn, olderOn]),
    );
    expect(entriesFor(DISAGREED, [newerOff, newestOff], asking)).toEqual([]);
  });

  it('takes none where a story off its theme gives another figure for it', () => {
    const four = entry('stories', {
      questionKinds: ['a-time-when', 'disagreement'],
      facts: [{ id: 'f1', text: 'led 4 people', confirmed: true }],
    });
    const six = entry('stories', {
      questionKinds: ['a-time-when', 'lead'],
      facts: [{ id: 'f2', text: 'led 6 people', confirmed: true }],
    });
    // Which is right is theirs to say first, on its one tap.
    expect(entriesFor(DISAGREED, [four, six], asking)).toEqual([]);
    expect(ids(entriesFor(DISAGREED, [four], asking))).toEqual(ids([four]));
  });

  it('takes any story, newest first, for a question on no theme', () => {
    const older = entry('stories', { questionKinds: ['a-time-when', 'deadline'] });
    const newer = entry('stories', { questionKinds: ['a-time-when'] });

    expect(
      ids(entriesFor('Tell us about a time you had to adapt quickly.', [older, newer], asking)),
    ).toEqual(ids([newer, older]));
  });

  it('takes first the story that shares most of the question’s words, though it’s older', () => {
    const automated = entry('stories', {
      questionKinds: ['a-time-when'],
      words: 'I automated the ferry rota with a script, so nobody filled it in by hand.',
    });
    const newer = entry('stories', { questionKinds: ['a-time-when'] });
    const newest = entry('stories', { questionKinds: ['a-time-when'] });

    expect(
      ids(
        entriesFor(
          'Tell us about a time you automated a manual process.',
          [newer, automated, newest],
          asking,
        ),
      ),
    ).toEqual(ids([automated, newest, newer]));
  });

  it('never takes a private story, one kept under another profile, or one still missing a piece', () => {
    const on = { questionKinds: ['a-time-when', 'disagreement'] };
    const ready = entry('stories', on);
    const hidden = entry('stories', { ...on, private: true });
    const elsewhere = entry('stories', { ...on, profileId: 'p2' });
    const noWhere = entry('stories', { ...on, where: null });

    expect(ids(entriesFor(DISAGREED, [ready, hidden, elsewhere], asking))).toEqual(ids([ready]));
    // One that needs a piece leaves the question to its one tap, not a draft.
    expect(entriesFor(DISAGREED, [noWhere], asking)).toEqual([]);
  });

  it('writes a question of another kind from its own shelf, and a why only from this job’s', () => {
    const howIWork = entry('how-i-work', {
      words: 'I write the plan down before the shift starts.',
    });
    const wantsNext = entry('why', { words: 'A crew of my own to run.' });
    const forThisJob = entry('why', { jobId: 'j1', words: 'Your night crossings.' });

    expect(ids(entriesFor('What’s your working style?', [howIWork], asking))).toEqual(
      ids([howIWork]),
    );
    expect(entriesFor('Why do you want to work here?', [wantsNext], asking)).toEqual([]);
    expect(
      ids(
        entriesFor('Why do you want to work here?', [wantsNext, forThisJob], {
          ...asking,
          jobId: 'j1',
        }),
      ),
    ).toEqual(ids([forThisJob]));
  });

  it('writes a question their AI sorted as one sorted from its wording, but never a sensitive one', () => {
    const howIWork = entry('how-i-work', {
      words: 'I write the plan down before the shift starts.',
    });
    const unclear = 'What will you bring to the crossings?';

    expect(entriesFor(unclear, [howIWork], asking)).toEqual([]);
    expect(ids(entriesFor(unclear, [howIWork], asking, 'how-you-work'))).toEqual(ids([howIWork]));
    expect(entriesFor(unclear, [howIWork], asking, 'sensitive')).toEqual([]);
  });

  it('gives none for a question no shelf answers', () => {
    expect(entriesFor('What is your notice period?', [entry('stories')], asking)).toEqual([]);
  });
});

describe('the story each question of an application has (no story twice)', () => {
  const PUSHED_BACK = 'Describe a time you pushed back on a decision.';
  const on = { questionKinds: ['a-time-when', 'disagreement'] };

  it('is the one it holds, then, in the form’s order, the newest that fits and none has', () => {
    const older = entry('stories', on);
    const newer = entry('stories', on);
    const both = [DISAGREED, PUSHED_BACK];

    expect(storyEach(both, [older, newer], asking, new Map())).toEqual(
      new Map([
        [DISAGREED, newer.id],
        [PUSHED_BACK, older.id],
      ]),
    );
    // The second question holds the newer story already, so the first takes the older one.
    expect(storyEach(both, [older, newer], asking, new Map([[PUSHED_BACK, newer.id]]))).toEqual(
      new Map([
        [PUSHED_BACK, newer.id],
        [DISAGREED, older.id],
      ]),
    );
    // With one story, the second question has none.
    expect(storyEach(both, [newer], asking, new Map())).toEqual(new Map([[DISAGREED, newer.id]]));
  });

  it('gives a story first to the question it fits best, though another comes before it', () => {
    const story = { questionKinds: ['a-time-when'] };
    const other = entry('stories', story);
    const automated = entry('stories', {
      ...story,
      words: 'I automated the ferry rota with a script, so nobody filled it in by hand.',
    });
    const adapted = 'Tell us about a time you had to adapt quickly.';
    const automating = 'Tell us about a time you automated a manual process.';

    expect(storyEach([adapted, automating], [other, automated], asking, new Map())).toEqual(
      new Map([
        [automating, automated.id],
        [adapted, other.id],
      ]),
    );
  });

  it('counts only stories: an entry on another shelf answers every question it fits', () => {
    const howIWork = entry('how-i-work', { words: 'I write the plan down before the shift.' });
    const asked = ['What’s your working style?', 'How do you like to work?'];
    expect(storyEach(asked, [howIWork], asking, new Map())).toEqual(new Map());
  });

  it('takes each question’s kind from their AI’s sort, where its wording doesn’t say it', () => {
    const story = entry('stories', { questionKinds: ['a-time-when'] });
    const unclear = 'What will you bring to the crossings?';
    const sorted = (question: string) => (question === unclear ? 'a-time-when' : undefined);

    expect(storyEach([unclear], [story], asking, new Map())).toEqual(new Map());
    expect(storyEach([unclear], [story], asking, new Map(), () => [], sorted)).toEqual(
      new Map([[unclear, story.id]]),
    );
  });

  it('is the same for a capture card as for the drafts, with the kinds their AI sorted', () => {
    const story = entry('stories', { questionKinds: ['a-time-when'] });
    const unclear = 'What will you bring to the crossings?';
    const adapt = 'Tell us about a time you had to adapt quickly.';
    const card = (id: string, question: string): Card => ({
      id,
      question,
      about: '',
      hint: '',
      why: '',
      ask: { with: 'words', lines: 'several', type: 'text' },
    });
    const draft = drafting(
      {
        seen: () => ({ is: 'looking' }),
        show: () => undefined,
        held: undefined,
      },
      () => Promise.resolve(undefined),
      {},
      () => undefined,
      () => undefined,
    );
    const notFor = (kindOf?: KindOf) =>
      draft.notFor(
        { tabId: 7, title: 'Deck Officer at Harbour Ferries' },
        [card('e5', unclear), card('e6', adapt)],
        [story],
        asking,
        kindOf,
      );

    expect(notFor()(adapt)).toEqual([]);
    expect(
      notFor((question) => (question === unclear ? 'a-time-when' : kindFromWording(question)))(
        adapt,
      ),
    ).toEqual([story.id]);
  });

  it('keeps from each question the stories the others have', () => {
    const each = new Map([
      [DISAGREED, 'e1'],
      [PUSHED_BACK, 'e2'],
    ]);
    expect(takenFrom(each, DISAGREED)).toEqual(['e2']);
    expect(takenFrom(each, 'Why us?')).toEqual(['e1', 'e2']);
  });
});

describe('the change kept as a draft is filled in', () => {
  const story = entry('stories', { id: 'story-rota' }) as Told;
  const written: Draft = {
    id: 'e5',
    from: { id: 'story-rota', name: '', shelf: 'stories' },
    state: 'written',
    words: 'I swapped the ferry rota round.',
    broken: [],
  };
  const filling = { question: DISAGREED, entry: story, draft: written };

  it('is their AI’s draft and what they changed it to, with the question, its kind and the entry', () => {
    expect(changeOf(filling, 'I swapped the rota round myself.', 'p1')).toEqual({
      profileId: 'p1',
      entryId: 'story-rota',
      question: DISAGREED,
      kind: 'a-time-when',
      theme: 'disagreement',
      drafted: 'I swapped the ferry rota round.',
      filled: 'I swapped the rota round myself.',
    });
  });

  it('is none for a draft as written, or changed only in its spacing, or emptied', () => {
    expect(changeOf(filling, 'I swapped the ferry rota round.', 'p1')).toBeUndefined();
    expect(changeOf(filling, ' I swapped the ferry\nrota  round. ', 'p1')).toBeUndefined();
    expect(changeOf(filling, '  ', 'p1')).toBeUndefined();
  });

  it('has the kind their AI sorted the question as, where its words say none', () => {
    const unclear = { ...filling, question: 'In 50 words, what would you bring?' };
    expect(
      changeOf({ ...unclear, kind: 'a-time-when' }, 'I swapped the rota round myself.', 'p1'),
    ).toMatchObject({ question: unclear.question, kind: 'a-time-when', theme: null });
  });

  it('is none for their own words, a private entry, or a question of no kind', () => {
    const own = { ...filling, draft: { ...written, state: 'own' as const } };
    expect(changeOf(own, 'I swapped the rota round myself.', 'p1')).toBeUndefined();
    const hidden = { ...filling, entry: { ...story, private: true } };
    expect(changeOf(hidden, 'I swapped the rota round myself.', 'p1')).toBeUndefined();
    const unclear = { ...filling, question: 'In 50 words, what would you bring?' };
    expect(changeOf(unclear, 'I swapped the rota round myself.', 'p1')).toBeUndefined();
  });
});
