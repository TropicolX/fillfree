import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import type { Answers, Step } from '../../engine/plan';
import type { Field } from '../../page/snapshot/fields';
import { Profile } from '../../profiles/profile';
import { QueueItem } from '../../queue/item';
import type { Asked } from '../../queue/questions';
import { heardOn, type Heard } from '../../questions/heard';
import { tapFacts } from '../panel/tap-facts';
import { whyAsks, whyParts } from '../panel/why-here';
import { asksOf, startQuestions, toldAsksOf, type StartAsks } from './start-questions';

/* What a made-up queue asks before it starts: on "answer once" cards, or in a form's own words. */

const waiting = (id: string) =>
  QueueItem.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    address: `https://job-boards.greenhouse.io/northwind/jobs/${id}`,
    title: `Fleet Planner ${id}`,
  });

const field = (label: string, more: Partial<Field> = {}): Field => ({
  id: label,
  kind: 'text',
  label,
  group: '',
  hint: '',
  value: '',
  options: [],
  required: true,
  locked: false,
  limits: {},
  ...more,
});

const asked = (
  label: string,
  topic: Asked['topic'],
  from: string[],
  why: Asked['why'] = 'never-guessed',
): Asked => ({
  field: field(label),
  topic,
  why,
  required: true,
  from,
  // Kept under its words, as a field its form asks in words of its own is.
  keptAs: label,
});

const NOTHING_SAID: Answers = { profile: undefined, saved: [], workIn: null };

describe('what a queue asks before it starts', () => {
  it('puts each "answer once" question on its card once, with every application asking it in any words', () => {
    const queue = ['1', '2', '3'].map(waiting);

    const asks = asksOf(
      [
        asked('Salary expectations', 'salary', ['3']),
        asked('When could you start?', 'start-date', ['2']),
        asked('Expected compensation', 'salary', ['1', '3']),
        asked('Have you ever been convicted of a criminal offence?', 'criminal-record', ['1']),
        // An answer saved, that won't fit this form's choices: the form's own to ask.
        asked('Are you willing to relocate?', 'relocation', ['2'], 'no-fit'),
      ],
      queue,
      [],
    );

    // In "answer once"'s order, each with the applications in the queue's.
    expect(asks.cards).toEqual([
      { topic: 'start', from: ['2'] },
      { topic: 'salary', from: ['1', '3'] },
    ]);
    expect(asks.asked.map(({ field: { label } }) => label)).toEqual([
      'Have you ever been convicted of a criminal offence?',
      'Are you willing to relocate?',
    ]);
  });

  it('asks on a card only where nothing is saved for it, and leaves a past job’s question to come up as it runs', () => {
    const queue = ['1', '2'].map(waiting);
    const starting = {
      ...asked('Starting Salary', 'salary', ['1']),
      field: field('Starting Salary', { group: 'Work experience 1' }),
    };

    const asks = asksOf(
      [
        // Saved already, as a range that this form's choices don't hold: the form's own to ask.
        asked('Desired salary band', 'salary', ['2']),
        // A past job's pay: nothing saved can fill it, so it waits for its run.
        starting,
        asked('When could you start?', 'start-date', ['1']),
      ],
      queue,
      ['salary'],
    );

    expect(asks.cards).toEqual([{ topic: 'start', from: ['1'] }]);
    expect(asks.asked.map(({ field: { label } }) => label)).toEqual(['Desired salary band']);
  });

  it('asks what they earn now in the form’s own words, as no card asks it', () => {
    const asks = asksOf(
      [
        { ...asked('Current salary', 'salary', ['1']), isPast: true },
        { ...asked('Current job start date', 'start-date', ['1']), isPast: true },
        asked('Salary expectations', 'salary', ['1']),
      ],
      [waiting('1')],
      [],
    );

    expect(asks.cards).toEqual([{ topic: 'salary', from: ['1'] }]);
    expect(asks.asked.map(({ field: { label } }) => label)).toEqual([
      'Current salary',
      'Current job start date',
    ]);
  });

  it('leaves years in the kind of role to the run, which answers them from the jobs their AI names', () => {
    const role = 'How many years of experience do you have in this type of role?';
    const sonar = 'How many years of experience do you have with sonar?';

    const asks = asksOf(
      [
        asked(role, 'years', ['1'], 'missing'),
        asked('Years of relevant experience', 'years', ['1'], 'missing'),
        // Years with a skill the resume can't date are still theirs to give before the run.
        asked(sonar, 'years', ['1'], 'missing'),
      ],
      [waiting('1')],
      [],
    );

    expect(asks.cards).toEqual([]);
    expect(asks.asked.map(({ field: { label } }) => label)).toEqual([sonar]);
  });

  it('asks self-ID questions on their cards, in "answer once"’s order, and in a form’s words what no card answers', () => {
    const queue = ['1', '2'].map(waiting);

    const asks = asksOf(
      [
        asked('Pronouns', 'pronouns', ['1']),
        asked('Are you Hispanic or Latino?', 'ethnicity', ['2']),
        asked('Race', 'ethnicity', ['1']),
        asked('Do you identify as a person of color?', 'ethnicity', ['1']),
        asked('Do you identify as LGBTQ+?', 'lgbtq', ['2']),
        asked('Sexual orientation', 'sexual-orientation', ['2']),
        asked('Gender', 'gender', ['2']),
      ],
      queue,
      [],
    );

    expect(asks.cards).toEqual([
      { topic: 'gender', from: ['2'] },
      { topic: 'ethnicity', from: ['1', '2'] },
      { topic: 'orientation', from: ['2'] },
      { topic: 'pronouns', from: ['1'] },
    ]);
    expect(asks.asked.map(({ field: { label } }) => label)).toEqual([
      'Do you identify as a person of color?',
      'Do you identify as LGBTQ+?',
    ]);
  });

  it('asks in a form’s words only what a kept answer can fill, from its choices or as words', () => {
    const yesNo = [
      { label: 'Yes', value: 'yes', chosen: false },
      { label: 'No', value: 'no', chosen: false },
    ];
    const record = {
      ...asked('Have you ever been convicted of a criminal offence?', 'criminal-record', ['1']),
      field: field('Have you ever been convicted of a criminal offence?', {
        kind: 'select',
        options: yesNo,
      }),
    };
    const consent = {
      ...asked('I agree to a background check', 'background-check', ['1']),
      field: field('I agree to a background check', { kind: 'checkbox' }),
    };
    const alike = { ...asked('Pronouns', 'pronouns', ['1']), keptAs: undefined };

    const asks = asksOf(
      [record, asked('Mobile number', 'phone', ['1'], 'missing'), consent, alike],
      [waiting('1')],
      [],
    );

    expect(asks.asked.map(({ field: { label }, ask }) => [label, ask.with])).toEqual([
      ['Have you ever been convicted of a criminal offence?', 'buttons'],
      ['Mobile number', 'words'],
    ]);
  });

  it('reads each job’s form once while the page is open, and again one that couldn’t be read', async () => {
    const reads: string[] = [];
    let boardDown = true;
    const read = startQuestions({
      formOf: (address) => {
        reads.push(address.slice(-1));
        if (address.endsWith('2') && boardDown) return Promise.resolve(undefined);
        return Promise.resolve([field('When could you start?')]);
      },
      answers: () => Promise.resolve(NOTHING_SAID),
      whereIs: () => Promise.resolve(undefined),
      saved: () => Promise.resolve([]),
    });
    const queue = ['1', '2'].map(waiting);

    expect((await read(queue)).cards).toEqual([{ topic: 'start', from: ['1'] }]);
    boardDown = false;
    expect((await read(queue)).cards).toEqual([{ topic: 'start', from: ['1', '2'] }]);

    expect(reads).toEqual(['1', '2', '2']);
  });

  it('reads what the person has said once a read, and asks each board where its job is once a page', async () => {
    const asked: string[] = [];
    const read = startQuestions({
      formOf: () => Promise.resolve([field('When could you start?')]),
      answers: () => Promise.resolve(asked.push('answers')).then(() => NOTHING_SAID),
      whereIs: (address) => {
        asked.push(`where is ${address.slice(-1)}`);
        return Promise.resolve(address.endsWith('1') ? ['NO'] : undefined);
      },
      saved: () => Promise.resolve([]),
    });
    const queue = ['1', '2'].map(waiting);

    await read(queue);
    await read(queue);

    // Two reads, as after an answer: each board asked once, a "don't know" kept as well.
    expect(asked).toEqual(['answers', 'where is 1', 'where is 2', 'answers']);
  });

  it('asks nothing once the answer is saved, as the forms are planned again with it', async () => {
    let said = NOTHING_SAID;
    const read = startQuestions({
      formOf: () => Promise.resolve([field('When could you start?')]),
      answers: () => Promise.resolve(said),
      whereIs: () => Promise.resolve(undefined),
      saved: () => Promise.resolve(said.saved),
    });

    expect((await read([waiting('1')])).cards).toHaveLength(1);
    said = { ...NOTHING_SAID, saved: [{ topic: 'start', choice: 'now', date: null }] };

    expect(await read([waiting('1')])).toEqual({ cards: [], asked: [], pieces: [], captures: [] });
  });
  it('asks what drew them to each waiting job, and goes on without one it can’t read', async () => {
    const asked: string[] = [];
    const read = startQuestions({
      formOf: () => Promise.resolve([field('Why do you want to work here?', { kind: 'longText' })]),
      answers: () => Promise.resolve(NOTHING_SAID),
      whereIs: () => Promise.resolve(undefined),
      saved: () => Promise.resolve([]),
      told: () => Promise.resolve({ entries: [], notAsked: [] }),
      whyOf: ({ id }) => {
        asked.push(id);
        return id === '1'
          ? Promise.resolve({ drew: ['Remote'], line: '' })
          : Promise.reject(new Error('The store can’t be read.'));
      },
    });

    const { captures } = await read(['1', '2'].map(waiting));

    expect(asked).toEqual(['1', '2']);
    expect(captures.map(({ tap }) => tap?.asks[0]?.picked)).toEqual([['Remote'], undefined]);
  });

  it('gives a skill check the months every profile the answers hold gives it', async () => {
    const ashore = Profile.parse({ id: 'p1', createdAt: 1, updatedAt: 1, name: 'Ashore' });
    const crossings = Profile.parse({
      id: 'p2',
      createdAt: 1,
      updatedAt: 1,
      name: 'Crossings',
      experience: [
        {
          id: 'j1',
          company: 'Harbour Ferries',
          title: 'Deck officer',
          start: '2019-09',
          current: true,
          highlights: ['Kept the radar plotting watch on the night crossings.'],
        },
      ],
    });
    const read = startQuestions({
      formOf: () =>
        Promise.resolve([field('How proficient are you in radar plotting?', { kind: 'longText' })]),
      answers: () =>
        Promise.resolve({
          ...NOTHING_SAID,
          profile: ashore,
          profiles: [ashore, crossings],
          today: new Date('2026-12-10T12:00:00Z'),
        }),
      whereIs: () => Promise.resolve(undefined),
      saved: () => Promise.resolve([]),
      told: () => Promise.resolve({ entries: [], notAsked: [] }),
    });

    const { captures } = await read([waiting('1')]);

    expect(captures[0]?.tap?.skill).toMatchObject({ months: 87, fromOthers: true });
  });

  it('asks no one how they heard of a job fillfree found, as its run says so itself', async () => {
    const heard = heardOn('greenhouse');
    const read = (heardOf?: (item: QueueItem) => Promise<Heard | undefined>) =>
      startQuestions({
        formOf: () => Promise.resolve([field('How did you hear about this job?')]),
        answers: () => Promise.resolve(NOTHING_SAID),
        whereIs: () => Promise.resolve(undefined),
        saved: () => Promise.resolve([]),
        ...(heardOf === undefined ? {} : { heardOf }),
      });
    const found = QueueItem.parse({ ...waiting('1'), jobId: 'job-1' });

    // A job fillfree found: nothing to ask.
    expect(
      (await read(({ jobId }) => Promise.resolve(jobId === undefined ? undefined : heard))([found]))
        .asked,
    ).toEqual([]);
    // One the person lined up themselves, or with nothing to say where it was found: theirs.
    expect((await read(() => Promise.resolve(undefined))([found])).asked).toHaveLength(1);
    expect((await read()([waiting('2')])).asked).toHaveLength(1);
  });
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const FAILED = 'Tell us about a time something you shipped failed.';
const DRILL = 'How do you approach a safety drill?';
const WINTER = 'What do you think about night crossings in winter?';

/** What each capture asks, and of which applications. */
const capturesIn = ({ captures }: Pick<StartAsks, 'captures'>) =>
  captures.map(({ question, kind, from }) => ({ question, kind, from }));

/** An open question of a form, for the model to write as a run comes to it. */
const open = (label: string, required = true): Step => ({
  field: field(label, { kind: 'longText', required }),
  topic: 'question',
  by: 'model',
});

/** Their story of a disagreement, kept with where it happened or without, as `where` says. */
const story = (where: BankEntry['where'], more: Record<string, unknown> = {}) =>
  BankEntry.parse({
    id: 'story-7',
    createdAt: 1,
    updatedAt: 1,
    shelf: 'stories',
    profileId: null,
    label: 'Swapped the ferry rota',
    where,
    words: 'The skipper wanted the night rota kept, I wanted it swapped, and we tried mine.',
    questionKinds: ['a-time-when', 'disagreement'],
    ...more,
  });

describe('what a queue’s open questions ask before it starts', () => {
  it('asks a piece an entry lacks once for every question it answers, and a capture once for every application asking it alike', () => {
    const untold = story(null);

    const asks = toldAsksOf(
      [
        { id: '1', steps: [open(DISAGREED)] },
        { id: '2', steps: [open(DISAGREED), open(FAILED)] },
        // The same question, with a mark of its own.
        { id: '3', steps: [open(`${FAILED.slice(0, -1)}?`)] },
      ],
      ['1', '2', '3'].map(waiting),
      { entries: [untold], notAsked: [] },
      undefined,
    );

    expect(asks.pieces).toEqual([
      {
        missing: { piece: 'where', entry: untold },
        oneTap: {
          id: JSON.stringify(['where', 'story-7']),
          from: { id: 'story-7', name: 'Swapped the ferry rota', shelf: 'stories' },
          ask: { piece: 'where', choices: expect.any(Array) as unknown },
          failed: false,
        },
        question: DISAGREED,
        from: ['1', '2'],
      },
    ]);
    expect(capturesIn(asks)).toEqual([{ question: FAILED, kind: 'a-time-when', from: ['2', '3'] }]);
  });

  it('opens one capture card an application, none of a kind turned off', () => {
    const asks = toldAsksOf(
      [
        { id: '1', steps: [open(FAILED), open(DRILL), open(WINTER)] },
        { id: '2', steps: [open(WINTER)] },
      ],
      ['1', '2'].map(waiting),
      { entries: [], notAsked: ['a-time-when'] },
      undefined,
    );

    expect(capturesIn(asks)).toEqual([
      { question: DRILL, kind: 'how-you-work', from: ['1'] },
      { question: WINTER, kind: 'opinion', from: ['2'] },
    ]);
  });

  it('asks a why of each application on its own, however alike they word it', () => {
    const WHY = 'Why do you want to work here?';

    const asks = toldAsksOf(
      [
        { id: '1', steps: [open(WHY)] },
        { id: '2', steps: [open(WHY)] },
      ],
      ['1', '2'].map(waiting),
      { entries: [], notAsked: [] },
      undefined,
    );

    expect(capturesIn(asks)).toEqual([
      { question: WHY, kind: 'why', from: ['1'] },
      { question: WHY, kind: 'why', from: ['2'] },
    ]);
    // Each a why card, with the question's parts as the side panel's has them.
    expect(asks.captures.map(({ tap }) => tap?.asks)).toEqual([whyAsks().asks, whyAsks().asks]);
    expect(asks.captures[0]?.tap?.parts).toEqual(whyParts(WHY));
  });

  it('opens a why card with what drew them as they saved its job, and only its own', () => {
    const WHY = 'Why do you want to work here?';
    const saved = { drew: ['The mission', 'The pay'], line: 'I crossed on their night boat.' };

    const asks = toldAsksOf(
      [
        { id: '1', steps: [open(WHY)] },
        { id: '2', steps: [open(WHY)] },
      ],
      ['1', '2'].map(waiting),
      { entries: [], notAsked: [] },
      undefined,
      new Date(),
      new Map([['2', saved]]),
    );

    const [first, second] = asks.captures.map(({ tap }) => tap);
    expect(first?.asks).toEqual(whyAsks().asks);
    expect(first).not.toHaveProperty('line');
    expect(second?.asks).toEqual(whyAsks(saved.drew).asks);
    expect(second?.line).toBe('I crossed on their night boat.');
  });

  it('gives each capture its question’s topic, and a tap card the side panel’s questions for it', () => {
    const ABOUT = 'Tell us a little about yourself.';
    const RADAR = 'How proficient are you in radar plotting?';
    const today = new Date('2026-12-10T12:00:00Z');
    const profile = Profile.parse({
      id: 'p1',
      createdAt: 1,
      updatedAt: 1,
      name: 'Deck officer',
      contact: { fullName: 'Ola Brennan', email: 'ola.b@example.com' },
      experience: [
        {
          id: 'j1',
          company: 'Harbour Ferries',
          title: 'Deck officer',
          start: '2019-09',
          current: true,
          highlights: ['Kept the radar plotting watch on the night crossings.'],
        },
      ],
    });
    // What they want next, from onboarding: about you offers it.
    const wants = BankEntry.parse({
      id: 'why-1',
      createdAt: 1,
      updatedAt: 1,
      shelf: 'why',
      profileId: null,
      words: 'A mate’s ticket on the night crossings.',
      source: 'typed',
    });

    const asks = toldAsksOf(
      [
        { id: '1', steps: [open(ABOUT)] },
        { id: '2', steps: [open(RADAR)] },
        { id: '3', steps: [open(FAILED)] },
      ],
      ['1', '2', '3'].map(waiting),
      { entries: [wants], notAsked: [] },
      profile,
      today,
    );

    const facts = (question: string, kind: 'about-you' | 'skill-check') =>
      tapFacts(question, kind, {
        profile,
        entries: [wants],
        wants: 'A mate’s ticket on the night crossings.',
        today,
      });
    expect(asks.captures).toEqual([
      {
        question: ABOUT,
        kind: 'about-you',
        topic: 'question',
        tap: facts(ABOUT, 'about-you'),
        from: ['1'],
      },
      {
        question: RADAR,
        kind: 'skill-check',
        topic: 'question',
        tap: facts(RADAR, 'skill-check'),
        from: ['2'],
      },
      { question: FAILED, kind: 'a-time-when', topic: 'question', from: ['3'] },
    ]);
    // The resume's span of the skill, to the day it's read.
    expect(asks.captures[1]?.tap?.skill?.months).toBe(87);
    expect(asks.captures[0]?.tap?.about.wants).toBe('A mate’s ticket on the night crossings.');
  });

  it('counts a skill check’s months from the jobs on all their profiles, as the side panel does', () => {
    const RADAR = 'How proficient are you in radar plotting?';
    const today = new Date('2026-12-10T12:00:00Z');
    const ashore = Profile.parse({ id: 'p1', createdAt: 1, updatedAt: 1, name: 'Ashore' });
    const crossings = Profile.parse({
      id: 'p2',
      createdAt: 1,
      updatedAt: 1,
      name: 'Crossings',
      experience: [
        {
          id: 'j1',
          company: 'Harbour Ferries',
          title: 'Deck officer',
          start: '2019-09',
          current: true,
          highlights: ['Kept the radar plotting watch on the night crossings.'],
        },
      ],
    });
    const told = { entries: [], notAsked: [] };
    const asked = (profiles?: Profile[]) =>
      toldAsksOf(
        [{ id: '1', steps: [open(RADAR)] }],
        [waiting('1')],
        told,
        ashore,
        today,
        undefined,
        profiles,
      ).captures[0]?.tap?.skill;

    expect(asked([ashore, crossings])).toMatchObject({ months: 87, fromOthers: true });
    expect(asked()).not.toHaveProperty('months');
  });

  it('opens no capture card for a question the form doesn’t require, which takes no application’s one card', () => {
    const asks = toldAsksOf(
      [
        { id: '1', steps: [open(FAILED, false), open(DRILL)] },
        { id: '2', steps: [open(WINTER, false)] },
      ],
      ['1', '2'].map(waiting),
      { entries: [], notAsked: [] },
      undefined,
    );

    expect(capturesIn(asks)).toEqual([{ question: DRILL, kind: 'how-you-work', from: ['1'] }]);
  });

  it('asks nothing of a question the bank covers, nor of one that’s the person’s, nor of one whose wording says no kind', () => {
    // Worded as a story, but never guessed: asked on "answer once"'s card, never captured.
    const theirs: Step = {
      field: field('Give an example of your salary expectations.', { kind: 'longText' }),
      topic: 'salary',
      by: 'person',
      why: 'never-guessed',
    };

    const asks = toldAsksOf(
      [{ id: '1', steps: [open(DISAGREED), theirs, open('Please elaborate on the above.')] }],
      [waiting('1')],
      { entries: [story({ kind: 'job', name: 'Harbour Ferries' })], notAsked: [] },
      undefined,
    );

    expect(asks).toEqual({ pieces: [], captures: [] });
  });

  it('asks no application what it was answered for it alone, as its run fills that first', async () => {
    const WHY = 'Why do you want to work here?';
    const read = startQuestions({
      formOf: () => Promise.resolve([field(WHY, { kind: 'longText' })]),
      answers: () => Promise.resolve({ ...NOTHING_SAID, kept: [] }),
      whereIs: () => Promise.resolve(undefined),
      saved: () => Promise.resolve([]),
      told: () => Promise.resolve({ entries: [], notAsked: [] }),
    });
    const answered = QueueItem.parse({
      ...waiting('1'),
      answers: [{ question: WHY, words: 'The night routes, and the crews who run them.' }],
    });

    expect(capturesIn(await read([answered, waiting('2')]))).toEqual([
      { question: WHY, kind: 'why', from: ['2'] },
    ]);
  });

  it('asks what they’ve told under the profile the runs fill from, read again each time, and nothing where it can’t be read', async () => {
    const profile = Profile.parse({
      id: 'p1',
      createdAt: 1,
      updatedAt: 1,
      name: 'Deck officer',
      contact: { fullName: 'Ola Brennan', email: 'ola.b@example.com' },
    });
    // Kept with where it happened, under the deck officer profile alone.
    let entries = [story({ kind: 'job', name: 'Harbour Ferries' }, { profileId: 'p1' })];
    let told: (() => Promise<{ entries: BankEntry[]; notAsked: [] }>) | undefined = () =>
      Promise.resolve({ entries, notAsked: [] });
    let answers: Answers = { ...NOTHING_SAID, profile };
    const read = startQuestions({
      formOf: () => Promise.resolve([field(DISAGREED, { kind: 'longText' })]),
      answers: () => Promise.resolve(answers),
      whereIs: () => Promise.resolve(undefined),
      saved: () => Promise.resolve([]),
      told: () => told?.() ?? Promise.reject(new Error('The bank could not be read.')),
    });

    expect((await read([waiting('1')])).captures).toEqual([]);
    // Under no profile, the deck officer's story isn't theirs to use.
    answers = NOTHING_SAID;
    expect((await read([waiting('1')])).captures).toHaveLength(1);
    // Kept without its place since: one tap to ask, under the profile again.
    answers = { ...NOTHING_SAID, profile };
    entries = [story(null, { profileId: 'p1' })];
    expect((await read([waiting('1')])).pieces).toHaveLength(1);
    told = undefined;
    expect(await read([waiting('1')])).toMatchObject({ pieces: [], captures: [] });
  });

  it('says an AI is there to hear a story only where one is connected', async () => {
    let canHear: boolean | undefined;
    const read = startQuestions({
      formOf: () => Promise.resolve([field(DISAGREED, { kind: 'longText' })]),
      answers: () => Promise.resolve(NOTHING_SAID),
      whereIs: () => Promise.resolve(undefined),
      saved: () => Promise.resolve([]),
      told: () =>
        Promise.resolve({
          entries: [],
          notAsked: [],
          ...(canHear === undefined ? {} : { canHear }),
        }),
    });

    expect(await read([waiting('1')])).not.toHaveProperty('canHear');
    canHear = false;
    expect(await read([waiting('1')])).not.toHaveProperty('canHear');
    canHear = true;
    expect((await read([waiting('1')])).canHear).toBe(true);
  });
});
