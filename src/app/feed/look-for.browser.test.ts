import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JobsRepository } from '../../jobs/jobs-repository';
import { STARTER_EMPLOYERS } from '../../feed/starter';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { employerLookUp } from './look-for';

/* A company looked for by its name, over a made-up employer on made-up answers of the boards. */

let db: AppDb;
let settings: SettingsRepository;
beforeEach(async () => {
  db = new AppDb(crypto.randomUUID());
  settings = new SettingsRepository(db);
  await settings.set('feedEmployers', [PILOT]);
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

const PILOT = { board: 'lever' as const, name: 'pilot', company: 'Pilot & Söner' };
const KELPLINE = { board: 'ashby' as const, name: 'kelpline', company: 'Kelpline' };
const ASHBY = 'https://api.ashbyhq.com/posting-api/job-board/kelpline?includeCompensation=true';
const GREENHOUSE = 'https://boards-api.greenhouse.io/v1/boards/kelpline/jobs';

/** A job as Ashby lists it, with its posting. */
const onAshby = (id: string, title: string) => ({
  ...{ id, title, location: 'Ystad, Sweden', isListed: true },
  descriptionHtml: `<p>${title} on the night ferry.</p>`,
});

/** The boards, with these answers and no other: `held` is what an answer waits for. */
const boards =
  (answers: Record<string, unknown>, held?: (address: string) => Promise<unknown> | undefined) =>
  async (input: RequestInfo | URL) => {
    const address = input instanceof Request ? input.url : input.toString();
    await held?.(address);
    const [, answer] = Object.entries(answers).find(([at]) => address === at) ?? [];
    return answer === undefined ? new Response(null, { status: 404 }) : Response.json(answer);
  };
const lookFor = (send: typeof fetch, longest?: number) =>
  employerLookUp({ db, settings, send, ...(longest !== undefined && { longest }) })('Kelpline');

const titles = async () => (await db.jobs.toArray()).map(({ title }) => title).toSorted();
const TWO = { [ASHBY]: { jobs: [onAshby('1', 'Purser'), onAshby('2', 'Night Cook')] } };

describe('a company looked for by its name', () => {
  it('is kept as one the feed reads, with its jobs and their postings, until it’s undone', async () => {
    const found = await lookFor(boards(TWO));
    if (found.is !== 'added') throw new Error('It wasn’t found.');
    expect(found.open).toBe(2);
    expect(await settings.get('feedEmployers')).toEqual([PILOT, KELPLINE]);
    const jobs = await db.jobs.toArray();
    expect(jobs.map(({ company, listing }) => `${company} ${listing}`).toSorted()).toEqual([
      'Kelpline https://jobs.ashbyhq.com/kelpline/1',
      'Kelpline https://jobs.ashbyhq.com/kelpline/2',
    ]);
    const postings = await db.postings.toArray();
    expect(postings.map(({ jobId }) => jobId).toSorted()).toEqual(
      jobs.map(({ id }) => id).toSorted(),
    );
    expect(JSON.stringify(postings)).toContain('Purser on the night ferry.');

    await found.undo();
    expect(await settings.get('feedEmployers')).toEqual([PILOT]);
    expect(await db.jobs.count()).toBe(0);
    expect(await db.postings.count()).toBe(0);
  });

  it('keeps what was there before it when it’s undone: the employer, and a job kept already', async () => {
    await settings.set('feedEmployers', [KELPLINE, PILOT]);
    await new JobsRepository(db).keep({
      ...{ source: 'remote-ok', sourceId: '9', title: 'Purser', company: 'Kelpline' },
      ...{ place: 'Ystad, Sweden', listing: 'https://remoteok.com/remote-jobs/9' },
    });
    const found = await lookFor(boards(TWO));
    if (found.is !== 'added') throw new Error('It wasn’t found.');
    expect(await settings.get('feedEmployers')).toEqual([KELPLINE, PILOT]);
    expect(await titles()).toEqual(['Night Cook', 'Purser']);
    await found.undo();
    expect(await settings.get('feedEmployers')).toEqual([KELPLINE, PILOT]);
    expect(await titles()).toEqual(['Purser']);
  });

  it('is the feed’s first, or after those the feed starts with where the job board is off', async () => {
    for (const [places, before] of [
      [null, []],
      [[], STARTER_EMPLOYERS],
    ] as const) {
      await db.settings.clear();
      await settings.set('boardPlaces', places && [...places]);
      await lookFor(boards(TWO));
      expect(await settings.get('feedEmployers')).toEqual([...before, KELPLINE]);
    }
  });

  it('knows it in the feed where its name on the board has other capitals there', async () => {
    const typed = { ...KELPLINE, name: 'KelpLine' };
    await settings.set('feedEmployers', [typed]);
    await new JobsRepository(db).keep({
      ...{ source: 'ashby', sourceId: 'KelpLine/1', title: 'Purser', company: 'Kelpline' },
      ...{ place: 'Ystad, Sweden', listing: 'https://jobs.ashbyhq.com/KelpLine/1' },
    });
    await lookFor(boards(TWO));
    expect(await settings.get('feedEmployers')).toEqual([typed]);
    expect(await titles()).toEqual(['Night Cook', 'Purser']);
  });

  it('goes by the name the feed has for it, so its jobs stay as they’re kept', async () => {
    const named = { ...KELPLINE, company: 'Kelp Line' };
    await settings.set('feedEmployers', [named]);
    await new JobsRepository(db).keep({
      ...{ source: 'remote-ok', sourceId: '9', title: 'Purser', company: 'Kelp Line' },
      ...{ place: 'Ystad, Sweden', listing: 'https://remoteok.com/remote-jobs/9' },
    });
    expect(await lookFor(boards(TWO))).toMatchObject({ company: 'Kelp Line', open: 2 });
    expect(await settings.get('feedEmployers')).toEqual([named]);
    const kept = (await db.jobs.toArray()).map(({ title, company }) => `${title} at ${company}`);
    expect(kept.toSorted()).toEqual(['Night Cook at Kelp Line', 'Purser at Kelp Line']);
  });

  it('keeps a job they’ve made something of since', async () => {
    const MADE = {
      ...{ records: 'Purser', queue: 'Diver', letters: 'Boatman', tailorings: 'Pilot' },
      bank: 'Lamplighter',
    };
    const titlesOf = ['Night Cook', ...Object.values(MADE)];
    const jobs = titlesOf.map((title, at) => onAshby(String(at), title));
    const found = await lookFor(boards({ [ASHBY]: { jobs } }));
    if (found.is !== 'added') throw new Error('It wasn’t found.');
    const idOf = async (title: string) =>
      (await db.jobs.toArray()).find((job) => job.title === title)?.id ?? '';
    for (const [table, title] of Object.entries(MADE)) {
      await db.table(table).add({ id: table, key: table, jobId: await idOf(title) });
    }
    await found.undo();
    expect(await titles()).toEqual(['Boatman', 'Diver', 'Lamplighter', 'Pilot', 'Purser']);
    expect(await db.postings.count()).toBe(5);
  });

  it('is kept with none where its board is empty', async () => {
    const found = await lookFor(boards({ [ASHBY]: { jobs: [] } }));
    expect(found).toMatchObject({ is: 'added', open: 0 });
    expect(await settings.get('feedEmployers')).toEqual([PILOT, KELPLINE]);
    expect(await db.jobs.count()).toBe(0);
  });

  it('is looked for on its own site where they point to that, and kept as it’s called', async () => {
    const site = { is: 'site', address: 'https://klp.example/', domain: 'klp.example' } as const;
    const send = boards({
      'https://klp.example/': '<a href="https://jobs.ashbyhq.com/kelpline">Careers</a>',
      [ASHBY]: { jobs: [onAshby('1', 'Purser')] },
    });
    const look = employerLookUp({ db, settings, send });
    expect(await look('Kelp Line', site)).toMatchObject({ is: 'added', company: 'Kelp Line' });
    expect(await titles()).toEqual(['Purser']);
    const kept = [PILOT, { ...KELPLINE, company: 'Kelp Line' }];
    expect(await settings.get('feedEmployers')).toEqual(kept);
    const none = employerLookUp({ db, settings, send: boards({}) });
    expect(await none('Kelp Line', site)).toEqual({ is: 'unread' });
  });

  it('changes nothing where it isn’t found, or none of the boards can be asked', async () => {
    expect(await lookFor(boards({}))).toEqual({ is: 'not-found' });
    const offline = () => Promise.reject(new TypeError('Failed to fetch'));
    expect(await lookFor(offline)).toEqual({ is: 'no-answer' });
    expect(await settings.get('feedEmployers')).toEqual([PILOT]);
    expect(await db.jobs.count()).toBe(0);
  });

  it('waits for postings its board gives one at a time, but not for long', async () => {
    const jobs = [1, 2].map((id) => ({
      ...{ id, title: `Purser ${String(id)}`, updated_at: '2026-12-01T00:00:00Z' },
      ...{ absolute_url: `https://job-boards.greenhouse.io/kelpline/jobs/${String(id)}` },
      location: { name: 'Ystad, Sweden' },
    }));
    const one = (id: number) => ({ id, title: `Purser ${String(id)}`, content: '<p>At sea.</p>' });
    const answers = {
      [GREENHOUSE]: { jobs },
      [`${GREENHOUSE}/1`]: one(1),
      [`${GREENHOUSE}/2`]: one(2),
    };
    const late = Promise.withResolvers<undefined>();
    const send = boards(answers, (address) => (address.endsWith('/2') ? late.promise : undefined));
    const found = await lookFor(send, 300);
    expect(found).toMatchObject({ is: 'added', open: 2 });
    expect(await titles()).toEqual(['Purser 1', 'Purser 2']);
    expect(await db.postings.count()).toBe(1);
    // The rest are still kept as they come.
    late.resolve(undefined);
    await expect.poll(() => db.postings.count()).toBe(2);
  });

  it('asks for no more postings once it’s undone, and keeps none of those still coming', async () => {
    const jobs = Array.from({ length: 9 }, (_, id) => ({
      ...{ id: id + 1, title: `Purser ${String(id)}`, location: { name: 'Ystad, Sweden' } },
      absolute_url: `https://job-boards.greenhouse.io/kelpline/jobs/${String(id + 1)}`,
    }));
    const answers = Object.fromEntries(
      jobs.map((job) => [`${GREENHOUSE}/${String(job.id)}`, { ...job, content: '<p>At sea.</p>' }]),
    );
    const late = Promise.withResolvers<undefined>();
    let asked = 0;
    const send = boards({ ...answers, [GREENHOUSE]: { jobs } }, (address) => {
      if (!address.startsWith(`${GREENHOUSE}/`)) return undefined;
      asked += 1;
      return late.promise;
    });
    const found = await lookFor(send, 0);
    if (found.is !== 'added') throw new Error('It wasn’t found.');
    await expect.poll(() => asked).toBe(6);
    await found.undo();
    late.resolve(undefined);
    await new Promise((settle) => setTimeout(settle, 200));
    expect(asked).toBe(6);
    expect(await db.jobs.count()).toBe(0);
    expect(await db.postings.count()).toBe(0);
  });

  it('asks a board that gives its postings one at a time for all of them at once, past 20', async () => {
    const ids = Array.from({ length: 21 }, (_, at) => at + 1);
    const jobs = ids.map((id) => ({
      ...{ id, title: `Purser ${String(id)}`, location: { name: 'Ystad, Sweden' } },
      absolute_url: `https://job-boards.greenhouse.io/kelpline/jobs/${String(id)}`,
    }));
    const whole = { jobs: jobs.map((job) => ({ ...job, content: '<p>At sea.</p>' })) };
    const asked: string[] = [];
    const send = boards(
      { [GREENHOUSE]: { jobs }, [`${GREENHOUSE}?content=true`]: whole },
      (address) => {
        if (address.startsWith(GREENHOUSE)) asked.push(address);
        return undefined;
      },
    );
    expect(await lookFor(send)).toMatchObject({ is: 'added', open: 21 });
    expect(await db.postings.count()).toBe(21);
    expect(asked).toEqual([GREENHOUSE, `${GREENHOUSE}?content=true`]);
  });

  it('says so where there’s no room for it among the employers the feed reads', async () => {
    const full = Array.from({ length: 500 }, (_, at) => ({
      ...PILOT,
      name: `pilot-${String(at)}`,
    }));
    await settings.set('feedEmployers', full);
    await expect(lookFor(boards(TWO))).rejects.toThrow();
    expect(await db.jobs.count()).toBe(0);
  });
});
