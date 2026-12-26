import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { TOLD_MOST } from './item';
import { QueueRepository } from './queue-repository';
import { NotQueueable } from './rules';

/* The agent's queue, over a database of its own and made-up applications. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

function queue() {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  let now = 1_000;
  return { queue: new QueueRepository(db, { now: () => (now += 1) }), db };
}

const application = (job: number) => ({
  jobId: `j${String(job)}`,
  address: `https://job-boards.greenhouse.io/northwind/jobs/${String(job)}`,
  title: `Fleet Planner ${String(job)}`,
});

describe('the agent’s queue', () => {
  it('keeps each application waiting, the first added first', async () => {
    const { queue: kept } = queue();
    await kept.add([application(1), application(2)]);
    await kept.add([application(3)]);

    const waiting = await kept.inState('waiting');

    expect(waiting.map(({ title }) => title)).toEqual([
      'Fleet Planner 1',
      'Fleet Planner 2',
      'Fleet Planner 3',
    ]);
    expect(await kept.inState('running')).toEqual([]);
  });

  it('keeps a batch in the order it was added, though it was all added in one moment', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    // Every row made in the same millisecond, with IDs that sort the other way round.
    let next = 10;
    const kept = new QueueRepository(db, { now: () => 1_000, newId: () => `q${String(next--)}` });
    await kept.add([application(1), application(2), application(3)]);
    await kept.add([application(4)]);

    const waiting = await kept.inState('waiting');

    expect(waiting.map(({ title }) => title)).toEqual([
      'Fleet Planner 1',
      'Fleet Planner 2',
      'Fleet Planner 3',
      'Fleet Planner 4',
    ]);
  });

  it('takes out one not started on, and puts it back where it was, once', async () => {
    const { queue: kept } = queue();
    const [, second] = await kept.add([application(1), application(2), application(3)]);
    if (second === undefined) throw new Error('Nothing was added.');
    const titles = async () => (await kept.all()).map(({ title }) => title);

    const taken = await kept.takeOut(second.id);

    expect(taken).toEqual(second);
    expect(await titles()).toEqual(['Fleet Planner 1', 'Fleet Planner 3']);
    expect(await kept.takeOut(second.id)).toBe('gone');

    await kept.putBack(second);
    await kept.putBack(second);

    expect(await titles()).toEqual(['Fleet Planner 1', 'Fleet Planner 2', 'Fleet Planner 3']);
    expect(await kept.get(second.id)).toEqual(second);
  });

  it('leaves in the queue one that has started, though it waits again now', async () => {
    const { queue: kept } = queue();
    const [first] = await kept.add([application(1)]);
    if (first === undefined) throw new Error('Nothing was added.');
    await kept.start(first.id, { tabId: 41, windowId: 7 }, 5_000);

    expect(await kept.takeOut(first.id)).toBe('started');
    await kept.requeue(first.id);
    expect(await kept.takeOut(first.id)).toBe('started');

    expect((await kept.all()).map(({ state }) => state)).toEqual(['waiting']);
  });

  it('puts none back whose job was queued again meanwhile, so it’s applied to once', async () => {
    const { queue: kept } = queue();
    const [first] = await kept.add([application(1)]);
    if (first === undefined) throw new Error('Nothing was added.');
    await kept.takeOut(first.id);
    const [again] = await kept.add([application(1)]);

    await kept.putBack(first);

    expect(await kept.all()).toEqual([again]);
  });

  it('runs one in its tab, pauses it there, and ends it with its tab closed, saying how', async () => {
    const { queue: kept } = queue();
    const [first, second] = await kept.add([application(1), application(2)]);
    if (first === undefined || second === undefined) throw new Error('Nothing was added.');

    await kept.start(first.id, { tabId: 41, windowId: 7 }, 5_000);
    await kept.start(second.id, { tabId: 42, windowId: 7 }, 5_001);
    await kept.pause(second.id, 'bot-check');
    await kept.end(first.id, 'sent');

    expect(await kept.inState('running')).toEqual([]);
    expect(await kept.inState('paused')).toEqual([
      expect.objectContaining({ id: second.id, tabId: 42, why: 'bot-check', startedAt: 5_001 }),
    ]);
    const [ended] = await kept.inState('ended');
    expect(ended).toMatchObject({ id: first.id, why: 'sent' });
    expect(ended).not.toHaveProperty('tabId');
    expect(ended).not.toHaveProperty('windowId');
  });

  it('ends one paused at a site, skipped where it wasn’t allowed, with that site kept and no other', async () => {
    const { queue: kept } = queue();
    const [first, second] = await kept.add([application(1), application(2)]);
    if (first === undefined || second === undefined) throw new Error('Nothing was added.');
    const site = 'https://apply.harbourworks.example/form';
    await kept.start(first.id, { tabId: 41, windowId: 7 }, 5_000);
    await kept.pause(first.id, 'site-access', { site });
    await kept.start(second.id, { tabId: 42, windowId: 7 }, 5_001);
    await kept.pause(second.id, 'site-access', { site });

    await kept.end(first.id, 'not-allowed', { site });
    await kept.end(second.id, 'skipped');

    const ended = await kept.inState('ended');
    expect(ended.find(({ id }) => id === first.id)).toMatchObject({ why: 'not-allowed', site });
    const skipped = ended.find(({ id }) => id === second.id);
    expect(skipped).toMatchObject({ why: 'skipped' });
    expect(skipped).not.toHaveProperty('site');
  });

  it('runs a paused one again with why it paused gone, and when it first started kept', async () => {
    const { queue: kept } = queue();
    const [only] = await kept.add([application(1)]);
    if (only === undefined) throw new Error('Nothing was added.');
    await kept.start(only.id, { tabId: 41, windowId: 7 }, 5_000);
    await kept.pause(only.id, 'bot-check');

    const again = await kept.start(only.id, { tabId: 41, windowId: 7 }, 9_000);

    expect(again).toMatchObject({ state: 'running', startedAt: 5_000 });
    expect(again).not.toHaveProperty('why');
  });

  it('sends one back to waiting, with no tab, where its tab is no longer its own', async () => {
    const { queue: kept } = queue();
    const [only] = await kept.add([application(1)]);
    if (only === undefined) throw new Error('Nothing was added.');
    await kept.start(only.id, { tabId: 41, windowId: 7 }, 5_000);

    const back = await kept.requeue(only.id);

    expect(back).toMatchObject({ state: 'waiting', startedAt: 5_000 });
    expect(back).not.toHaveProperty('tabId');
    expect(back).not.toHaveProperty('windowId');
    expect((await kept.inState('waiting')).map(({ id }) => id)).toEqual([only.id]);
  });

  it('carries a paused one on: waiting its turn again in its tab, with why it paused gone', async () => {
    const { queue: kept } = queue();
    const [paused, running] = await kept.add([application(1), application(2)]);
    if (paused === undefined || running === undefined) throw new Error('Nothing was added.');
    await kept.start(paused.id, { tabId: 41, windowId: 7 }, 5_000);
    await kept.pause(paused.id, 'bot-check');
    await kept.start(running.id, { tabId: 42, windowId: 7 }, 5_000);

    const on = await kept.carryOn(paused.id);
    // Moved on already, as another of the person's pages may have: left as it is.
    const left = await kept.carryOn(running.id);

    expect(on).toMatchObject({ state: 'waiting', tabId: 41, windowId: 7, startedAt: 5_000 });
    expect(on).not.toHaveProperty('why');
    expect(left).toMatchObject({ state: 'running', tabId: 42 });
  });

  it('keeps the question a paused one asked, or the site it was going to, only while it’s paused for it', async () => {
    const { queue: kept } = queue();
    const added = await kept.add([application(1), application(2), application(3), application(4)]);
    const ids = added.map(({ id }) => id);
    const asked = async (id: string) => {
      await kept.start(id, { tabId: 41, windowId: 7 }, 5_000);
      return kept.pause(id, 'asked', { question: 'Which office would you work from?' });
    };
    const [carried, again, skipped, back] = ids;
    if (
      carried === undefined ||
      again === undefined ||
      skipped === undefined ||
      back === undefined
    ) {
      throw new Error('Nothing was added.');
    }

    expect(await asked(carried)).toMatchObject({ question: 'Which office would you work from?' });
    const site = 'https://careers.northwind.example/apply/7';
    expect(await kept.pause(again, 'site-access', { site })).toMatchObject({ site });
    const noAi = {
      said: 'Please do not use AI tools to write your answers.',
      company: 'Northwind',
    };
    expect(await kept.pause(back, 'asks-no-ai', { noAi })).toMatchObject({ noAi });
    const moved = [
      await kept.carryOn(carried),
      await asked(again).then(() => kept.pause(again, 'bot-check')),
      await asked(skipped).then(() => kept.end(skipped, 'skipped')),
      await asked(back).then(() => kept.requeue(back)),
      await kept.start(carried, { tabId: 41, windowId: 7 }, 6_000),
    ];

    for (const each of moved) {
      expect(each).not.toHaveProperty('question');
      expect(each).not.toHaveProperty('site');
      expect(each).not.toHaveProperty('noAi');
    }
  });

  it('keeps the code a run stopped on only while it’s paused for it', async () => {
    const { queue: kept } = queue();
    const [added] = await kept.add([application(1)]);
    if (added === undefined) throw new Error('Nothing was added.');
    await kept.start(added.id, { tabId: 41, windowId: 7 }, 5_000);

    expect(await kept.pause(added.id, 'ai-unknown', { code: 'E308' })).toMatchObject({
      code: 'E308',
    });
    expect(await kept.carryOn(added.id)).not.toHaveProperty('code');
  });

  it('keeps the assessments a paused one found only while it’s paused, and what its runs stopped for after (DESIGN 6)', async () => {
    const { queue: kept } = queue();
    const [added] = await kept.add([application(1)]);
    if (added === undefined) throw new Error('Nothing was added.');
    const told = ['timed|Start the 30-minute test', 'recorded|Record your answer'];
    await kept.start(added.id, { tabId: 41, windowId: 7 }, 5_000);

    const paused = await kept.pause(added.id, 'assessment', {
      assessments: ['timed', 'recorded'],
      toldOf: told,
    });
    const carried = await kept.carryOn(added.id);

    expect(paused).toMatchObject({ assessments: ['timed', 'recorded'], toldOf: told });
    expect(carried).not.toHaveProperty('assessments');
    expect(carried).toMatchObject({ state: 'waiting', toldOf: told });
  });

  it('keeps what the person chose where an employer asks for no AI, on a row paused for it alone', async () => {
    const { queue: kept } = queue();
    const added = await kept.add([application(1), application(2), application(3)]);
    const [theirs, mine, other] = added.map(({ id }) => id);
    if (theirs === undefined || mine === undefined || other === undefined) {
      throw new Error('Nothing was added.');
    }
    const said = 'Please do not use AI tools to write your answers.';
    // Each at a company of its own, as a choice for one company moves its other rows too.
    const noAi = { said, company: 'Northwind' };
    const elsewhere = { said, company: 'Harbour Ferries' };
    for (const [id, asked] of [
      [theirs, noAi],
      [mine, elsewhere],
    ] as const) {
      await kept.start(id, { tabId: 41, windowId: 7 }, 5_000);
      await kept.pause(id, 'asks-no-ai', { noAi: asked });
    }
    await kept.start(other, { tabId: 42, windowId: 7 }, 5_000);
    await kept.pause(other, 'bot-check');

    // Their AI: on its turn again, with their AI allowed, through its next moves too.
    const on = await kept.chooseNoAi(theirs, 'their-ai');
    expect(on).toMatchObject({ state: 'waiting', tabId: 41, aiAllowed: true });
    expect(on).not.toHaveProperty('noAi');
    await kept.start(theirs, { tabId: 41, windowId: 7 }, 6_000);
    expect(await kept.pause(theirs, 'ready-to-submit')).toMatchObject({ aiAllowed: true });
    // Their own answers: theirs to finish, still saying who asked.
    expect(await kept.chooseNoAi(mine, 'myself')).toMatchObject({
      state: 'paused',
      why: 'own-answers',
      noAi: elsewhere,
    });
    expect(await kept.chooseNoAi(mine, 'their-ai')).toMatchObject({ why: 'own-answers' });
    // Paused for another reason: left as it is.
    const left = await kept.chooseNoAi(other, 'their-ai');
    expect(left).toMatchObject({ state: 'paused', why: 'bot-check' });
    expect(left).not.toHaveProperty('aiAllowed');
  });

  it('carries a choice for a company to its other applications paused for it, by the company’s key', async () => {
    const { queue: kept } = queue();
    const added = await kept.add([1, 2, 3, 4, 5, 6].map(application));
    const [first, same, spelled, other, unknown, unnamed] = added.map(({ id }) => id);
    if (!first || !same || !spelled || !other || !unknown || !unnamed) {
      throw new Error('Nothing was added.');
    }
    const said = 'Please do not use AI tools to write your answers.';
    const at = async (id: string, company?: string) => {
      await kept.start(id, { tabId: 41, windowId: 7 }, 5_000);
      await kept.pause(id, 'asks-no-ai', {
        noAi: company === undefined ? { said } : { said, company },
      });
    };
    await at(first, 'Northwind');
    await at(same, 'Northwind');
    await at(spelled, 'Northwind Ltd');
    await at(other, 'Harbour Ferries');
    await at(unknown);
    await at(unnamed);

    await kept.chooseNoAi(first, 'myself');

    const why = async (id: string) => (await kept.get(id))?.why;
    expect(await Promise.all([first, same, spelled, other, unknown, unnamed].map(why))).toEqual([
      'own-answers',
      'own-answers',
      'own-answers',
      'asks-no-ai',
      'asks-no-ai',
      'asks-no-ai',
    ]);
    // Their AI, chosen where the company isn't known, is that application's alone: not another's
    // whose company isn't known either.
    await kept.chooseNoAi(unknown, 'their-ai');
    expect(await Promise.all([other, unnamed].map(why))).toEqual(['asks-no-ai', 'asks-no-ai']);
  });

  it('keeps what its runs learned, sent back to waiting too', async () => {
    const { queue: kept } = queue();
    const [only] = await kept.add([application(1)]);
    if (only === undefined) throw new Error('Nothing was added.');
    await kept.start(only.id, { tabId: 41, windowId: 7 }, 5_000);

    await kept.learned(only.id, { newWords: true });
    await kept.learned(only.id, { pressedAt: 6_000 });
    await kept.learned(only.id, { captureAsked: true });
    const back = await kept.requeue(only.id);

    expect(back).toMatchObject({
      state: 'waiting',
      newWords: true,
      pressedAt: 6_000,
      captureAsked: true,
    });
  });

  it('keeps what’s still theirs through each wait, and a pause with nothing to say of it', async () => {
    const { queue: kept } = queue();
    const [only] = await kept.add([application(1)]);
    if (only === undefined) throw new Error('Nothing was added.');
    await kept.start(only.id, { tabId: 41, windowId: 7 }, 5_000);
    const theirs = {
      leftOf: ['Which days?'],
      unreadOf: ['Do you have a work permit?'],
      begunOf: ['First name'],
    };

    await kept.learned(only.id, theirs);

    expect(await kept.later(only.id, 9_000)).toMatchObject(theirs);
    expect(await kept.rest(only.id, 9_000)).toMatchObject(theirs);
    expect(await kept.pause(only.id, 'ai-network')).toMatchObject(theirs);
    expect(await kept.carryOn(only.id)).toMatchObject(theirs);
  });

  it('asks and tells of it all afresh where its form is opened anew, and not in the tab it was in', async () => {
    const { queue: kept } = queue();
    const [only] = await kept.add([application(1)]);
    if (only === undefined) throw new Error('Nothing was added.');
    const place = { tabId: 41, windowId: 7 };
    const most = Array.from({ length: TOLD_MOST - 1 }, (_, index) => `Question ${String(index)}`);
    const learned = {
      toldOf: ['timed|Start the 30-minute test'],
      askedOf: ['Do you have a work permit?', 'Which days?'],
    };
    const theirs = { leftOf: ['Which days?', 'City'], unreadOf: most, begunOf: ['First name'] };
    const first = await kept.start(only.id, place, 5_000, { opened: true });
    expect(first).not.toHaveProperty('unreadOf');
    await kept.learned(only.id, { ...theirs, newWords: true });
    await kept.pause(only.id, 'asked', learned);

    const there = await kept.start(only.id, place, 6_000);
    expect(there).toMatchObject({ ...learned, ...theirs });
    const elsewhere = await kept.start(only.id, { ...place, tabId: 42 }, 7_000, { opened: true });

    for (const gone of ['toldOf', 'askedOf', 'leftOf', 'begunOf']) {
      expect(elsewhere).not.toHaveProperty(gone);
    }
    // What isn't known answered stays theirs, the latest of it, till its page is read again.
    expect(elsewhere).toMatchObject({
      state: 'running',
      newWords: true,
      unreadOf: [...most.slice(1), 'Which days?', 'City'],
    });
  });

  it('keeps an answer for one application alone, one to a question, as it moves on', async () => {
    const { queue: kept } = queue();
    const [first, second] = await kept.add([application(1), application(2)]);
    if (first === undefined || second === undefined) throw new Error('Nothing was added.');
    const WHY = 'Why do you want to work at Northwind?';

    await kept.answer(first.id, { question: WHY, words: 'The night routes.' });
    await kept.answer(first.id, { question: 'Anything else?', words: 'No.' });
    // The same question, however it's cased and stopped: the later answer takes its place.
    await kept.answer(first.id, {
      question: 'why do you want to work at Northwind',
      words: 'The crews.',
    });
    await kept.start(first.id, { tabId: 41, windowId: 7 }, 5_000);

    expect((await kept.get(first.id))?.answers).toEqual([
      { question: 'Anything else?', words: 'No.' },
      { question: 'why do you want to work at Northwind', words: 'The crews.' },
    ]);
    expect((await kept.get(second.id))?.answers).toBeUndefined();
  });

  it('keeps the story each question was written from, one to a question, as it carries on', async () => {
    const { queue: kept } = queue();
    const [first, second] = await kept.add([application(1), application(2)]);
    if (first === undefined || second === undefined) throw new Error('Nothing was added.');
    const ADAPT = 'Tell us about a time you had to adapt quickly.';

    await kept.storyUsed(first.id, { question: ADAPT, entryId: 'story-rota' });
    await kept.storyUsed(first.id, { question: 'Anything else?', entryId: 'story-fog' });
    await kept.storyUsed(first.id, {
      question: 'tell us about a time you had to adapt quickly',
      entryId: 'story-drill',
    });
    await kept.start(first.id, { tabId: 41, windowId: 7 }, 5_000);
    await kept.pause(first.id, 'asked', { question: 'What’s your notice period?' });
    await kept.carryOn(first.id);

    expect((await kept.get(first.id))?.storiesUsed).toEqual([
      { question: 'Anything else?', entryId: 'story-fog' },
      { question: 'tell us about a time you had to adapt quickly', entryId: 'story-drill' },
    ]);
    expect((await kept.get(second.id))?.storiesUsed).toBeUndefined();
  });

  it('keeps the entry each draft put in was written from, one to a question, as it carries on and ends', async () => {
    const { queue: kept } = queue();
    const [first, second] = await kept.add([application(1), application(2)]);
    if (first === undefined || second === undefined) throw new Error('Nothing was added.');
    const ADAPT = 'Tell us about a time you had to adapt quickly.';

    await kept.entryUsed(first.id, { question: ADAPT, entryId: 'story-rota' });
    await kept.entryUsed(first.id, {
      question: 'What’s your working style?',
      entryId: 'note-plan',
    });
    await kept.entryUsed(first.id, {
      question: 'tell us about a time you had to adapt quickly',
      entryId: 'story-drill',
    });
    await kept.start(first.id, { tabId: 41, windowId: 7 }, 5_000);
    await kept.pause(first.id, 'ready-to-submit');
    await kept.carryOn(first.id);
    await kept.end(first.id, 'sent');

    // The latest for a question, whatever its shelf, kept till its record names them.
    expect((await kept.get(first.id))?.entriesUsed).toEqual([
      { question: 'What’s your working style?', entryId: 'note-plan' },
      { question: 'tell us about a time you had to adapt quickly', entryId: 'story-drill' },
    ]);
    expect((await kept.get(second.id))?.entriesUsed).toBeUndefined();
  });

  it('keeps a rate-limited one in its tab to run later, counting the times, and forgets it once over', async () => {
    const { queue: kept } = queue();
    const [only] = await kept.add([application(1)]);
    if (only === undefined) throw new Error('Nothing was added.');
    await kept.start(only.id, { tabId: 41, windowId: 7 }, 5_000);

    await kept.later(only.id, 65_000);
    const again = await kept.later(only.id, 185_000);

    expect(again).toMatchObject({ state: 'running', tabId: 41, notBefore: 185_000, limited: 2 });
    const paused = await kept.pause(only.id, 'ready-to-submit');
    expect(paused).not.toHaveProperty('notBefore');
    expect(paused).not.toHaveProperty('limited');
  });

  it('rests one in its tab till a used-up allowance is back, not counted as a rate limit', async () => {
    const { queue: kept } = queue();
    const [only] = await kept.add([application(1)]);
    if (only === undefined) throw new Error('Nothing was added.');
    await kept.start(only.id, { tabId: 41, windowId: 7 }, 5_000);

    // A rate limit met earlier in the run: its count goes, as a rest isn't one.
    await kept.later(only.id, 65_000);
    const resting = await kept.rest(only.id, 9_000_000);

    expect(resting).toMatchObject({ state: 'running', tabId: 41, notBefore: 9_000_000 });
    expect(resting).not.toHaveProperty('limited');
  });

  it('refuses a batch holding a LinkedIn job, keeping none of it, and says which and why', async () => {
    const { queue: kept } = queue();
    const linkedIn = 'https://www.linkedin.com/jobs/view/4417702';

    const adding = kept.add([application(1), { address: linkedIn, title: 'On LinkedIn' }]);

    await expect(adding).rejects.toThrow(NotQueueable);
    await expect(adding).rejects.toMatchObject({
      address: linkedIn,
      message:
        'LinkedIn jobs can’t be queued. They stay hands-on: open the job and fill it from the side panel.',
    });
    expect(await kept.inState('waiting')).toEqual([]);
  });

  it('refuses a batch holding an application whose page isn’t a web page, keeping none of it', async () => {
    const { queue: kept } = queue();

    // One that can't be kept, after one that can: neither is, so a retry queues none twice.
    await expect(
      kept.add([application(1), { ...application(2), address: 'javascript:alert(1)' }]),
    ).rejects.toThrow();
    expect(await kept.inState('waiting')).toEqual([]);
  });
});
