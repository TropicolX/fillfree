import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { MOST_MOVES, type RecordInput } from './record';
import { pageOf, RecordsRepository } from './records-repository';

/* The tracker's records of made-up applications, as the agent keeps them. */

const opened: AppDb[] = [];
function freshDb(): AppDb {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return db;
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const PAGE = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';

describe('the tracker’s records', () => {
  it('keeps one record an application’s page, with what the form held last', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 5 });

    await records.keep({
      address: PAGE,
      title: 'Fleet Planner at Northwind',
      by: 'agent',
      answers: [{ question: 'Why Northwind?', answer: 'The routes.' }],
    });
    await records.keep({
      address: PAGE,
      title: 'Fleet Planner at Northwind',
      by: 'agent',
      documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
      answers: [
        { question: 'Why Northwind?', answer: 'The routes, and the crew.' },
        { question: 'First name', answer: 'Alex' },
      ],
    });

    const all = await records.list();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      address: PAGE,
      stage: 'saved',
      documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
      answers: [
        { question: 'Why Northwind?', answer: 'The routes, and the crew.' },
        { question: 'First name', answer: 'Alex' },
      ],
    });
    expect(await records.at(PAGE)).toEqual(all[0]);
    expect(await records.at('https://jobs.lever.co/elsewhere/1/apply')).toBeUndefined();
  });

  it('keeps where each answer came from, and an answer with none as it is', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 5 });
    const answers = [
      { question: 'First name', answer: 'Alex', came: { from: 'profile' as const } },
      {
        question: 'Why Northwind?',
        answer: 'Northwind runs the routes I grew up on.',
        came: { from: 'kept' as const, company: 'Harbour Ferries' },
      },
      { question: 'Anything else?', answer: 'The tides.', came: { from: 'new' as const } },
      { question: 'Preferred name', answer: 'Alex' },
    ];

    await records.keep({ address: PAGE, title: 'Fleet Planner', by: 'agent', answers });

    expect((await records.at(PAGE))?.answers).toEqual(answers);
  });

  it('keeps the company it was for, and keeps it as a later read that knows none leaves it', async () => {
    const records = new RecordsRepository(freshDb());

    await records.keep({
      address: PAGE,
      title: 'Fleet Planner',
      by: 'agent',
      company: 'Northwind',
    });
    await records.keep({ address: PAGE, title: 'Fleet Planner', by: 'agent' });

    expect(await records.at(PAGE)).toMatchObject({ company: 'Northwind' });
  });

  it('keeps where it stands and when it went, unless they’re said', async () => {
    const records = new RecordsRepository(freshDb());
    await records.keep({ address: PAGE, title: 'Fleet Planner', by: 'agent' });
    const kept = await records.at(PAGE);
    await records.update(kept?.id ?? '', { stage: 'applied', sentAt: 9 });

    await records.keep({ address: PAGE, title: 'Fleet Planner', by: 'panel' });

    expect(await records.at(PAGE)).toMatchObject({ stage: 'applied', sentAt: 9, by: 'panel' });
  });

  it('keeps nothing for a page that isn’t a web page’s', async () => {
    const records = new RecordsRepository(freshDb());

    await expect(
      records.keep({ address: 'javascript:alert(1)', title: 'A trick', by: 'agent' }),
    ).rejects.toThrow();
    expect(await records.list()).toEqual([]);
  });

  it('keeps one record a page however it was reached, and keeps what a key passed as nothing doesn’t say', async () => {
    const records = new RecordsRepository(freshDb());
    await records.keep({ address: PAGE, title: 'Fleet Planner', by: 'agent' });
    const kept = await records.at(PAGE);
    await records.update(kept?.id ?? '', { stage: 'applied', sentAt: 9 });

    await records.keep({
      address:
        'https://JOB-BOARDS.greenhouse.io/northwind/jobs/4417702?gh_src=abc&utm_source=x#app',
      title: 'Fleet Planner',
      by: 'agent',
      stage: undefined,
      sentAt: undefined,
    });

    expect(await records.list()).toHaveLength(1);
    expect(await records.at(`${PAGE}#questions`)).toMatchObject({ stage: 'applied', sentAt: 9 });
  });

  it('keeps each answer filled with the panel in its page’s record, one a question', async () => {
    let clock = 0;
    const records = new RecordsRepository(freshDb(), { now: () => (clock += 1) });
    const at = { address: `${PAGE}?utm_source=feed`, title: 'Fleet Planner at Northwind' };

    await records.keepAnswered(at, { question: 'Why Northwind?', answer: 'The routes.' });
    expect(await records.at(PAGE)).toMatchObject({
      address: PAGE,
      title: 'Fleet Planner at Northwind',
      by: 'panel',
      stage: 'saved',
      answers: [{ question: 'Why Northwind?', answer: 'The routes.' }],
      updatedAt: 1,
    });

    await records.keepAnswered(at, { question: 'A time you led?', answer: 'The night crew.' });
    await records.keepAnswered(at, { question: 'Why Northwind?', answer: 'The crew.' });
    expect(await records.list()).toHaveLength(1);
    expect(await records.at(PAGE)).toMatchObject({
      answers: [
        { question: 'Why Northwind?', answer: 'The crew.' },
        { question: 'A time you led?', answer: 'The night crew.' },
      ],
      updatedAt: 3,
    });
  });

  it('leaves who filled a record and where it stands as they were, as the panel adds an answer', async () => {
    const records = new RecordsRepository(freshDb());
    await records.keep({
      address: PAGE,
      title: 'Fleet Planner',
      by: 'agent',
      documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
      answers: [{ question: 'First name', answer: 'Alex' }],
    });
    const kept = await records.at(PAGE);
    await records.update(kept?.id ?? '', { stage: 'applied', sentAt: 9 });

    await records.keepAnswered(
      { address: PAGE, title: 'Another title' },
      { question: 'Why Northwind?', answer: 'The routes.' },
    );

    expect(await records.at(PAGE)).toMatchObject({
      title: 'Fleet Planner',
      by: 'agent',
      stage: 'applied',
      sentAt: 9,
      documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
      answers: [
        { question: 'First name', answer: 'Alex' },
        { question: 'Why Northwind?', answer: 'The routes.' },
      ],
    });
    expect(await records.sentByAgentSince(0)).toBe(1);
  });

  it('marks one the person sent themselves as sent by them, from then, with what it held', async () => {
    let now = 5;
    const records = new RecordsRepository(freshDb(), { now: () => now });
    const answers = [{ question: 'Why Northwind?', answer: 'The routes.' }];
    await records.keep({ address: PAGE, title: 'Fleet Planner', by: 'agent', answers });
    now = 40;

    await records.sentByThem(`${PAGE}#questions`);

    expect(await records.at(PAGE)).toMatchObject({
      stage: 'applied',
      sentAt: 40,
      sentBy: 'person',
      by: 'agent',
      answers,
    });
    // Said again, it stays as it was; a page with no record keeps none.
    now = 90;
    await records.sentByThem(PAGE);
    expect(await records.at(PAGE)).toMatchObject({ sentAt: 40, sentBy: 'person' });
    expect(await records.sentByThem('https://jobs.lever.co/elsewhere/1/apply')).toBeUndefined();
    expect(await records.list()).toHaveLength(1);
  });

  it('counts only what the agent sent toward its daily cap, as records kept before said', async () => {
    const records = new RecordsRepository(freshDb());
    const sent = async (page: number, said: object) => {
      await records.keep({
        address: `https://jobs.lever.co/northwind/${String(page)}/apply`,
        title: 'Fleet Planner',
        by: 'agent',
        stage: 'applied',
        sentAt: 10 + page,
        ...said,
      });
    };
    await sent(1, { sentBy: 'agent' });
    await sent(2, {});
    await sent(3, { sentBy: 'person' });
    await sent(4, { by: 'panel', sentBy: 'agent' });
    await sent(5, { by: 'panel' });

    expect(await records.sentByAgentSince(0)).toBe(3);
    // The person's one is left out, and the agent's counts though the panel filled it last.
    expect(await records.sentByAgentSince(13)).toBe(1);
    expect(await records.sentByAgentSince(14)).toBe(1);
  });

  it('keeps a parameter that names the job, so two embedded jobs are two records', () => {
    expect(
      pageOf('https://boards.greenhouse.io/embed/job_app?token=2&for=northwind&utm_medium=a'),
    ).toBe('https://boards.greenhouse.io/embed/job_app?for=northwind&token=2');
    expect(pageOf('https://boards.greenhouse.io/embed/job_app?for=northwind&token=3')).not.toBe(
      pageOf('https://boards.greenhouse.io/embed/job_app?for=northwind&token=2'),
    );
  });
});

describe('an application moved on the board', () => {
  /** A record of a made-up application, kept at 5 on its clock, with what `said` says of it. */
  async function kept(said: Partial<RecordInput> = {}) {
    const clock = { now: 5 };
    const records = new RecordsRepository(freshDb(), { now: () => clock.now });
    const record = await records.keep({
      address: PAGE,
      title: 'Fleet Planner',
      by: 'panel',
      ...said,
    });
    return { records, record, clock };
  }

  it('goes to its stage with the move and its day, and gives what it was for Undo', async () => {
    const { records, record, clock } = await kept();
    clock.now = 10;
    const moved = await records.move(record.id, 'screening');

    expect(moved?.before).toEqual(record);
    expect(moved?.after).toMatchObject({
      stage: 'screening',
      moves: [{ to: 'screening', at: 10 }],
      // Moved past Saved, it was sent then, by them.
      sentAt: 10,
      sentBy: 'person',
    });
    expect(await records.get(record.id)).toEqual(moved?.after);
  });

  it('isn’t sent where it’s withdrawn, and is once it’s moved to a stage that says so', async () => {
    const { records, record, clock } = await kept();
    clock.now = 10;
    const withdrawn = await records.move(record.id, 'withdrawn');
    expect(withdrawn?.after).not.toHaveProperty('sentAt');
    expect(withdrawn?.after).not.toHaveProperty('sentBy');

    clock.now = 20;
    const applied = await records.move(record.id, 'applied');
    expect(applied?.after).toMatchObject({ sentAt: 20, sentBy: 'person' });
    expect(applied?.after.moves).toEqual([
      { to: 'withdrawn', at: 10 },
      { to: 'applied', at: 20 },
    ]);
  });

  it('forgets a day they gave as it goes back to Saved, never one fillfree saw', async () => {
    const theirs = await kept();
    await theirs.records.move(theirs.record.id, 'applied');
    const back = await theirs.records.move(theirs.record.id, 'saved');
    expect(back?.after).not.toHaveProperty('sentAt');
    expect(back?.after).not.toHaveProperty('sentBy');

    // The agent's, and one kept before that said nothing of who sent it, which was the agent's.
    for (const sentBy of ['agent', undefined] as const) {
      const agents = await kept({ stage: 'applied', sentAt: 3, ...(sentBy && { sentBy }) });
      const saved = await agents.records.move(agents.record.id, 'saved');
      expect(saved?.after).toMatchObject({ stage: 'saved', sentAt: 3 });
      expect(saved?.after.sentBy).toBe(sentBy);
      // Moved on again, the day fillfree saw stays.
      const on = await agents.records.move(agents.record.id, 'offer');
      expect(on?.after.sentAt).toBe(3);
    }
  });

  it('changes nothing where it’s at that stage already, and there’s nothing for no record', async () => {
    const { records, record, clock } = await kept();
    clock.now = 10;
    expect(await records.move(record.id, 'saved')).toEqual({ before: record, after: record });
    expect(await records.get(record.id)).toEqual(record);
    expect(await records.move('no-such-record', 'offer')).toBeUndefined();
  });

  it('goes back as it was with Undo, keeping what changed on it since', async () => {
    const { records, record, clock } = await kept();
    clock.now = 10;
    const moved = await records.move(record.id, 'interviewing');
    const answered = { question: 'Why Northwind?', answer: 'The routes.' };
    await records.keepAnswered({ address: PAGE, title: 'Fleet Planner' }, answered);

    expect(moved && (await records.putBack(moved))).toBe(true);
    const back = await records.get(record.id);
    expect(back).toMatchObject({ stage: 'saved', moves: [], answers: [answered] });
    expect(back).not.toHaveProperty('sentAt');
    expect(back).not.toHaveProperty('sentBy');
    const gone = { ...record, id: 'no-such-record' };
    expect(await records.putBack({ before: gone, after: gone })).toBe(false);
  });

  it('takes back nothing with Undo once fillfree sent it since, or it moved again', async () => {
    const { records, record, clock } = await kept();
    clock.now = 10;
    const withdrawn = await records.move(record.id, 'withdrawn');
    // fillfree's agent sends it before Undo is pressed.
    clock.now = 20;
    await records.keep({
      address: PAGE,
      title: 'Fleet Planner',
      by: 'agent',
      stage: 'applied',
      sentAt: 20,
      sentBy: 'agent',
    });
    expect(withdrawn && (await records.putBack(withdrawn))).toBe(false);
    expect(await records.get(record.id)).toMatchObject({ stage: 'applied', sentAt: 20 });
    expect(await records.sentByAgentSince(0)).toBe(1);

    // Moved again, in another tab, say: the first move's Undo takes back neither.
    clock.now = 30;
    const offer = await records.move(record.id, 'offer');
    clock.now = 40;
    await records.move(record.id, 'rejected');
    expect(offer && (await records.putBack(offer))).toBe(false);
    expect((await records.get(record.id))?.stage).toBe('rejected');
  });

  it('gets back the day they gave with Undo, once a move to Saved forgot it', async () => {
    const { records, record, clock } = await kept();
    clock.now = 10;
    await records.move(record.id, 'applied');
    clock.now = 20;
    const saved = await records.move(record.id, 'saved');
    expect(saved?.after).not.toHaveProperty('sentAt');

    expect(saved && (await records.putBack(saved))).toBe(true);
    expect(await records.get(record.id)).toMatchObject({
      stage: 'applied',
      sentAt: 10,
      sentBy: 'person',
      moves: [{ to: 'applied', at: 10 }],
    });
  });

  it('keeps the latest moves, as many as a record holds', async () => {
    const { records, record, clock } = await kept();
    for (let at = 1; at <= MOST_MOVES + 1; at += 1) {
      clock.now = at;
      await records.move(record.id, at % 2 === 0 ? 'applied' : 'screening');
    }
    const { moves } = (await records.get(record.id)) ?? { moves: [] };
    expect(moves).toHaveLength(MOST_MOVES);
    expect(moves.at(0)?.at).toBe(2);
    expect(moves.at(-1)).toEqual({ to: 'screening', at: MOST_MOVES + 1 });
  });
});
