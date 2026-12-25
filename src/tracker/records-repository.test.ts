import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { MOST_MOVES, MOST_NOTES, type RecordInput, type Stage } from './record';
import { keptIn, pageOf, RecordsRepository } from './records-repository';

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

  it('keeps the title and company a job was saved with, whatever its page’s are as the agent fills it', async () => {
    const records = new RecordsRepository(freshDb());
    const saved = { title: 'Fleet Planner, Coastal Routes', company: 'Northwind Freight' };
    const { id } = await records.keep({ address: PAGE, ...saved });

    const filled = { title: 'Fleet Planner', company: 'Northwind', by: 'agent' as const };
    await records.keep({ address: PAGE, ...filled });
    expect(await records.get(id)).toMatchObject({ ...saved, by: 'agent' });

    const other = `${PAGE}1`;
    await records.keep({ address: other, title: '' });
    await records.keep({ address: other, ...filled });
    expect(await records.at(other)).toMatchObject(filled);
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
    // Named by its job, not as its page's title is.
    expect(await records.at(PAGE)).toMatchObject({
      address: PAGE,
      title: 'Fleet Planner',
      company: 'Northwind',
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

  it('makes a record saved with nothing filled the panel’s, as the panel adds an answer', async () => {
    const records = new RecordsRepository(freshDb());
    await records.keep({ address: PAGE, title: 'Fleet Planner' });

    await records.keepAnswered(
      { address: PAGE, title: 'Fleet Planner' },
      { question: 'Why Northwind?', answer: 'The routes.' },
    );

    expect((await records.at(PAGE))?.by).toBe('panel');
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

  it('keeps one sent by hand at its page’s record, applied, by them, from then, once', async () => {
    let now = 5;
    const records = new RecordsRepository(freshDb(), { now: () => now });
    const answers = [{ question: 'Why Northwind?', answer: 'The routes.' }];
    await records.keep({ address: PAGE, title: 'Fleet Planner', by: 'panel', answers });
    now = 40;

    const sent = await records.sentByHand({ address: `${PAGE}#questions`, title: 'Thanks' });

    expect(sent.was).toBe('unsent');
    expect(sent.record).toMatchObject({
      title: 'Fleet Planner',
      stage: 'applied',
      sentAt: 40,
      sentBy: 'person',
      by: 'panel',
      answers,
    });
    // Seen again, it stays as it was.
    now = 90;
    const again = await records.sentByHand({ address: PAGE, title: 'Thanks' });
    expect(again.was).toBe('sent');
    expect(await records.at(PAGE)).toMatchObject({ sentAt: 40, sentBy: 'person' });
    expect(await records.list()).toHaveLength(1);
  });

  it('finds the job saved at its posting where its form has no record', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 40 });
    const posting = 'https://jobs.lever.co/northwind/5d2e8f40-aa13-4b6e-9c3f-0e7d1b2a4c58';
    const other = 'https://jobs.lever.co/northwind/71b0c9e2-3f45-4d8a-b6e1-2c9f8a0d7e13';
    const workday =
      'https://northwind.wd3.myworkdayjobs.com/en-US/careers/job/Bergen/Fleet-Planner_R-2207';
    await records.keep({ address: posting, title: 'Fleet Planner', jobId: 'job-1' });
    await records.keep({ address: other, title: 'Deck Officer' });
    // The same company and number on Lever's EU instance is another job.
    await records.keep({ address: posting.replace('jobs.', 'jobs.eu.'), title: 'Fleet Planner' });
    await records.keep({ address: workday, title: 'Fleet Planner' });

    const sent = await records.sentByHand({ address: `${posting}/apply`, title: 'Thanks' });
    const onWorkday = await records.sentByHand({
      address: `${workday}/apply/applyManually`,
      title: 'Thanks',
    });

    expect(sent.was).toBe('unsent');
    expect(sent.record).toMatchObject({ address: posting, jobId: 'job-1', stage: 'applied' });
    expect(onWorkday.record).toMatchObject({ address: workday, sentBy: 'person' });
    expect(await records.at(other)).toMatchObject({ stage: 'saved' });
    expect(await records.list()).toHaveLength(4);
  });

  it('takes the job’s record not yet sent over one sent from another of its pages', async () => {
    const db = freshDb();
    const records = new RecordsRepository(db, { now: () => 40 });
    const posting = 'https://jobs.ashbyhq.com/northwind/0c7e4a19-8b2d-4f6e-a1c3-9d5b7e2f4a60';
    const { id, ...unsent } = await records.keep({ address: posting, title: 'Fleet Planner' });
    // Two for one job, as were kept before a job's pages were matched, the sent one changed last.
    await db.records.put({
      ...unsent,
      id: `${id}-sent`,
      address: `${posting}?step=2`,
      stage: 'applied',
      sentAt: 50,
      sentBy: 'agent',
      updatedAt: 50,
    });

    const sent = await records.sentByHand({ address: `${posting}/application`, title: 'Thanks' });

    expect(sent.record).toMatchObject({ address: posting, sentAt: 40, sentBy: 'person' });
  });

  it('is one for a job saved at its posting, however it goes on at its other pages', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 40 });
    const posting = 'https://jobs.lever.co/northwind/5d2e8f40-aa13-4b6e-9c3f-0e7d1b2a4c58';
    const { id } = await records.keep({ address: posting, title: 'Fleet Planner', jobId: 'job-1' });

    // An answer from the panel, on its form.
    await records.keepAnswered(
      { address: `${posting}/apply`, title: 'Northwind - Fleet Planner' },
      { question: 'Why Northwind?', answer: 'The routes.' },
    );
    // What the agent's run held, on its form.
    await records.keep({
      address: `${posting}/apply`,
      title: 'Fleet Planner',
      by: 'agent',
      documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
    });
    // "I sent it", said of the page they were on.
    await records.sentByThem(`${posting}/apply`);

    expect(await records.list()).toEqual([
      expect.objectContaining({
        id,
        address: posting,
        jobId: 'job-1',
        title: 'Fleet Planner',
        answers: [{ question: 'Why Northwind?', answer: 'The routes.' }],
        documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
        stage: 'applied',
        sentBy: 'person',
      }),
    ]);
  });

  it('is found from any of its job’s pages, and never from another job’s', async () => {
    const records = new RecordsRepository(freshDb());
    const kept = await records.keep({ address: PAGE, title: 'Fleet Planner' });

    expect(await records.at(`${PAGE}/confirmation`)).toEqual(kept);
    expect(
      await records.at('https://boards.greenhouse.io/embed/job_app?for=northwind&token=4417702'),
    ).toEqual(kept);
    expect(await records.at(PAGE.replace('4417702', '4417703'))).toBeUndefined();
    expect(await records.at('https://job-boards.greenhouse.io/northwind')).toBeUndefined();
  });

  it('makes one at Applied, named by the job in the page’s title, where neither is kept', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 40 });

    const sent = await records.sentByHand({
      address: `${PAGE}?utm_source=board#top`,
      title: '  Job Application for Fleet Planner at Northwind  ',
    });

    expect(sent.was).toBe('none');
    expect(sent.record).toMatchObject({
      address: PAGE,
      title: 'Fleet Planner',
      company: 'Northwind',
      stage: 'applied',
      createdAt: 40,
      sentAt: 40,
      sentBy: 'person',
    });
    expect(sent.record.by).toBeUndefined();
    expect(await records.at(PAGE)).toEqual(sent.record);
  });

  it('keeps what the form held at the send over what was kept, where it came from where it’s the same', async () => {
    let now = 5;
    const records = new RecordsRepository(freshDb(), { now: () => now });
    const profile = { from: 'profile' as const };
    await records.keep({
      address: PAGE,
      title: 'Fleet Planner',
      by: 'panel',
      documents: [
        { kind: 'resume', name: 'alex-rivera.pdf' },
        { kind: 'cover-letter', name: 'northwind-letter.pdf' },
      ],
      answers: [
        { question: 'First Name', answer: 'Alex', came: profile },
        { question: 'Email', answer: 'alex@old.example', came: profile },
        { question: 'Why Northwind?', answer: 'The routes.' },
      ],
    });
    now = 40;

    const sent = await records.sentByHand({
      address: PAGE,
      title: 'Thanks',
      documents: [{ kind: 'resume', name: 'alex-rivera-2026.pdf' }],
      answers: [
        { question: 'First Name', answer: 'Alex' },
        { question: 'Email', answer: 'alex.rivera@example.com' },
        { question: 'Pronouns', answer: 'They/them' },
      ],
    });

    expect(sent.record.answers).toEqual([
      { question: 'First Name', answer: 'Alex', came: profile },
      { question: 'Email', answer: 'alex.rivera@example.com' },
      { question: 'Why Northwind?', answer: 'The routes.' },
      { question: 'Pronouns', answer: 'They/them' },
    ]);
    expect(sent.record.documents).toEqual([
      { kind: 'cover-letter', name: 'northwind-letter.pdf' },
      { kind: 'resume', name: 'alex-rivera-2026.pdf' },
    ]);
    // A new one is kept with what the form held; one already sent keeps what it had.
    const made = await records.sentByHand({
      address: 'https://jobs.lever.co/northwind/9/apply',
      title: 'Deck Officer',
      documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
      answers: [{ question: 'Email', answer: 'alex.rivera@example.com' }],
    });
    expect(made.record).toMatchObject({
      documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
      answers: [{ question: 'Email', answer: 'alex.rivera@example.com' }],
    });
    const again = await records.sentByHand({ address: PAGE, title: '', answers: [] });
    expect(again.record.answers).toHaveLength(4);
  });

  it('leaves a stage that says it was sent, and one sent already, as they were', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 40 });
    const page = (id: number) => `https://jobs.lever.co/northwind/${String(id)}/apply`;
    await records.keep({ address: page(1), title: 'A', stage: 'withdrawn' });
    await records.keep({ address: page(2), title: 'B', stage: 'screening' });
    await records.keep({ address: page(3), title: 'C', sentAt: 9, sentBy: 'agent' });

    for (const id of [1, 2, 3]) await records.sentByHand({ address: page(id), title: '' });

    expect(await records.at(page(1))).toMatchObject({ stage: 'applied', sentAt: 40 });
    expect(await records.at(page(2))).toMatchObject({ stage: 'screening', sentAt: 40 });
    expect(await records.at(page(3))).toMatchObject({ stage: 'saved', sentAt: 9, sentBy: 'agent' });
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

describe('an application added by hand', () => {
  it('is added at the stage given, sent by them when they said, with no page where given none', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 50 });

    const first = await records.addByHand({
      title: 'Deck Officer',
      company: 'Island Lines',
      stage: 'interviewing',
      sentAt: 20,
    });
    // One record a page: with no page, a second like it is a second application.
    await records.addByHand({ title: 'Deck Officer', stage: 'saved' });

    expect(first).toEqual({ added: expect.objectContaining({ createdAt: 50 }) as unknown });
    const all = await records.list();
    expect(all).toHaveLength(2);
    expect(all.find(({ stage }) => stage === 'interviewing')).toMatchObject({
      title: 'Deck Officer',
      company: 'Island Lines',
      byHand: { stage: 'interviewing' },
      sentAt: 20,
      sentBy: 'person',
      moves: [],
    });
    const saved = all.find(({ stage }) => stage === 'saved');
    expect(saved).toMatchObject({ byHand: { stage: 'saved' } });
    expect(saved).not.toHaveProperty('address');
    expect(saved).not.toHaveProperty('sentAt');
    expect(saved).not.toHaveProperty('company');
  });

  it('keeps its link as a page is kept, and adds nothing for a job already kept, at that page or another of its own', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 50 });
    const kept = await records.keep({ address: PAGE, title: 'Fleet Planner', stage: 'applied' });
    const posting = await records.keep({
      address: 'https://jobs.lever.co/harbourline/7c1d/',
      title: 'Pilot',
    });

    expect(
      await records.addByHand({
        title: 'Fleet Planner',
        address: `${PAGE}?utm_source=feed#top`,
        stage: 'saved',
      }),
    ).toEqual({ already: kept });
    // Lever's form is at another of the job's pages than its posting.
    expect(
      await records.addByHand({
        title: 'Pilot',
        address: 'https://jobs.lever.co/harbourline/7c1d/apply',
        stage: 'applied',
      }),
    ).toEqual({ already: posting });
    const added = await records.addByHand({
      title: 'Purser',
      address: 'https://careers.example.com/purser?utm_source=board',
      stage: 'saved',
    });

    expect(added).toMatchObject({ added: { address: 'https://careers.example.com/purser' } });
    expect(await records.count()).toBe(3);
  });

  it('is added however many are kept already: there’s no limit', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 50 });
    await records.importAll(
      Array.from({ length: 1000 }, (_, index) => ({
        title: `Deck Officer ${String(index)}`,
        stage: 'applied' as const,
      })),
    );

    for (const title of ['Purser', 'Steward', 'Pilot']) {
      expect(await records.addByHand({ title, stage: 'saved' })).toHaveProperty('added');
    }
    expect(await records.count()).toBe(1003);
  });
});

describe('applications imported from a CSV', () => {
  it('adds each at its stage, marked imported, as made at one moment, with what the file gave', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 90 });

    const added = await records.importAll([
      {
        title: 'Deck Officer',
        company: 'Island Lines',
        address: 'https://careers.example.com/deck?utm_source=sheet',
        stage: 'interviewing',
        sentAt: 40,
        notes: 'Met them at the fair.',
      },
      { title: 'Purser', stage: 'saved' },
    ]);

    expect(added).toHaveLength(2);
    const all = await records.list();
    expect(all.find(({ title }) => title === 'Deck Officer')).toMatchObject({
      company: 'Island Lines',
      address: 'https://careers.example.com/deck',
      stage: 'interviewing',
      imported: { stage: 'interviewing' },
      sentAt: 40,
      sentBy: 'person',
      notes: 'Met them at the fair.',
      createdAt: 90,
      moves: [],
    });
    const purser = all.find(({ title }) => title === 'Purser');
    expect(purser).toMatchObject({ imported: { stage: 'saved' }, notes: '', createdAt: 90 });
    expect(purser).not.toHaveProperty('address');
    expect(purser).not.toHaveProperty('sentAt');
  });

  it('leaves out a job already kept, at that page or another of its own, and one twice in the file', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 90 });
    await records.keep({ address: PAGE, title: 'Fleet Planner', stage: 'applied' });
    await records.keep({ address: 'https://jobs.lever.co/harbourline/7c1d/', title: 'Pilot' });
    const file = [
      { title: 'Fleet Planner', address: `${PAGE}?utm_source=sheet`, stage: 'applied' as const },
      // Lever's form is at another of the job's pages than its posting.
      {
        title: 'Pilot',
        address: 'https://jobs.lever.co/harbourline/7c1d/apply',
        stage: 'saved' as const,
      },
      { title: 'Purser', address: 'https://careers.example.com/purser', stage: 'saved' as const },
      {
        title: 'Purser',
        address: 'https://careers.example.com/purser#top',
        stage: 'saved' as const,
      },
      { title: 'Steward', stage: 'saved' as const },
    ];

    expect(keptIn(await records.keptAlready(), file)).toEqual([true, true, false, true, false]);
    const added = await records.importAll(file);

    expect(added.map(({ title }) => title)).toEqual(['Purser', 'Steward']);
    expect(await records.count()).toBe(4);
  });

  it('leaves out a job with no link whose title and company are one kept, or an earlier one’s', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 90 });
    await records.keep({
      address: PAGE,
      title: 'Fleet Planner',
      company: 'Northwind Freight Ltd',
      stage: 'applied',
    });
    await records.addByHand({ title: 'Deck Officer', company: 'Island Lines', stage: 'applied' });
    const file = [
      // As two listings of one job are matched: case, spacing and a legal form aside.
      { title: 'fleet  planner', company: 'Northwind Freight', stage: 'applied' as const },
      { title: 'Deck Officer', company: 'ISLAND LINES', stage: 'saved' as const },
      { title: 'Purser', company: 'Harbourline', stage: 'saved' as const },
      { title: 'Purser', company: 'Harbourline', stage: 'saved' as const },
      // With a link, the link says: another page is another job.
      {
        title: 'Deck Officer',
        company: 'Island Lines',
        address: 'https://careers.example.com/deck-2',
        stage: 'saved' as const,
      },
      // With no company, nothing says two are one job.
      { title: 'Steward', stage: 'saved' as const },
      { title: 'Steward', stage: 'saved' as const },
    ];

    expect(keptIn(await records.keptAlready(), file)).toEqual([
      true,
      true,
      false,
      true,
      false,
      false,
      false,
    ]);
    const added = await records.importAll(file);

    expect(added.map(({ title }) => title)).toEqual([
      'Purser',
      'Deck Officer',
      'Steward',
      'Steward',
    ]);
  });

  it('adds none of them where one can’t be kept, and takes them all off again', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 90 });
    await records.keep({ address: PAGE, title: 'Fleet Planner' });

    await expect(
      records.importAll([
        { title: 'Purser', stage: 'saved' },
        { title: 'Steward', stage: 'saved', notes: 'x'.repeat(MOST_NOTES + 1) },
      ]),
    ).rejects.toThrow();
    expect(await records.count()).toBe(1);

    const added = await records.importAll([
      { title: 'Purser', stage: 'saved' },
      { title: 'Steward', stage: 'saved' },
    ]);
    await records.deleteAll(added.map(({ id }) => id));
    expect((await records.list()).map(({ title }) => title)).toEqual(['Fleet Planner']);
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

describe('what the person keeps on an application’s page', () => {
  /** A record of a made-up application the agent filled, and a repository with ids in order. */
  async function kept() {
    let made = 0;
    const records = new RecordsRepository(freshDb(), {
      now: () => 5,
      newId: () => `id-${String((made += 1))}`,
    });
    const record = await records.keep({
      address: PAGE,
      title: 'Fleet Planner',
      by: 'agent',
      answers: [{ question: 'Why Northwind?', answer: 'The routes.' }],
    });
    return { records, record };
  }

  const step = (words: string, due?: string) => ({ words, at: 5, ...(due ? { due } : {}) });

  it('keeps a note, and nothing else on the record changes', async () => {
    const { records, record } = await kept();

    expect(
      await records.note(record.id, 'Call back on Tuesday.\nAsk about the night shifts.'),
    ).toBe(true);

    expect(await records.get(record.id)).toEqual({
      ...record,
      notes: 'Call back on Tuesday.\nAsk about the night shifts.',
    });
  });

  it('finds the record linked to a job, and none for a job with none', async () => {
    const records = new RecordsRepository(freshDb());
    await records.keep({ address: 'https://jobs.example/northwind/1', title: 'Deckhand' });
    const linked = await records.keep({
      address: 'https://jobs.example/northwind/2',
      title: 'Fleet Planner',
      jobId: 'job-2',
    });

    expect(await records.forJob('job-2')).toEqual(linked);
    expect(await records.forJob('job-3')).toBeUndefined();
  });

  it('keeps what drew them to the job, and nothing else on the record changes', async () => {
    const { records, record } = await kept();

    expect(
      await records.why(record.id, {
        drew: ['The mission', 'The pay'],
        line: '  I crossed on their night boat every summer.  ',
      }),
    ).toBe(true);

    expect(await records.get(record.id)).toEqual({
      ...record,
      why: {
        drew: ['The mission', 'The pay'],
        line: 'I crossed on their night boat every summer.',
      },
    });
  });

  it('takes what drew them off where they untapped it all, so the question asks it', async () => {
    const { records, record } = await kept();
    await records.why(record.id, { drew: ['Remote'], line: '' });

    expect(await records.why(record.id, undefined)).toBe(true);

    const after = await records.get(record.id);
    expect(after).toEqual(record);
    expect(after !== undefined && 'why' in after).toBe(false);
  });

  it('keeps steps in the order they’re added, each with its own id, and one changed in its place', async () => {
    const { records, record } = await kept();
    const first = await records.add(record.id, 'steps', step('Send the references', '2026-12-18'));
    await records.add(record.id, 'steps', step('Read up on the fleet'));
    if (first === undefined) throw new Error('No step was added.');

    expect(await records.replace(record.id, 'steps', { ...first, doneAt: 9 })).toBe(true);

    expect((await records.get(record.id))?.steps).toEqual([
      { id: first.id, words: 'Send the references', due: '2026-12-18', at: 5, doneAt: 9 },
      { id: 'id-3', words: 'Read up on the fleet', at: 5 },
    ]);
  });

  it('takes a step off and gives it back where it stood, once', async () => {
    const { records, record } = await kept();
    for (const words of ['Send the references', 'Read up on the fleet', 'Ask about the shifts']) {
      await records.add(record.id, 'steps', step(words));
    }

    const taken = await records.take(record.id, 'steps', 'id-3');
    expect(taken).toMatchObject({ index: 1, item: { words: 'Read up on the fleet' } });
    expect((await records.get(record.id))?.steps.map(({ words }) => words)).toEqual([
      'Send the references',
      'Ask about the shifts',
    ]);

    if (taken === undefined) throw new Error('No step was taken.');
    expect(await records.giveBack(taken)).toBe(true);
    expect(await records.giveBack(taken)).toBe(false);
    expect((await records.get(record.id))?.steps.map(({ words }) => words)).toEqual([
      'Send the references',
      'Read up on the fleet',
      'Ask about the shifts',
    ]);
  });

  it('gives a contact back last where the list is shorter now', async () => {
    const { records, record } = await kept();
    const ada = await records.add(record.id, 'contacts', { name: 'Ada Okafor', role: 'Recruiter' });
    const ben = await records.add(record.id, 'contacts', {
      name: 'Ben Iyer',
      email: 'ben@example.com',
      link: 'https://www.linkedin.com/in/ben-iyer',
    });
    if (ada === undefined || ben === undefined) throw new Error('No contact was added.');
    const tookBen = await records.take(record.id, 'contacts', ben.id);
    const tookAda = await records.take(record.id, 'contacts', ada.id);
    if (tookBen === undefined || tookAda === undefined) throw new Error('No contact was taken.');

    await records.giveBack(tookBen);
    await records.giveBack(tookAda);

    expect((await records.get(record.id))?.contacts).toEqual([ada, ben]);
  });

  it('gives back an item added as it was kept: trimmed, and with nothing it doesn’t keep', async () => {
    const { records, record } = await kept();

    const given = { name: '  Ada Okafor ', role: ' Recruiter', team: 'Fleet' };
    const added = await records.add(record.id, 'contacts', given);

    expect(added).toEqual({ id: added?.id, name: 'Ada Okafor', role: 'Recruiter' });
    expect((await records.get(record.id))?.contacts).toEqual([added]);
  });

  it('keeps no contact whose email or page isn’t one', async () => {
    const { records, record } = await kept();

    await expect(
      records.add(record.id, 'contacts', { name: 'Ada Okafor', email: 'ada at northwind' }),
    ).rejects.toThrow();
    await expect(
      records.add(record.id, 'contacts', { name: 'Ada Okafor', link: 'javascript:alert(1)' }),
    ).rejects.toThrow();
    expect((await records.get(record.id))?.contacts).toEqual([]);
  });

  it('keeps its note, steps, contacts and why as the agent keeps the record again', async () => {
    const { records, record } = await kept();
    await records.note(record.id, 'Call back on Tuesday.');
    await records.add(record.id, 'steps', step('Send the references'));
    await records.add(record.id, 'contacts', { name: 'Ada Okafor' });
    await records.why(record.id, { drew: ['The tools'], line: '' });

    await records.keep({
      address: PAGE,
      title: 'Fleet Planner',
      by: 'agent',
      answers: [{ question: 'Why Northwind?', answer: 'The routes and the crews.' }],
    });

    expect(await records.get(record.id)).toMatchObject({
      notes: 'Call back on Tuesday.',
      steps: [{ words: 'Send the references' }],
      contacts: [{ name: 'Ada Okafor' }],
      why: { drew: ['The tools'], line: '' },
      answers: [{ question: 'Why Northwind?', answer: 'The routes and the crews.' }],
    });
  });

  it('changes nothing where the record or the item is gone', async () => {
    const { records, record } = await kept();

    expect(await records.note('gone', 'Call back on Tuesday.')).toBe(false);
    expect(await records.why('gone', { drew: ['Remote'], line: '' })).toBe(false);
    expect(await records.add('gone', 'steps', step('Send the references'))).toBeUndefined();
    expect(await records.take(record.id, 'steps', 'gone')).toBeUndefined();
    expect(await records.replace(record.id, 'contacts', { id: 'gone', name: 'Ada Okafor' })).toBe(
      false,
    );
    expect(await records.get(record.id)).toEqual(record);
  });
});

describe('the day’s totals', () => {
  const LATER = 'https://jobs.lever.co/harbourline/7/apply';
  const AFTER = 'https://jobs.ashbyhq.com/brightwater/9/application';

  /** What's counted today, with one clock for every change. */
  const today = async (db: AppDb) => (await db.totals.toArray())[0]?.counts ?? {};

  /** The id of an application added by hand. */
  const addedBy = async (records: RecordsRepository, title: string, stage: Stage) => {
    const added = await records.addByHand({ title, stage });
    if (!('added' in added)) throw new Error(`${title} was kept already`);
    return added.added.id;
  };

  it('count an application once as it’s sent, however it goes, but one imported', async () => {
    const db = freshDb();
    const records = new RecordsRepository(db, { now: () => 5 });

    await records.keep({ address: PAGE, title: 'Fleet Planner', by: 'agent' });
    expect(await today(db)).toEqual({});
    await records.keep({ address: PAGE, title: 'Fleet Planner', stage: 'applied', sentAt: 5 });
    await records.keep({ address: PAGE, title: 'Fleet Planner', stage: 'applied', sentAt: 5 });
    expect(await today(db)).toEqual({ 'applications sent': 1 });

    await records.sentByHand({ address: LATER, title: 'Thanks' });
    await records.sentByHand({ address: LATER, title: 'Thanks' });
    expect(await today(db)).toEqual({ 'applications sent': 2 });

    await records.keep({ address: AFTER, title: 'Purser', by: 'panel' });
    await records.sentByThem(AFTER);
    await records.sentByThem(AFTER);
    expect(await today(db)).toEqual({ 'applications sent': 3 });

    const steward = await addedBy(records, 'Steward', 'saved');
    await records.move(steward, 'applied');
    await records.move(steward, 'screening');
    await addedBy(records, 'Pilot', 'applied');
    expect(await today(db)).toEqual({ 'applications sent': 5 });

    const [imported] = await records.importAll([
      { title: 'Deck Officer', stage: 'applied', sentAt: 1 },
    ]);
    if (imported === undefined) throw new Error('Nothing was imported');
    await records.move(imported.id, 'screening');
    expect(await today(db)).toEqual({ 'applications sent': 5 });
  });

  it('count it once through a move back and on, or an Undo and the move again', async () => {
    const db = freshDb();
    const records = new RecordsRepository(db, { now: () => 5 });

    const steward = await addedBy(records, 'Steward', 'saved');
    await records.move(steward, 'applied');
    await records.move(steward, 'saved');
    await records.move(steward, 'applied');
    const pilot = await addedBy(records, 'Pilot', 'interviewing');
    const moved = await records.move(pilot, 'offer');
    if (moved === undefined) throw new Error('Nothing was moved');
    expect(await records.putBack(moved)).toBe(true);
    await records.move(pilot, 'offer');
    expect(await today(db)).toEqual({ 'applications sent': 2, offers: 1 });

    // An offer still counts once when its move there has gone from the moves kept.
    for (let move = 0; move < MOST_MOVES; move += 1) {
      await records.move(pilot, move % 2 === 0 ? 'interviewing' : 'screening');
    }
    await records.move(pilot, 'offer');
    expect(await today(db)).toEqual({ 'applications sent': 2, offers: 1 });
  });

  it('count an offer the first time an application is at Offer, and not again', async () => {
    const db = freshDb();
    const records = new RecordsRepository(db, { now: () => 5 });

    const steward = await addedBy(records, 'Steward', 'interviewing');
    await records.move(steward, 'offer');
    await records.move(steward, 'interviewing');
    await records.move(steward, 'offer');
    expect(await today(db)).toMatchObject({ offers: 1 });

    const pilot = await addedBy(records, 'Pilot', 'offer');
    await records.move(pilot, 'interviewing');
    await records.move(pilot, 'offer');
    const [imported] = await records.importAll([{ title: 'Deck Officer', stage: 'offer' }]);
    if (imported === undefined) throw new Error('Nothing was imported');
    await records.move(imported.id, 'interviewing');
    await records.move(imported.id, 'offer');
    expect(await today(db)).toMatchObject({ offers: 2 });
  });
});

describe('applications gone out', () => {
  it('counts those the totals count sent: added as sent and moved on from Saved, not an import or one still saved', async () => {
    const records = new RecordsRepository(freshDb(), { now: () => 50 });
    await records.addByHand({ title: 'Purser', stage: 'applied', sentAt: 40 });
    const saved = await records.addByHand({ title: 'Steward', stage: 'saved' });
    await records.addByHand({ title: 'Pilot', stage: 'saved' });
    await records.importAll([{ title: 'Deck Officer', stage: 'interviewing', sentAt: 30 }]);
    expect(await records.sentCount()).toBe(1);

    if (!('added' in saved)) throw new Error('Steward wasn’t added');
    await records.move(saved.added.id, 'screening');
    expect(await records.sentCount()).toBe(2);
    // Moved back to Saved, it stays counted, as the totals counted it once.
    await records.move(saved.added.id, 'saved');
    expect(await records.sentCount()).toBe(2);
  });
});
