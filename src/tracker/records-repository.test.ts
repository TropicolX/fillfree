import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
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
