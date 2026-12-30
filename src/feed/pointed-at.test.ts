import { describe, expect, it } from 'vitest';
import { employerPointedAt, pointedAt } from './pointed-at';

const SITE = 'https://www.kelpline.example';

describe('what a typed address points to', () => {
  it.each([
    ['https://jobs.ashbyhq.com/kelpline/0a1b', { board: 'ashby', company: 'kelpline' }],
    ['jobs.eu.lever.co/kelpline', { board: 'lever', company: 'kelpline', eu: true }],
    [' http://kelpline.recruitee.com ', { board: 'recruitee', company: 'kelpline' }],
    // One fillfree doesn’t ask itself, that names the employer all the same.
    ['kelpline.workable.com', { board: 'workable', company: 'kelpline' }],
    // The full stop of a sentence.
    ['https://jobs.lever.co./kelpline', { board: 'lever', company: 'kelpline' }],
  ])('reads %s as its page on a board', (typed, on) => {
    expect(pointedAt(typed)).toStrictEqual({ is: 'board', on });
  });

  it.each([
    ['kelpline.example', 'https://kelpline.example/', 'kelpline.example'],
    ['http://www.kelpline.example/jobs?a=1', `${SITE}/jobs?a=1`, 'kelpline.example'],
    ['careers.kelpline.co.uk', 'https://careers.kelpline.co.uk/', 'kelpline.co.uk'],
    ['https://kelpline.example.', 'https://kelpline.example/', 'kelpline.example'],
    // On a system fillfree only reads a job's posting on.
    ['kelpline.bamboohr.com', 'https://kelpline.bamboohr.com/', 'bamboohr.com'],
  ])('reads %s as a site of its own', (typed, address, domain) => {
    expect(pointedAt(typed)).toStrictEqual({ is: 'site', address, domain });
  });

  it.each([
    '',
    'kelpline',
    'Kelpline Ports',
    'purser at kelpline.example',
    'jobs@kelpline.example',
    'mailto:jobs@kelpline.example',
    'https://192.168.0.1/jobs',
    // Boards’ addresses that name no employer, or one whose jobs fillfree doesn’t list.
    'https://apply.workable.com/j/0A1B2C',
    'https://jobs.lever.co',
    'https://kelpline.wd3.myworkdayjobs.com/en-US/careers',
    // Every company has a page there.
    'https://www.linkedin.com/company/kelpline',
    'https://de.linkedin.com/company/kelpline',
    'https://github.com/kelpline',
    'https://wellfound.com/company/kelpline',
    'https://www.glassdoor.co.uk/Overview/Working-at-Kelpline-EI_IE4711.htm',
  ])('reads nothing in “%s”', (typed) => {
    expect(pointedAt(typed)).toBeUndefined();
  });
});

/** A page, or where one leads. */
type Page = string | { to: string; page?: string };

/** The company's site, and how many jobs there are at each of the boards' addresses. */
function web(pages: Record<string, Page>, lists: Record<string, number> = {}) {
  const asked: { at: string; init: RequestInit | undefined }[] = [];
  const send: typeof fetch = (input, init) => {
    const { origin, host, pathname } = new URL(
      input instanceof Request ? input.url : input.toString(),
    );
    asked.push({ at: host + pathname, init });
    const count = lists[host + pathname];
    if (count !== undefined) {
      const jobs = Array.from({ length: count }, (_, id) => ({
        ...{ id: String(id), title: 'Purser', text: 'Purser', location: 'Ystad, Sweden' },
        categories: { location: 'Ystad, Sweden' },
      }));
      return Promise.resolve(Response.json(host.endsWith('lever.co') ? jobs : { jobs }));
    }
    const page = pages[origin === SITE ? pathname : origin + pathname];
    if (page === undefined) return Promise.resolve(new Response(null, { status: 404 }));
    const { to, page: markup = '' } = typeof page === 'string' ? { to: '', page } : page;
    const answer = new Response(markup);
    if (to !== '') Object.defineProperty(answer, 'url', { value: to });
    return Promise.resolve(answer);
  };
  return { send, asked: () => asked.map(({ at }) => at), sent: () => asked };
}

const link = (to: string, said = 'Careers') => `<a href="${to}">${said}</a>`;
const ASHBY = 'api.ashbyhq.com/posting-api/job-board';
const LEVER = 'api.lever.co/v0/postings';
const HOME = { is: 'site', address: `${SITE}/`, domain: 'kelpline.example' } as const;

/** What came of looking, with how many jobs the employer has in place of them. */
async function found(send: typeof fetch, pointed: Parameters<typeof employerPointedAt>[1] = HOME) {
  const looked = await employerPointedAt('Kelpline', pointed, send);
  return looked.is === 'found' ? [looked.employer, looked.jobs.length] : looked.is;
}

describe('an employer by where someone points', () => {
  it('asks the board they gave its page on, called as they call it', async () => {
    const { send, asked } = web({}, { 'api.eu.lever.co/v0/postings/klp': 2 });
    const on = { board: 'lever', company: 'klp', eu: true } as const;
    const klp = { board: 'lever', name: 'klp', company: 'Kelpline', eu: true };
    expect(await found(send, { is: 'board', on })).toEqual([klp, 2]);
    expect(asked()).toEqual(['api.eu.lever.co/v0/postings/klp']);
  });

  const KELPLINE = { board: 'ashby', name: 'kelpline', company: 'Kelpline' };
  const LISTED = { [`${ASHBY}/kelpline`]: 3 };

  it('finds the board on the page they gave, read with no cookies', async () => {
    const { send, asked, sent } = web({ '/': link('https://jobs.ashbyhq.com/kelpline') }, LISTED);
    expect(await found(send)).toEqual([KELPLINE, 3]);
    expect(asked()).toEqual(['www.kelpline.example/', `${ASHBY}/kelpline`]);
    expect(sent()[0]?.init).toMatchObject({ credentials: 'omit' });
  });

  it('reads the front page beside the one they gave', async () => {
    const { send, asked } = web({ '/': link('https://jobs.ashbyhq.com/kelpline') }, LISTED);
    expect(await found(send, { ...HOME, address: `${SITE}/people` })).toEqual([KELPLINE, 3]);
    expect(asked().slice(0, 2)).toEqual(['www.kelpline.example/people', 'www.kelpline.example/']);
  });

  it('follows its site’s links to its jobs, two deep and no further', async () => {
    const deep = (pages: Record<string, Page>) => web({ '/': link('/careers'), ...pages }, LISTED);
    const board = link('https://jobs.ashbyhq.com/kelpline');
    const two = deep({ '/careers': link('http://www.kelpline.example/jobs'), '/jobs': board });
    expect(await found(two.send)).toEqual([KELPLINE, 3]);
    const three = deep({
      ...{ '/careers': link('/jobs'), '/jobs': link('/jobs/all'), '/jobs/all': board },
    });
    expect(await found(three.send)).toBe('not-found');
    const read = ['/', '/careers', '/jobs'].map((path) => `www.kelpline.example${path}`);
    expect(three.asked()).toEqual(read);
  });

  it('tries the usual addresses where its front page links to no jobs', async () => {
    const { send, asked } = web({ '/': 'Hello', '/jobs': '//jobs.ashbyhq.com/kelpline' }, LISTED);
    expect(await found(send)).toEqual([KELPLINE, 3]);
    expect(asked().slice(0, 3)).toEqual(
      ['/', '/careers', '/jobs'].map((path) => `www.kelpline.example${path}`),
    );
    const linked = web({ '/': link('/people'), '/people': 'Hello' });
    expect(await found(linked.send)).toBe('not-found');
    expect(linked.asked()).toHaveLength(2);
  });

  it('reads each page once, and four of them at once at most', async () => {
    const more = ['a', 'b', 'c'].map((name) => link(`/careers/${name}`)).join('');
    const others = ['d', 'e'].map((name) => link(`/careers/${name}`)).join('');
    const pages = {
      '/': more,
      '/people': `${others}${link('/')}`,
      '/careers/a': `${link('/careers/b')}${link('/people')}`,
    };
    const { send, asked } = web(pages);
    await found(send, { ...HOME, address: `${SITE}/people` });
    expect(asked()).toHaveLength(6);
    expect(new Set(asked()).size).toBe(6);
  });

  it('knows a page that leads straight to its board', async () => {
    const to = 'https://jobs.ashbyhq.com/kelpline';
    // What’s in the board’s own page is the board’s.
    const page = link('https://jobs.ashbyhq.com/_next/app');
    const { send } = web({ '/': link('/careers'), '/careers': { to, page } }, LISTED);
    expect(await found(send)).toEqual([KELPLINE, 3]);
  });

  it('reads nothing on another site a page leads to', async () => {
    const page = link('https://jobs.ashbyhq.com/tidewater');
    const { send } = web({ '/': { to: 'https://tidewater.example/', page } });
    expect(await found(send)).toBe('unread');
  });

  it.each(['kelpline-ports', 'kelp'])(
    'takes %s, called as the company is, before one named more often',
    async (name) => {
      const more = link('https://jobs.lever.co/tidewater').repeat(3);
      const lists = { [`${LEVER}/tidewater`]: 5, [`${ASHBY}/${name}`]: 1 };
      const { send } = web({ '/': `${more}${link(`https://jobs.ashbyhq.com/${name}`)}` }, lists);
      expect(await found(send)).toEqual([{ ...KELPLINE, name }, 1]);
    },
  );

  /** A site with a page for every company, whose own jobs are at Tidewater’s board. */
  const manyOn = (at: string, page: string) => ({
    'https://harbours.example/': `${link('/careers')}${link('https://jobs.lever.co/tidewater')}`,
    'https://harbours.example/careers': link('https://jobs.lever.co/tidewater'),
    [`https://${at}`]: page,
  });
  const onMany = (company: string, at: string, page: string) => {
    const { send, asked } = web(manyOn(at, page), { [`${LEVER}/tidewater`]: 5, ...LISTED });
    const site = { is: 'site', address: `https://${at}`, domain: 'harbours.example' } as const;
    return { looked: employerPointedAt(company, site, send), asked };
  };

  it.each([
    ['Kelpline', 'harbours.example/company/kelpline'],
    ['Kelpline Ports', 'harbours.example/company/kelpline'],
    ['Kelpline', 'harbours.example/K%C3%A9lpline'],
    ['Kelpline', 'harbours.example/company/4711'],
    ['Kelp & Line', 'harbours.example/company/kelp-line'],
    ['Kelpline', 'kelpline.harbours.example/'],
    ['Kp', 'harbours.example/kp'],
    ['Kelpline', 'harbours.example/jobs?company=kelpline'],
    ['Kelpline', 'harbours.example/#/company/kelpline'],
    // “Harbours” has it in the middle, which says nothing.
    ['Rbo', 'harbours.example/company/rbo'],
    ['Tid', 'harbours.example/company/tid'],
  ])('takes nobody else’s jobs for %s’s from %s, on a site of many', async (company, at) => {
    const { looked, asked } = onMany(company, at, link('https://harbours.example/careers'));
    expect(await looked).toEqual({ is: 'not-found' });
    // The others’ boards aren’t asked at all.
    expect(asked()).not.toContain(`${LEVER}/tidewater`);
  });

  it.each([
    ['Kelpline', 'kelpline'],
    ['Kelpline Ports', 'kelpline-ports'],
    ['Kelp & Line', 'kelpline'],
    ['Kelp & Line', 'kelpandline'],
    ['Klp', 'klp'],
    ['Klp', 'klp-hq'],
    ['Klp Labs', 'klp'],
  ])('finds %s as “%s” on its page there, past the site’s own jobs', async (company, name) => {
    const at = 'harbours.example/company/4711';
    const pages = {
      ...manyOn(at, link('/company/4711/jobs')),
      'https://harbours.example/company/4711/jobs': link(`https://jobs.ashbyhq.com/${name}`),
    };
    const { send } = web(pages, { [`${LEVER}/tidewater`]: 5, [`${ASHBY}/${name}`]: 1 });
    const site = { is: 'site', address: `https://${at}`, domain: 'harbours.example' } as const;
    const looked = await employerPointedAt(company, site, send);
    expect(looked).toMatchObject({ is: 'found', employer: { board: 'ashby', name, company } });
  });

  it.each([
    ['the domain, with the company’s name in it', `${SITE}/ports/list`, 'kelpline.example'],
    ['its front page', 'https://klp.example/', 'klp.example'],
    ['its page of jobs', 'https://www.klp.example/en/careers.html', 'klp.example'],
    ['its host for them', 'https://careers.klp.example/open-positions', 'klp.example'],
    ['its page of jobs in French', 'https://klp.example/fr/carri%C3%A8res', 'klp.example'],
    ['one they were sent to', 'https://klp.example/jobs?utm_source=tide#open', 'klp.example'],
  ])('takes one called otherwise by %s', async (_, address, domain) => {
    const page = link('https://jobs.lever.co/tidewater');
    const [at = ''] = address.split(/[?#]/u);
    const pages = address.startsWith(SITE) ? { '/ports/list': page } : { [at]: page };
    const { send } = web(pages, { [`${LEVER}/tidewater`]: 5 });
    const theirs = { ...KELPLINE, board: 'lever', name: 'tidewater' };
    expect(await found(send, { is: 'site', address, domain })).toEqual([theirs, 5]);
  });

  it('takes one with jobs before one with none, and the first there is where none has any', async () => {
    const both = `${link('https://jobs.lever.co/kelpline')}${link('https://jobs.ashbyhq.com/klp')}`;
    const open = web({ '/': both }, { [`${LEVER}/kelpline`]: 0, [`${ASHBY}/klp`]: 1 });
    expect(await found(open.send)).toEqual([{ ...KELPLINE, name: 'klp' }, 1]);
    const none = web({ '/': both }, { [`${LEVER}/kelpline`]: 0, [`${ASHBY}/klp`]: 0 });
    expect(await found(none.send)).toEqual([{ ...KELPLINE, board: 'lever' }, 0]);
  });

  it('asks for three of the employers a site names', async () => {
    const page = ['a', 'b', 'c', 'd'].map((name) => link(`https://jobs.lever.co/${name}`)).join('');
    const { send, asked } = web({ '/': page });
    expect(await found(send)).toBe('not-found');
    expect(asked().slice(1)).toEqual(['a', 'b', 'c'].map((name) => `${LEVER}/${name}`));
  });

  it('says when none of the site could be read, and when its board couldn’t be asked', async () => {
    const gone = web({ '/careers': link('https://jobs.lever.co/kelpline') });
    expect(await found(gone.send)).toBe('unread');
    expect(gone.asked()).toHaveLength(1);
    const offline: typeof fetch = () => Promise.reject(new TypeError('Failed to fetch'));
    expect(await found(offline)).toBe('unread');
    const { send } = web({ '/': link('https://jobs.lever.co/kelpline') });
    const halfway: typeof fetch = (input, init) =>
      input === `${SITE}/` ? send(input, init) : offline(input);
    expect(await found(halfway)).toBe('no-answer');
  });
});
