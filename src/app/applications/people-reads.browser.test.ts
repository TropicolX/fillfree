import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { Job } from '../../jobs/job';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { ApplicationRecord } from '../../tracker/record';
import { lookingOnSites, postingPeople } from './people-reads';

/* Who an application's posting names, read from its board and from its Hacker News post. */

let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => logged.push({ level, message }));
afterEach(() => {
  logged = [];
});
afterAll(restoreLog);

const record = (address?: string) =>
  ApplicationRecord.parse({
    id: 'a1',
    createdAt: 1,
    updatedAt: 1,
    title: 'Deck Officer',
    company: 'Harbourline',
    ...(address !== undefined && { address }),
  });

const fromThread = (sourceId: string, onTop = true) =>
  Job.parse({
    id: 'j1',
    createdAt: 1,
    updatedAt: 1,
    title: 'Deck Officer',
    company: 'Harbourline',
    ...(onTop
      ? {
          source: 'hn-who-is-hiring',
          sourceId,
          listing: `https://news.ycombinator.com/item?id=${sourceId}`,
        }
      : {
          source: 'remote-ok',
          sourceId: '9',
          listing: 'https://remoteok.com/9',
          alsoOn: [
            {
              source: 'hn-who-is-hiring',
              sourceId,
              listing: `https://news.ycombinator.com/item?id=${sourceId}`,
            },
          ],
        }),
  });

const answering = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

const POST = {
  by: 'ama_m',
  id: 42,
  type: 'comment',
  text: 'Harbourline | Deck Officer | Accra<p>Write to Kofi Asante at kofi@harbourline.com, or apply at jobs@harbourline.com.',
};

describe('who an application’s posting names', () => {
  it('reads its Hacker News post: whoever posted it first, then the people its words name', async () => {
    const send = answering(POST);
    const read = postingPeople({ postingFor: () => Promise.resolve(undefined), send });
    expect(await read({ record: record(), job: fromThread('42') })).toEqual({
      people: [
        {
          name: 'ama_m',
          role: 'Posted the job on Hacker News',
          link: 'https://news.ycombinator.com/user?id=ama_m',
        },
        { name: 'Kofi Asante', email: 'kofi@harbourline.com' },
      ],
    });
    expect(send).toHaveBeenCalledWith(
      'https://hacker-news.firebaseio.com/v0/item/42.json',
      expect.objectContaining({ credentials: 'omit' }),
    );
  });

  it('finds the post where the thread is another listing of the job', async () => {
    const send = answering(POST);
    const read = postingPeople({ postingFor: () => Promise.resolve(undefined), send });
    const found = await read({ record: record(), job: fromThread('42', false) });
    expect(found.people.map(({ name }) => name)).toEqual(['ama_m', 'Kofi Asante']);
  });

  it('reads its posting on the employer’s board, by the application’s address', async () => {
    const postingFor = vi.fn(() =>
      Promise.resolve({
        company: 'harbourline',
        parts: [
          {
            headings: ['How to apply'],
            lines: ['Questions? Email Ama Mensah at ama@harbourline.com.'],
          },
        ],
      }),
    );
    const send = answering(POST);
    const read = postingPeople({ postingFor, send });
    const address = 'https://jobs.lever.co/harbourline/7';
    expect(await read({ record: record(address) })).toEqual({
      people: [{ name: 'Ama Mensah', email: 'ama@harbourline.com' }],
    });
    expect(postingFor).toHaveBeenCalledWith(address);
    expect(send).not.toHaveBeenCalled();
  });

  it('reads a post once a visit, and again after a read that failed, which is logged', async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValue(new Response(JSON.stringify(POST)));
    const read = postingPeople({ postingFor: () => Promise.resolve(undefined), send });
    const opened = { record: record(), job: fromThread('42') };
    expect(await read(opened)).toEqual({ people: [] });
    expect(logged).toEqual([
      { level: 'warn', message: 'Applications: the Hacker News post a job came from wasn’t read' },
    ]);
    expect((await read(opened)).people).toHaveLength(2);
    expect((await read(opened)).people).toHaveLength(2);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('finds no one where the post is gone or the job wasn’t from the thread', async () => {
    const send = answering(null);
    const read = postingPeople({ postingFor: () => Promise.resolve(undefined), send });
    expect(await read({ record: record(), job: fromThread('42') })).toEqual({ people: [] });
    expect(await read({ record: record() })).toEqual({ people: [] });
    expect(logged).toEqual([]);
  });

  it('gives the company’s own site where the posting links to it, as the hooks find it', async () => {
    const postingFor = () =>
      Promise.resolve({
        company: 'harbourline',
        parts: [
          {
            headings: [],
            lines: ['We run the harbour ferries. More at harbourline.com.'],
            links: ['https://www.harbourline.com/about'],
          },
        ],
      });
    const onBoard = postingPeople({ postingFor, send: answering(null) });
    expect((await onBoard({ record: record('https://jobs.lever.co/harbourline/7') })).site).toEqual(
      {
        domain: 'harbourline.com',
        pages: ['https://www.harbourline.com/', 'https://www.harbourline.com/about'],
      },
    );

    // A "Who is hiring?" post's link, by the company the job is kept under.
    const post = {
      ...POST,
      text: 'Harbourline | Deck Officer | Accra<p><a href="https:&#x2F;&#x2F;harbourline.com">https:&#x2F;&#x2F;harbourline.com</a>',
    };
    const onThread = postingPeople({
      postingFor: () => Promise.resolve(undefined),
      send: answering(post),
    });
    expect((await onThread({ record: record(), job: fromThread('42') })).site).toEqual({
      domain: 'harbourline.com',
      pages: ['https://harbourline.com/'],
    });
  });
});

describe('looking for people on a company’s site', () => {
  const SITE = { domain: 'harbourline.com', pages: ['https://harbourline.com/'] };
  const page = (body: string) =>
    new Response(`<!doctype html><html><body>${body}</body></html>`, {
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  const TEAM = '<main><h2>Our crew</h2><div><h3>Ama Mensah</h3><p>Head of People</p></div></main>';

  it('asks the browser for the site first, and reads nothing where it says no', async () => {
    const requestDomain = vi.fn(() => Promise.resolve(false));
    const send = vi.fn<typeof fetch>();
    const look = lookingOnSites({ access: { requestDomain }, send });
    expect(await look(SITE)).toEqual({ read: false, refused: true });
    expect(requestDomain).toHaveBeenCalledWith('harbourline.com');
    expect(send).not.toHaveBeenCalled();
  });

  it('reads nothing where the browser can’t ask for the site, which is logged', async () => {
    const send = vi.fn<typeof fetch>();
    const look = lookingOnSites({
      access: { requestDomain: () => Promise.reject(new Error('This needs a user gesture.')) },
      send,
    });
    expect(await look(SITE)).toEqual({ read: false, refused: false });
    expect(logged).toEqual([
      { level: 'warn', message: 'Applications: the browser couldn’t ask for a company’s site' },
    ]);
    expect(send).not.toHaveBeenCalled();
  });

  it('reads the site once a visit, and again after a read that failed, which is logged', async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockImplementation(() => Promise.resolve(page(TEAM)));
    const look = lookingOnSites({ access: { requestDomain: () => Promise.resolve(true) }, send });
    expect(await look(SITE)).toEqual({ read: false, refused: false });
    expect(logged).toEqual([
      { level: 'warn', message: 'Applications: a company’s site wasn’t read for people' },
    ]);
    const found = { read: true, people: [expect.objectContaining({ name: 'Ama Mensah' })] };
    expect(await look(SITE)).toEqual(found);
    expect(await look(SITE)).toEqual(found);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
