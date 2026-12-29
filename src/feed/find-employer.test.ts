import { describe, expect, it } from 'vitest';
import { findEmployer } from './find-employer';

/** The boards, with an employer at each of these addresses, and so many jobs at each. */
function boards(lists: Record<string, number>) {
  const asked: string[] = [];
  const send: typeof fetch = (input) => {
    const { host, pathname } = new URL(input instanceof Request ? input.url : input.toString());
    const at = decodeURIComponent(host + pathname);
    asked.push(at);
    const count = lists[at];
    if (count === undefined) return Promise.resolve(new Response(null, { status: 404 }));
    const each = Array.from({ length: count }, (_, id) => ({
      ...{ id: String(id), title: 'Purser', text: 'Purser', location: 'Ystad, Sweden' },
      categories: { location: 'Ystad, Sweden' },
    }));
    const isLever = host.endsWith('lever.co');
    const jobs = host.startsWith('boards-api')
      ? each.map((job, id) => ({ ...job, id, location: { name: job.location } }))
      : each;
    return Promise.resolve(Response.json(isLever ? jobs : { jobs }));
  };
  return { send, asked };
}
/** What came of looking, with how many jobs the employer has in place of them. */
async function found(company: string, send: typeof fetch) {
  const looked = await findEmployer(company, send);
  return looked.is === 'found' ? { ...looked, jobs: looked.jobs.length } : looked;
}
const ASHBY = 'api.ashbyhq.com/posting-api/job-board';
const GREENHOUSE = 'boards-api.greenhouse.io/v1/boards';

describe('findEmployer', () => {
  it('asks every board the feed reads for the whole name, as each has names', async () => {
    const { send, asked } = boards({});
    expect(await findEmployer('Harbour & Söner Ltd', send)).toEqual({ is: 'not-found' });
    expect(asked.toSorted()).toEqual([
      `${ASHBY}/harbour and soner`,
      `${ASHBY}/harbour-and-soner`,
      `${ASHBY}/harbourandsoner`,
      'api.eu.lever.co/v0/postings/harbour-and-soner',
      'api.eu.lever.co/v0/postings/harbourandsoner',
      'api.lever.co/v0/postings/harbour-and-soner',
      'api.lever.co/v0/postings/harbourandsoner',
      'apply.workable.com/api/v1/widget/accounts/harbour-and-soner',
      'apply.workable.com/api/v1/widget/accounts/harbourandsoner',
      `${GREENHOUSE}/harbourandsoner/jobs`,
      `${GREENHOUSE}/harbourandsonerinc/jobs`,
      'harbour-and-soner.jobs.personio.de/xml',
      'harbourandsoner.jobs.personio.de/xml',
      'harbourandsoner.recruitee.com/api/offers/',
      'harbourandsoner.teamtailor.com/jobs.rss',
    ]);
  });

  it('asks once for a name of one word', async () => {
    const { send, asked } = boards({});
    await findEmployer('kelpline', send);
    expect(asked).toHaveLength(9);
    expect(new Set(asked).size).toBe(9);
  });

  it.each(['Kelpline’s Harbour', "kelpline's harbour"])(
    'asks for %s with its “s” joined on',
    async (name) => {
      const { send, asked } = boards({});
      await findEmployer(name, send);
      expect(asked).toContain('api.lever.co/v0/postings/kelplines-harbour');
      expect(asked).toContain(`${GREENHOUSE}/kelplinesharbour/jobs`);
      expect(asked).toHaveLength(15);
    },
  );

  it.each(['', ' ', '!', '’'])('asks nothing for “%s”, which names no company', async (name) => {
    const { send, asked } = boards({});
    expect(await findEmployer(name, send)).toEqual({ is: 'not-found' });
    expect(asked).toEqual([]);
  });

  it('gives the employer, called as it was asked for, with how many jobs it has', async () => {
    const { send, asked } = boards({ [`${ASHBY}/kelp-line`]: 2 });
    expect(await found('Kelp Line', send)).toEqual({
      is: 'found',
      employer: { board: 'ashby', name: 'kelp-line', company: 'Kelp Line' },
      jobs: 2,
    });
    // Its board isn't asked for another name once it has jobs under one.
    expect(asked).not.toContain(`${ASHBY}/kelp line`);
  });

  it('gives the one with the most jobs, where more than one board has it', async () => {
    const lists = {
      [`${GREENHOUSE}/kelpline/jobs`]: 0,
      [`${GREENHOUSE}/kelplineinc/jobs`]: 1,
      'api.eu.lever.co/v0/postings/kelpline': 3,
      [`${ASHBY}/kelpline`]: 2,
    };
    expect(await found('Kelpline', boards(lists).send)).toEqual({
      is: 'found',
      employer: { board: 'lever', name: 'kelpline', company: 'Kelpline', eu: true },
      jobs: 3,
    });
  });

  it('gives one on Greenhouse’s EU instance as there, where its jobs’ pages are', async () => {
    const foundAt = async (page: string) => {
      const jobs = [{ id: 7, title: 'Purser', absolute_url: page }];
      const send: typeof fetch = (input) =>
        Promise.resolve(
          (input instanceof Request ? input.url : input.toString()).includes('/kelpline/jobs')
            ? Response.json({ jobs })
            : new Response(null, { status: 404 }),
        );
      const looked = await findEmployer('Kelpline', send);
      return looked.is === 'found' ? looked.employer : undefined;
    };
    const kelpline = { board: 'greenhouse', name: 'kelpline', company: 'Kelpline' };
    const eu = 'https://job-boards.eu.greenhouse.io/kelpline/jobs/7';
    expect(await foundAt(eu)).toEqual({ ...kelpline, eu: true });
    expect(await foundAt(eu.replace('.eu', ''))).toEqual(kelpline);
    expect(await foundAt('https://kelpline.example/jobs?gh_jid=7')).toEqual(kelpline);
  });

  it('asks for none too long to be a board’s name', async () => {
    const { send, asked } = boards({});
    expect(await findEmployer('kelp'.repeat(26), send)).toEqual({ is: 'not-found' });
    expect(asked).toEqual([]);
  });

  it('goes on to a board’s other names past one with nothing on it', async () => {
    const lists = { [`${ASHBY}/kelpline`]: 0, [`${GREENHOUSE}/kelpline/jobs`]: 0 };
    const { send } = boards({ ...lists, [`${GREENHOUSE}/kelplineinc/jobs`]: 1 });
    expect(await found('Kelpline', send)).toMatchObject({
      employer: { board: 'greenhouse', name: 'kelplineinc', company: 'Kelpline' },
      jobs: 1,
    });
  });

  it('gives one whose board has nothing on it', async () => {
    const { send } = boards({ [`${GREENHOUSE}/kelpline/jobs`]: 0 });
    expect(await found('Kelpline', send)).toEqual({
      is: 'found',
      employer: { board: 'greenhouse', name: 'kelpline', company: 'Kelpline' },
      jobs: 0,
    });
  });

  it('tells no such employer from boards that can’t be asked', async () => {
    const offline = () => Promise.reject(new TypeError('Failed to fetch'));
    expect(await findEmployer('Kelpline', offline)).toEqual({ is: 'no-answer' });
    const one: typeof fetch = (input) =>
      new URL(input instanceof Request ? input.url : input.toString()).host.includes('ashby')
        ? Promise.resolve(new Response(null, { status: 404 }))
        : offline();
    expect(await findEmployer('Kelpline', one)).toEqual({ is: 'not-found' });
  });
});
