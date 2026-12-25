import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { toProviderError } from '../../ai/errors';
import { OfferChanged, type Offer } from '../../ai/offer';
import type { Task } from '../../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../../ai/scripted-provider';
import { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { KeptLetters } from '../../letters/kept-letters';
import { FLOOD, PARTS, PLANNER } from '../../letters/letter.fixture';
import type { ModelLetter } from '../../letters/request';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { ChangesRepository } from '../../writing/changes-repository';
import type { Changed } from '../../writing/write';
import { letters } from './letters';

/** What's logged as each test runs. */
let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => logged.push({ level, message }));
afterEach(() => {
  logged = [];
});
afterAll(restoreLog);

const dbs: AppDb[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const STAMP = 'a'.repeat(64);
const JOB = Job.parse({
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'example',
  sourceId: 'job-1',
  title: 'Transport Planner',
  company: 'Practice Studio',
  place: 'Leeds',
  listing: 'https://jobs.example.com/job-1',
});
const POSTING: KeptPosting = { jobId: 'job-1', from: 'example|job-1', stamp: STAMP, parts: PARTS };

/** Their AI's letter, with no tell-tale in it, so it's the one request. */
const WRITTEN: ModelLetter = {
  paragraphs: [
    { from: 'opening', words: 'I’d like to apply for the Transport Planner role in Leeds.' },
    { from: 'J1', words: 'At Northwind Freight I plan delivery routes for 40 drivers.' },
    { from: 'closing', words: 'I’d be glad to talk about the role.' },
  ],
};
const AGAIN = { words: 'I plan delivery routes for 40 drivers at Northwind Freight.' };

interface World {
  steps?: readonly ScriptStep[];
  /** How their AI answers, where it isn't by its script. */
  answer?: (task: Task<unknown>, signal: AbortSignal) => Promise<unknown>;
  noAi?: boolean;
  takesAtMost?: number;
  profile?: Profile;
  posting?: KeptPosting;
  db?: AppDb;
  voice?: readonly string[];
  changes?: readonly Changed[];
  /** The store fails every keep. */
  unkept?: boolean;
  /** The store as the service has it, where it isn't the store itself. */
  kept?: (store: KeptLetters) => Pick<KeptLetters, 'of' | 'ofProfile' | 'keep' | 'edit' | 'place'>;
  /** What they made of a letter can't be kept as a change. */
  unlearnt?: boolean;
  /** While `now` is true, the bank can't be read. */
  unread?: { now: boolean };
  /** How they write and their last letters can't be read. */
  unvoiced?: boolean;
}

function freshDb() {
  const db = new AppDb(crypto.randomUUID());
  dbs.push(db);
  return db;
}

function service({
  steps = [{ value: WRITTEN }],
  answer,
  noAi = false,
  takesAtMost = 60_000,
  profile = PLANNER,
  posting = POSTING,
  db = freshDb(),
  voice = [],
  changes = [],
  unkept = false,
  kept,
  unlearnt = false,
  unread = { now: false },
  unvoiced = false,
}: World = {}) {
  const store = new KeptLetters(db);
  const learnt = new ChangesRepository(db);
  const closed = () => Promise.reject(new Error('The database is closed.'));
  const ai = scriptedProvider(steps, {
    id: 'anthropic',
    ref: { kind: 'anthropic' },
    capabilities: DEFAULT_CAPABILITIES.anthropic,
  });
  const run = <T>(task: Task<T>, signal: AbortSignal): Promise<T> =>
    answer === undefined
      ? task.run(ai).then(({ value }) => value)
      : (answer(task, signal) as Promise<T>);
  const made = letters({
    inUse: () => Promise.resolve(profile),
    profile: (id) => Promise.resolve(id === profile.id ? profile : undefined),
    profiles: () => Promise.resolve([profile]),
    entries: () =>
      unread.now ? Promise.reject(new Error('The bank can’t be read.')) : Promise.resolve([FLOOD]),
    job: (jobId) => Promise.resolve(jobId === JOB.id ? JOB : undefined),
    posting: (jobId) => Promise.resolve(jobId === posting.jobId ? posting : undefined),
    voice: () => (unvoiced ? closed() : Promise.resolve(voice)),
    changes: () => (unvoiced ? closed() : Promise.resolve(changes)),
    learn: unlearnt ? closed : (jobId, id, change) => learnt.keepLetter(jobId, id, change),
    ais: () => Promise.resolve({ connected: noAi ? [] : [ai], spent: {} }),
    models: () => Promise.resolve(new Map([[ai.id, 'claude-opus-5-5']])),
    ask: run,
    takesAtMost,
    kept: unkept
      ? {
          of: store.of.bind(store),
          ofProfile: store.ofProfile.bind(store),
          keep: closed,
          edit: closed,
          place: closed,
        }
      : (kept?.(store) ?? store),
    now: () => new Date('2026-12-12T12:00:00Z'),
  });
  return { made, ai, store, db };
}

/** The letter a job opens on, and what writing it would be, which most cases here have. */
async function opened(made: ReturnType<typeof service>['made']) {
  const here = await made.open('job-1');
  if (here?.offer === undefined) throw new Error('It should open with an offer.');
  return { ...here, offer: here.offer };
}

describe('a cover letter for a job, for its page', () => {
  it('opens on its frame and a paragraph of their own, unkept, with its price', async () => {
    const { made, ai, store } = service();
    const { letter, kept, changed, offer, again, rewriting, starts } = await opened(made);

    expect(letter.frame).toEqual({
      // Today, as the language these tests run in writes it: `frame.test.ts` names two.
      date: new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(
        new Date('2026-12-12T12:00:00Z'),
      ),
      to: ['Practice Studio', 'Leeds'],
      greeting: 'Dear hiring team at Practice Studio,',
      signOff: 'Kind regards,',
      name: 'Ines Marlow',
    });
    expect(letter.paragraphs).toEqual([{ words: '', flags: [] }]);
    // With lines of theirs it could start with.
    expect(starts[0]?.words).toMatch(/^I’ve been a Route Planner at Northwind Freight since 2021/u);
    expect([kept, changed, again, rewriting.size]).toEqual([false, false, undefined, 0]);
    expect(offer).toEqual(
      expect.objectContaining({ account: 'Anthropic', price: expect.any(Number) as unknown }),
    );
    expect(ai.requests).toHaveLength(0);
    expect(await store.of('job-1', PLANNER, STAMP)).toBeUndefined();
  });

  it('writes as offered and keeps it, each paragraph beside its words as written', async () => {
    const { made, ai } = service();
    const { offer } = await opened(made);
    const letter = await made.write('job-1', PLANNER.id, offer);

    expect(ai.requests).toHaveLength(1);
    expect(letter.paragraphs).toEqual([
      { ...paragraph(0), from: { part: 'opening' } },
      { ...paragraph(1), from: { part: 'job', id: 'x1' } },
      { ...paragraph(2), from: { part: 'closing' } },
    ]);
    const after = await opened(made);
    expect([after.letter, after.kept, after.changed]).toEqual([letter, true, false]);
    // Writing one again has a price of its own, now one is their AI's.
    expect(after.again).toEqual(expect.objectContaining({ account: 'Anthropic' }));
  });

  it('sends how they write and their last letters with it', async () => {
    const voice = ['Short sentences, like “I plan routes.”'];
    const changes = [{ drafted: 'I am writing to apply.', filled: 'I’d like to apply.' }];
    const { made, ai } = service({ voice, changes });
    await made.write('job-1', PLANNER.id, (await opened(made)).offer);
    const sent = ai.requests[0]?.messages.map(({ content }) => content).join('\n') ?? '';
    expect(sent).toContain('Short sentences, like “I plan routes.”');
    expect(sent).toContain('I’d like to apply.');
  });

  it('writes it where how they write can’t be read, and logs why', async () => {
    const { made } = service({ unvoiced: true });
    expect(
      (await made.write('job-1', PLANNER.id, (await opened(made)).offer)).paragraphs,
    ).toHaveLength(3);
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Documents: how they write couldn’t be read for a letter',
    });
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Documents: the changes made to letters couldn’t be read',
    });
  });

  it('sends nothing where what writing costs has changed since it was offered', async () => {
    const { made, ai } = service();
    const { offer } = await opened(made);
    const stale: Offer = { ...offer, price: (offer.price ?? 0) / 2 };
    const failed = await made.write('job-1', PLANNER.id, stale).catch((error: unknown) => error);
    expect(failed).toBeInstanceOf(OfferChanged);
    expect(ai.requests).toHaveLength(0);
  });

  it('writes it at a price said no higher than shown, as their edits move it', async () => {
    const { made, ai } = service();
    const { offer } = await opened(made);
    // What they made of their letters goes with it, so its price moves a little as they edit.
    const shown: Offer = { ...offer, price: (offer.price ?? 0) + 0.000_01 };
    await made.write('job-1', PLANNER.id, shown);
    expect(ai.requests).toHaveLength(1);
  });

  it('joins a request still running, and shows it running when the page opens again', async () => {
    let answer: (found: unknown) => void = () => undefined;
    let asked = 0;
    const { made } = service({
      answer: () => {
        asked += 1;
        return new Promise((resolve) => {
          answer = resolve;
        });
      },
    });
    const { offer } = await opened(made);
    const first = made.write('job-1', PLANNER.id, offer);
    expect(made.write('job-1', PLANNER.id, offer)).toBe(first);
    expect((await made.open('job-1'))?.writing).toBe(first);

    await expect.poll(() => asked).toBe(1);
    answer(WRITTEN);
    expect((await first).paragraphs).toHaveLength(3);
    expect((await made.open('job-1'))?.writing).toBeUndefined();
  });

  it('says a wait past its time as a timeout', async () => {
    const { made } = service({
      takesAtMost: 5,
      answer: (_, signal) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('Stopped.'));
          });
        }),
    });
    const { offer } = await opened(made);
    const failed = await made.write('job-1', PLANNER.id, offer).catch((error: unknown) => error);
    expect(toProviderError(failed).kind).toBe('timeout');
  });

  it('writes one paragraph again from the letter as they left it, in its place', async () => {
    const { made, ai } = service({ steps: [{ value: WRITTEN }, { value: AGAIN }] });
    await made.write('job-1', PLANNER.id, (await opened(made)).offer);
    const { letter, again } = await opened(made);
    if (again === undefined) throw new Error('It should offer writing one again.');
    const frame = { ...letter.frame, greeting: 'Dear Practice Studio,' };
    const words = ['My own opening.', paragraph(1).words, paragraph(2).words];
    expect(await made.edit('job-1', PLANNER.id, { frame, words })).toBe(true);

    const placed = await made.again('job-1', PLANNER.id, 1, again);
    expect(placed).toEqual({ ...paragraph(1, AGAIN.words), from: { part: 'job', id: 'x1' } });
    expect(ai.requests[1]?.messages[1]?.content).toContain('1. My own opening.');
    const after = (await made.open('job-1'))?.letter;
    expect(after?.frame).toEqual(frame);
    expect(after?.paragraphs.map(({ words: each }) => each)).toEqual([
      'My own opening.',
      AGAIN.words,
      paragraph(2).words,
    ]);
  });

  it('sends no paragraph again once what they typed makes it dearer than shown', async () => {
    const { made, ai } = service();
    await made.write('job-1', PLANNER.id, (await opened(made)).offer);
    const { letter, again } = await opened(made);
    if (again === undefined) throw new Error('It should offer writing one again.');
    const long = 'I plan delivery routes for 40 drivers. '.repeat(250);
    const words = [long, paragraph(1).words, paragraph(2).words];
    await made.edit('job-1', PLANNER.id, { frame: letter.frame, words });

    const failed = await made.again('job-1', PLANNER.id, 1, again).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(OfferChanged);
    expect(ai.requests).toHaveLength(1);
  });

  it('writes no paragraph of their own again, and none past the letter', async () => {
    const { made, ai } = service();
    const { offer, letter } = await opened(made);
    expect(await made.edit('job-1', PLANNER.id, { frame: letter.frame, words: ['Mine.'] })).toBe(
      true,
    );
    for (const at of [0, 3]) {
      const failed = await made.again('job-1', PLANNER.id, at, offer).catch((e: unknown) => e);
      expect(failed).toBeInstanceOf(OfferChanged);
    }
    expect(ai.requests).toHaveLength(0);
  });

  it('keeps their own letter once they type, and not words for paragraphs it hasn’t', async () => {
    const { made } = service();
    const { letter } = await opened(made);
    const { frame } = letter;
    expect(await made.edit('job-1', PLANNER.id, { frame, words: ['One.', 'Two.'] })).toBe(false);
    expect((await made.open('job-1'))?.kept).toBe(false);
    expect(await made.edit('job-1', PLANNER.id, { frame, words: ['Mine.'] })).toBe(true);
    const after = await made.open('job-1');
    expect([after?.kept, after?.letter.paragraphs]).toEqual([
      true,
      [{ words: 'Mine.', flags: [] }],
    ]);
    expect(await made.edit('job-1', PLANNER.id, { frame, words: ['Mine, again.'] })).toBe(true);
    expect((await made.open('job-1'))?.letter.paragraphs[0]?.words).toBe('Mine, again.');
  });

  it('keeps their words in the order they typed them, however long a keep takes', async () => {
    const held = Promise.withResolvers<undefined>();
    let keeps = 0;
    const { made, store } = service({
      kept: (them) => ({
        of: them.of.bind(them),
        ofProfile: them.ofProfile.bind(them),
        edit: them.edit.bind(them),
        place: them.place.bind(them),
        keep: async (letter) => {
          keeps += 1;
          if (keeps === 1) await held.promise;
          return them.keep(letter);
        },
      }),
    });
    const { frame } = (await opened(made)).letter;
    const first = made.edit('job-1', PLANNER.id, { frame, words: ['I'] });
    const second = made.edit('job-1', PLANNER.id, { frame, words: ['I plan'] });
    setTimeout(() => {
      held.resolve(undefined);
    }, 50);
    await second;
    await made.edit('job-1', PLANNER.id, { frame, words: ['I plan routes.'] });
    await first;

    const found = await store.of('job-1', PLANNER, STAMP);
    expect(found?.letter.paragraphs.map(({ words }) => words)).toEqual(['I plan routes.']);
  });

  it('puts back a paragraph, and the letter as it was, for Undo', async () => {
    const { made } = service({ steps: [{ value: WRITTEN }, { value: AGAIN }, { value: WRITTEN }] });
    const before = await made.write('job-1', PLANNER.id, (await opened(made)).offer);
    const { again, offer } = await opened(made);
    if (again === undefined) throw new Error('It should offer writing one again.');
    await made.again('job-1', PLANNER.id, 1, again);
    const was = before.paragraphs[1];
    if (was === undefined) throw new Error('No paragraph.');
    expect(await made.putBack('job-1', PLANNER.id, 1, was)).toBe(true);
    expect((await made.open('job-1'))?.letter).toEqual(before);

    await made.write('job-1', PLANNER.id, offer);
    expect(await made.restore(before)).toBe(true);
    expect((await made.open('job-1'))?.letter).toEqual(before);
  });

  it('keeps what they make of the letter as a change, and none once it’s as written', async () => {
    const { made, db } = service({
      steps: [{ value: WRITTEN }, { value: AGAIN }, { value: WRITTEN }],
    });
    const before = await made.write('job-1', PLANNER.id, (await opened(made)).offer);
    const { letter, again, offer } = await opened(made);
    if (again === undefined) throw new Error('It should offer writing one again.');
    const as = (...words: string[]) => words.join('\n\n');
    const learnt = async () =>
      (await db.changes.toArray()).map(({ drafted, filled }) => ({ drafted, filled }));
    expect(await learnt()).toEqual([]);

    const { words: opening } = paragraph(0);
    const { words: story } = paragraph(1);
    const { words: closing } = paragraph(2);
    const words = ['My own opening.', story, closing];
    await made.edit('job-1', PLANNER.id, { frame: letter.frame, words });
    expect(await db.changes.toArray()).toEqual([
      expect.objectContaining({
        id: `letter job-1 ${PLANNER.id}`,
        profileId: PLANNER.id,
        kind: 'cover-letter',
        question: 'Transport Planner at Practice Studio',
        drafted: as(opening, story, closing),
        filled: as('My own opening.', story, closing),
      }),
    ]);

    const placed = await made.again('job-1', PLANNER.id, 1, again);
    const now = { drafted: as(opening, AGAIN.words, closing) };
    expect(await learnt()).toEqual([
      { ...now, filled: as('My own opening.', AGAIN.words, closing) },
    ]);

    const was = before.paragraphs[1];
    if (was === undefined) throw new Error('No paragraph.');
    await made.putBack('job-1', PLANNER.id, 1, was);
    expect((await learnt())[0]?.drafted).toBe(as(opening, story, closing));

    await made.write('job-1', PLANNER.id, offer);
    await made.restore(before);
    expect(await learnt()).toEqual([]);
    expect(placed.words).toBe(AGAIN.words);
  });

  it('keeps their edit where what they made of the letter can’t be learnt', async () => {
    const { made } = service({ unlearnt: true });
    await made.write('job-1', PLANNER.id, (await opened(made)).offer);
    const { letter } = await opened(made);
    const words = ['Mine.', paragraph(1).words, paragraph(2).words];
    expect(await made.edit('job-1', PLANNER.id, { frame: letter.frame, words })).toBe(true);
    expect((await made.open('job-1'))?.letter.paragraphs[0]?.words).toBe('Mine.');
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Documents: what a change to a letter teaches couldn’t be kept',
    });
  });

  it('keeps their edit and Undo where what’s true of them can’t be read to learn', async () => {
    const unread = { now: false };
    const { made, store } = service({
      steps: [{ value: WRITTEN }, { value: AGAIN }],
      unread,
    });
    const before = await made.write('job-1', PLANNER.id, (await opened(made)).offer);
    const { letter, again } = await opened(made);
    if (again === undefined) throw new Error('It should offer writing one again.');
    await made.again('job-1', PLANNER.id, 1, again);
    const was = before.paragraphs[1];
    if (was === undefined) throw new Error('No paragraph.');
    unread.now = true;

    const words = ['Mine.', AGAIN.words, paragraph(2).words];
    expect(await made.edit('job-1', PLANNER.id, { frame: letter.frame, words })).toBe(true);
    expect(await made.putBack('job-1', PLANNER.id, 1, was)).toBe(true);
    expect(await made.restore(before)).toBe(true);
    expect((await store.of('job-1', PLANNER, STAMP))?.letter).toEqual(before);
  });

  it('still shows the letter as they left it once the posting has changed, saying so', async () => {
    const db = freshDb();
    const { made } = service({ db });
    const letter = await made.write('job-1', PLANNER.id, (await opened(made)).offer);
    const moved = service({ db, posting: { ...POSTING, stamp: 'b'.repeat(64) } }).made;
    const after = await moved.open('job-1');
    expect([after?.letter, after?.changed]).toEqual([letter, true]);
  });

  it('gives the letter it wrote where it can’t be kept, and says words aren’t', async () => {
    const { made } = service({ unkept: true });
    const { offer, letter } = await opened(made);
    expect((await made.write('job-1', PLANNER.id, offer)).paragraphs).toHaveLength(3);
    expect(await made.edit('job-1', PLANNER.id, { frame: letter.frame, words: ['Mine.'] })).toBe(
      false,
    );
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Documents: a cover letter couldn’t be kept',
    });
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Documents: a cover letter’s words couldn’t be kept over it',
    });
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Documents: a cover letter of their own couldn’t be kept',
    });
  });

  it('says why where no AI of theirs can write it, or there’s nothing to write from', async () => {
    const without = await service({ noAi: true }).made.open('job-1');
    expect([without?.offer, without?.why]).toEqual([undefined, expect.any(String)]);

    const empty = Profile.parse({ ...PLANNER, experience: [], projects: [] });
    const none = await service({ profile: empty }).made.open('job-1');
    expect([none?.offer, none?.nothing]).toEqual([undefined, true]);
  });
});

describe('a cover letter for a job, as its detail leads to it', () => {
  it('offers their AI writing it at the price its page says, keeping nothing', async () => {
    const { made, store } = service();
    const way = await made.wayIn('job-1');
    expect(way).toEqual({
      profileId: PLANNER.id,
      offer: (await opened(made)).offer,
      asked: false,
    });
    expect(await store.of('job-1', PLANNER, STAMP)).toBeUndefined();
  });

  it('offers nothing to press where no AI of theirs can write it', async () => {
    expect(await service({ noAi: true }).made.wayIn('job-1')).toEqual({
      profileId: PLANNER.id,
      asked: false,
    });
  });

  it('gives the letter kept for it, with nothing to pay for', async () => {
    const { made } = service();
    const letter = await made.write('job-1', PLANNER.id, (await opened(made)).offer);
    expect(await made.wayIn('job-1')).toEqual({
      profileId: PLANNER.id,
      kept: letter,
      asked: false,
    });
  });

  it('offers their AI writing a letter kept with none of their words yet', async () => {
    const { made } = service();
    const { letter, offer } = await opened(made);
    await made.edit('job-1', PLANNER.id, { frame: letter.frame, words: ['Mine.'] });
    await made.edit('job-1', PLANNER.id, { frame: letter.frame, words: [' '] });
    const way = await made.wayIn('job-1');
    expect(way?.kept?.paragraphs.map(({ words }) => words)).toEqual([' ']);
    expect(way?.offer).toEqual(offer);
  });

  it('waits for words being kept, so the letter it gives is the one just typed', async () => {
    const { made } = service();
    const { letter } = await opened(made);
    const keeping = made.edit('job-1', PLANNER.id, { frame: letter.frame, words: ['Mine.'] });
    expect((await made.wayIn('job-1'))?.kept?.paragraphs.map(({ words }) => words)).toEqual([
      'Mine.',
    ]);
    expect(await keeping).toBe(true);
  });

  it('says where its posting asks for a cover letter', async () => {
    const asking: KeptPosting = {
      ...POSTING,
      parts: [...PARTS, { headings: ['How to apply'], lines: ['Send a CV and a cover letter.'] }],
    };
    expect((await service({ posting: asking }).made.wayIn('job-1'))?.asked).toBe(true);
  });

  it('is none where there’s nothing to write to', async () => {
    expect(await service({ posting: { ...POSTING, parts: [] } }).made.wayIn('job-1')).toBe(
      undefined,
    );
  });
});

describe('the jobs with a cover letter, as the Documents page lists them', () => {
  it('lists each job with a letter of theirs that’s still in the feed, as the feed names it', async () => {
    const { made, store } = service();
    const letter = await made.write('job-1', PLANNER.id, (await opened(made)).offer);
    // One for a job gone from the feed has no page to go to.
    await store.keep({ ...letter, jobId: 'job-9', at: letter.at + 1 });
    expect(await made.forJobs(PLANNER)).toEqual([
      { jobId: 'job-1', title: JOB.title, company: JOB.company, at: letter.at },
    ]);
  });

  it('leaves out a letter with none of their words yet', async () => {
    const { made } = service();
    const { letter } = await opened(made);
    await made.edit('job-1', PLANNER.id, { frame: letter.frame, words: ['Mine.'] });
    await made.edit('job-1', PLANNER.id, { frame: letter.frame, words: [' '] });
    expect(await made.forJobs(PLANNER)).toEqual([]);
  });

  it('waits for words being kept, so a letter just begun is there', async () => {
    const { made } = service();
    const { letter } = await opened(made);
    const keeping = made.edit('job-1', PLANNER.id, { frame: letter.frame, words: ['Mine.'] });
    expect((await made.forJobs(PLANNER)).map(({ jobId }) => jobId)).toEqual(['job-1']);
    expect(await keeping).toBe(true);
  });
});

/** Paragraph `at` of their AI's letter, as it's kept: `words` as written and as theirs. */
function paragraph(at: number, words = WRITTEN.paragraphs[at]?.words ?? '') {
  return { words, flags: [], written: words };
}
