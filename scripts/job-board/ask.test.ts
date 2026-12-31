import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boardAsker, GIVEN_UP, OUT_OF_TIME, type Pace } from './ask';

const HOST = 'boards.example';
const at = (name: string) => `https://${HOST}/${name}/jobs`;
const START = new Date('2027-03-01T09:00:00Z').getTime();
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => vi.useFakeTimers({ now: START }));
afterEach(() => {
  vi.useRealTimers();
});

/** A host that answers each request in turn with the next of these, then with the last again. */
function host(...answers: (() => Response)[]) {
  const asked: { name: string; after: number }[] = [];
  const send = vi.fn((address: string | URL | Request) => {
    const [, name = ''] = new URL(new Request(address).url).pathname.split('/');
    asked.push({ name, after: Date.now() - START });
    const answer = answers[Math.min(asked.length, answers.length) - 1];
    return answer === undefined ? Promise.reject(new TypeError('none')) : Promise.resolve(answer());
  });
  return { send, asked, times: () => asked.map(({ after }) => after) };
}
const list = () => Response.json({ jobs: [] });
const status = (code: number, headers?: Record<string, string>) => () =>
  new Response('', { status: code, ...(headers && { headers }) });
const NO_ANSWER = () => {
  throw new TypeError('fetch failed');
};

/** Asks for every one of these at once, and gives what came of each. */
async function askAll(send: typeof fetch, names: string[], pace: Pace = { gap: 100, atOnce: 1 }) {
  const ask = boardAsker(send, { [HOST]: pace });
  const answers = Promise.all(names.map((name) => ask(at(name))));
  await vi.runAllTimersAsync();
  return answers;
}

describe('boardAsker', () => {
  it('gives a board’s list', async () => {
    const { send } = host(list);
    expect(await askAll(send, ['harbour'])).toEqual([{ kind: 'answered', data: { jobs: [] } }]);
  });

  it('gives one in XML as it’s written', async () => {
    const xml = { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } };
    const { send } = host(() => new Response('<rss></rss>', xml));
    expect(await askAll(send, ['harbour'])).toEqual([{ kind: 'answered', data: '<rss></rss>' }]);
  });

  it('gives a file’s text, unpacked where it’s kept packed', async () => {
    const file = '<urlset></urlset><!-- Föhrhafen -->';
    const { send } = host(
      () => new Response(file),
      () => new Response(gzipSync(file)),
    );
    const ask = boardAsker(send);
    const answers = Promise.all([ask(at('plain'), 'file'), ask(at('packed'), 'file')]);
    await vi.runAllTimersAsync();
    const answered = { kind: 'answered', data: file };
    expect(await answers).toEqual([answered, answered]);
    expect(send).toHaveBeenCalledWith(
      at('plain'),
      expect.objectContaining({ headers: expect.objectContaining({ accept: '*/*' }) as unknown }),
    );
  });

  it.each(['file', 'lead', 'page'] as const)('reads a %s in its own letters', async (what) => {
    const page = Uint8Array.of(0xcf, 0xee, 0xf0, 0xf2);
    const headers = { 'content-type': 'text/html; charset=windows-1251' };
    const { send } = host(() => new Response(page, { headers }));
    const answer = await boardAsker(send)(at('harbour'), what);
    expect(answer).toEqual({ kind: 'answered', data: 'Порт' });
  });

  it.each(['file', 'page'] as const)('says where a %s came from, where it led', async (what) => {
    const moved = 'https://careers.northwind.example/robots.txt';
    const from = (url: string) => () =>
      Object.defineProperty(new Response('User-agent: *'), 'url', { value: url });
    const { send } = host(from(moved), from(at('there')));
    const ask = boardAsker(send);
    const answers = Promise.all([ask(at('gone'), what), ask(at('there'), what)]);
    await vi.runAllTimersAsync();
    const answered = { kind: 'answered', data: 'User-agent: *' };
    expect(await answers).toEqual([{ ...answered, from: moved }, answered]);
  });

  it('says who asks, and nothing of whom for', async () => {
    const { send } = host(list);
    await askAll(send, ['harbour']);
    expect(send).toHaveBeenCalledWith(
      at('harbour'),
      expect.objectContaining({
        headers: { accept: 'application/json', 'user-agent': 'job-board-collector/1.0' },
      }),
    );
  });

  it('says where an address leads, and goes no further', async () => {
    const { send } = host(status(301, { location: '/harbour/jobs/1' }));
    expect(await boardAsker(send)(at('short'), 'lead')).toEqual({
      kind: 'answered',
      data: '',
      from: `https://${HOST}/harbour/jobs/1`,
    });
    expect(send).toHaveBeenCalledExactlyOnceWith(
      at('short'),
      expect.objectContaining({ redirect: 'manual' }),
    );
  });

  it('isn’t led anywhere by an answer that only names an address', async () => {
    const headers = { location: '/harbour' };
    const answer = (init: ResponseInit) => () => Promise.resolve(new Response('a page', init));
    const lead = (init: ResponseInit) => boardAsker(answer(init))(at('a'), 'lead');
    expect(await lead({ headers })).toEqual({ kind: 'answered', data: 'a page' });
    expect(await lead({ headers, status: 403 })).toEqual({ kind: 'failed', why: 'HTTP 403' });
  });

  it('gives a page as it’s written', async () => {
    const send = vi.fn(() => Promise.resolve(new Response('<title>Harbour</title>')));
    expect(await boardAsker(send)(at('harbour'), 'page')).toEqual({
      kind: 'answered',
      data: '<title>Harbour</title>',
    });
    expect(send).toHaveBeenCalledWith(
      at('harbour'),
      expect.objectContaining({
        headers: { accept: 'text/html', 'user-agent': 'job-board-collector/1.0' },
      }),
    );
  });

  it('gives a part of a file, unpacked where that’s packed by itself', async () => {
    const pages = ['<title>Harbour</title>', '<title>Pilots</title>'].map((page) => gzipSync(page));
    const whole = Buffer.concat(pages);
    const [first = 0, second = 0] = pages.map(({ length }) => length);
    const send = vi.fn<typeof fetch>((_, init) => {
      const [, from, to] =
        /^bytes=(\d+)-(\d+)$/.exec(new Headers(init?.headers).get('range') ?? '') ?? [];
      const part = whole.subarray(Number(from), Number(to) + 1);
      return Promise.resolve(new Response(part, { status: 206 }));
    });
    const bytes = [first, first + second - 1] as const;
    expect(await boardAsker(send)(at('pages.gz'), 'file', { bytes })).toEqual({
      kind: 'answered',
      data: '<title>Pilots</title>',
    });
  });

  it('gives an image’s bytes', async () => {
    const image = Buffer.from([0x89, 0x50, 0xff, 0x00]);
    const send = vi.fn(() => Promise.resolve(new Response(image)));
    const came = await boardAsker(send)(at('harbour'), 'image');
    expect(came).toEqual({ kind: 'answered', data: image });
    expect(send).toHaveBeenCalledWith(
      at('harbour'),
      expect.objectContaining({
        headers: { accept: 'image/*,*/*;q=0.8', 'user-agent': 'job-board-collector/1.0' },
      }),
    );
  });

  /** An answer that comes a megabyte at a time, and how much of it has been read. */
  const megabytes = (count: number, end: 'closes' | 'breaks' = 'closes') => {
    const read = { sent: 0 };
    const pull = (to: ReadableStreamDefaultController<Uint8Array>) => {
      if (read.sent === count && end === 'closes') to.close();
      else if (read.sent === count) to.error(new Error('Read too far'));
      else to.enqueue(new Uint8Array(1_000_000));
      read.sent += 1;
    };
    const answer = () => {
      read.sent = 0;
      return new Response(new ReadableStream({ pull }));
    };
    return { read, answer };
  };
  it.each([
    ['image', 5],
    ['page', 20],
    ['file', 100],
  ] as const)('gives the whole of an answer: %s, %i MB', async (what, most) => {
    const came = boardAsker(host(megabytes(most).answer).send)(at('harbour'), what);
    await vi.runAllTimersAsync();
    const { kind, data } = (await came) as { kind: string; data: Buffer | string };
    expect([kind, data.length]).toEqual(['answered', most * 1_000_000]);
  });

  it.each([
    ['image', 5],
    ['page', 20],
    ['lead', 20],
    ['file', 100],
    ['list', 100],
  ] as const)('stops where one goes on, and doesn’t ask again: %s', async (what, most) => {
    const { read, answer } = megabytes(most + 50, 'breaks');
    const { send, asked } = host(answer);
    const came = boardAsker(send)(at('harbour'), what);
    await vi.runAllTimersAsync();
    expect(await came).toEqual({ kind: 'failed', why: 'RangeError' });
    // A few more can have been on their way.
    expect([asked.length, read.sent > most, read.sent < most + 10]).toEqual([1, true, true]);
  });

  const THEIRS = { kind: 'answered', data: { jobs: [] } };
  it.each([
    ['its own address', 'https://harbour.recruitee.com/api/offers/', THEIRS],
    ['a site of its own', 'https://jobs.harbour.example/api/offers/', THEIRS],
    ['another employer’s address', 'https://tidewater.recruitee.com/api/offers/', { kind: 'gone' }],
  ])('takes a list that comes from %s for what it is', async (_, led, came) => {
    const send = vi.fn(() => Promise.resolve(Object.defineProperty(list(), 'url', { value: led })));
    expect(await boardAsker(send)('https://harbour.recruitee.com/api/offers/')).toEqual(came);
    expect(send).toHaveBeenCalledOnce();
  });

  it.each([404, 410])('tells an employer that’s gone (%i), asking once', async (code) => {
    const { send, asked } = host(status(code));
    expect(await askAll(send, ['harbour'])).toEqual([{ kind: 'gone' }]);
    expect(asked).toHaveLength(1);
  });

  it('doesn’t ask again where it’s refused', async () => {
    const { send, asked } = host(status(403));
    expect(await askAll(send, ['harbour'])).toEqual([{ kind: 'failed', why: 'HTTP 403' }]);
    expect(asked).toHaveLength(1);
  });

  it.each([
    ['the host is failing', status(500)],
    ['there’s no connection', NO_ANSWER],
    ['the answer isn’t a list', () => new Response('<html>')],
  ])('asks again, after longer each time, where %s', async (_, answer) => {
    const { send, times } = host(answer, answer, answer, list);
    expect(await askAll(send, ['harbour'])).toEqual([{ kind: 'answered', data: { jobs: [] } }]);
    expect(times()).toEqual([0, 2000, 12_000, 42_000]);
  });

  it('gives up on a list after four tries, and says why', async () => {
    const { send, asked } = host(status(500));
    expect(await askAll(send, ['harbour'])).toEqual([{ kind: 'failed', why: 'HTTP 500' }]);
    expect(asked).toHaveLength(4);
  });

  it('gives up on one that’s asked for once at its first', async () => {
    const { send, asked } = host(status(500), list);
    const answer = boardAsker(send)(at('harbour'), 'list', { once: true });
    await vi.runAllTimersAsync();
    expect(await answer).toEqual({ kind: 'failed', why: 'HTTP 500' });
    expect(asked).toHaveLength(1);
  });
});

describe('a host’s pace', () => {
  it('leaves the gap between two requests', async () => {
    const { send, times } = host(list);
    await askAll(send, ['a', 'b', 'c']);
    expect(times()).toEqual([0, 100, 200]);
  });

  it('is longer where the host asks for that, and never shorter', async () => {
    const { send, times } = host(list);
    const ask = boardAsker(send, { [HOST]: { gap: 100, atOnce: 1 } });
    const answers = [300, 50, 0].map((gap) => ask(at('a'), 'page', { gap }));
    await vi.runAllTimersAsync();
    await Promise.all(answers);
    expect(times()).toEqual([0, 300, 400]);
  });

  it('has no more under way at once than it can take', async () => {
    let running = 0;
    let most = 0;
    const slow = vi.fn(async () => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((done) => setTimeout(done, 1000));
      running -= 1;
      return list();
    });
    const answers = await askAll(slow, ['a', 'b', 'c', 'd', 'e'], { gap: 10, atOnce: 2 });
    expect(answers.map(({ kind }) => kind)).toEqual(Array(5).fill('answered'));
    expect(most).toBe(2);
  });

  it('is its own: a slow host doesn’t hold up another', async () => {
    const { send, asked } = host(list);
    const ask = boardAsker(send, { [HOST]: { gap: 5000, atOnce: 1 } });
    const answers = [at('a'), at('b'), 'https://other.example/c/jobs'].map((one) => ask(one));
    await vi.runAllTimersAsync();
    await Promise.all(answers);
    expect(asked).toEqual([
      { name: 'a', after: 0 },
      { name: 'c', after: 0 },
      { name: 'b', after: 5000 },
    ]);
  });

  it('is quicker for its images, which don’t wait for its pages', async () => {
    const { send, asked } = host(() => new Response('it'));
    const ask = boardAsker(send, { [HOST]: { gap: 5000, atOnce: 1 } });
    const pages = ['a', 'b'].map((name) => ask(at(name), 'page'));
    const images = ['c', 'd', 'e'].map((name) => ask(at(name), 'image'));
    const others = ['f', 'g'].map((name) => ask(`https://${name}.recruitee.com/${name}`, 'image'));
    await vi.runAllTimersAsync();
    await Promise.all([...pages, ...images, ...others]);
    expect(asked).toEqual([
      { name: 'a', after: 0 },
      { name: 'c', after: 0 },
      { name: 'f', after: 0 },
      { name: 'd', after: 100 },
      { name: 'g', after: 100 },
      { name: 'e', after: 200 },
      { name: 'b', after: 5000 },
    ]);
  });

  it.each([
    ['recruitee.com', '/api/offers/'],
    ['jobs.personio.de', '/xml?language=en'],
    ['teamtailor.com', '/jobs.rss?per_page=1000'],
  ])('is one for all the employers on %s, where each has a host of its own', async (domain, at) => {
    const times: number[] = [];
    const ask = boardAsker(() => {
      times.push(Date.now() - START);
      return Promise.resolve(list());
    });
    const answers = ['harbour', 'kelpline', 'tidewater'].map((name) =>
      ask(`https://${name}.${domain}${at}`),
    );
    await vi.runAllTimersAsync();
    await Promise.all(answers);
    expect(times).toEqual([0, 400, 800]);
  });

  it('is one for all of CareerPlug’s domains, and a site that leads to its sign-in is gone', async () => {
    const times: number[] = [];
    const ask = boardAsker((address) => {
      times.push(Date.now() - START);
      const { hostname } = new URL(new Request(address).url);
      const answer = new Response('<body class="microsite">');
      const at = hostname.startsWith('gone') ? 'https://app.careerplug.com/user/sign_in' : address;
      Object.defineProperty(answer, 'url', { value: at });
      return Promise.resolve(answer);
    });
    const hosts = ['harbour.careerplug.com', 'kelpline.r365hire.com', 'gone.sfagentjobs.com'];
    const answers = hosts.map((host) => ask(`https://${host}/account`, 'page'));
    await vi.runAllTimersAsync();
    expect((await Promise.all(answers)).map(({ kind }) => kind)).toEqual([
      'answered',
      'answered',
      'gone',
    ]);
    expect(times).toEqual([0, 400, 800]);
  });

  it.each([
    ['refuse', status(403), 'HTTP 403'],
    ['give a web page for their list', () => new Response('<html>'), 'SyntaxError'],
  ])('goes on past the employers that %s, each on a host of its own', async (_, shutsOut, why) => {
    const answersOf = async (...names: string[]) => {
      const asked: string[] = [];
      const ask = boardAsker((address) => {
        const { hostname } = new URL(new Request(address).url);
        asked.push(hostname);
        return Promise.resolve(hostname.startsWith('shut') ? shutsOut() : list());
      });
      const answers = Promise.all(names.map((name) => ask(`https://${name}.recruitee.com/`)));
      await vi.runAllTimersAsync();
      return { answers: await answers, asked };
    };
    const shut = Array.from({ length: 60 }, (_, i) => `shut-${String(i)}`);
    const some = await answersOf(...shut, 'harbour', ...shut, 'kelpline');
    expect(some.answers[0]).toEqual({ kind: 'failed', why });
    expect(some.answers.at(-1)).toMatchObject({ kind: 'answered' });
    // Each once: asking again won't change it.
    expect(some.asked).toHaveLength(122);
    // Until it can only be the board's own doing.
    const all = await answersOf(...shut, ...shut, 'harbour');
    expect(all.answers.at(-1)).toEqual({ kind: 'failed', why: 'the host stopped answering' });
  });

  it('is given up as soon as any host’s where the whole board doesn’t answer', async () => {
    const send = vi.fn(() => Promise.reject(new TypeError('fetch failed')));
    const ask = boardAsker(send);
    const names = Array.from({ length: 60 }, (_, i) => `harbour-${String(i)}`);
    const answers = Promise.all(names.map((name) => ask(`https://${name}.recruitee.com/`)));
    await vi.runAllTimersAsync();
    expect((await answers).at(-1)).toEqual({ kind: 'failed', why: 'the host stopped answering' });
    // The last few were already under way.
    expect(send.mock.calls.length).toBeLessThan(16);
  });

  it('is a careful one where it isn’t known', async () => {
    const { send, times } = host(list);
    const ask = boardAsker(send, {});
    const answers = [at('a'), at('b')].map((one) => ask(one));
    await vi.runAllTimersAsync();
    await Promise.all(answers);
    expect(times()).toEqual([0, 2000]);
  });
});

describe('a busy host', () => {
  it.each([
    ['in seconds', '20'],
    ['as a date', new Date(START + 20_000).toUTCString()],
  ])('is left alone by every request for as long as it says, %s', async (_, said) => {
    const { send, asked } = host(status(429, { 'retry-after': said }), list);
    const answers = await askAll(send, ['a', 'b']);
    expect(answers.map(({ kind }) => kind)).toEqual(['answered', 'answered']);
    expect(asked).toEqual([
      { name: 'a', after: 0 },
      { name: 'b', after: 20_000 },
      { name: 'a', after: 20_100 },
    ]);
  });

  it('isn’t asked sooner for what another request was told', async () => {
    const { send, times } = host(
      status(429, { 'retry-after': '60' }),
      status(429, { 'retry-after': '1' }),
      list,
    );
    await askAll(send, ['a', 'b'], { gap: 0, atOnce: 2 });
    expect(times()).toEqual([0, 0, 60_000, 60_000]);
  });

  it('is waited for two minutes at most', async () => {
    const { send, times } = host(status(503, { 'retry-after': '86400' }), list);
    await askAll(send, ['a']);
    expect(times()).toEqual([0, 120_000]);
  });

  it('is left for longer each time where it doesn’t say', async () => {
    const unclear = status(429, { 'retry-after': 'later' });
    const { send, times } = host(status(429), unclear, status(429), list);
    await askAll(send, ['a', 'b']);
    expect(times()).toEqual([0, 2000, 12_000, 42_000, 42_100]);
  });

  it('isn’t asked past the time it has', async () => {
    const { send, times } = host(list);
    const ask = boardAsker(send, { [HOST]: { gap: 100, atOnce: 1 } }, START + 200);
    const answers = Promise.all(['a', 'b', 'c', 'd'].map((name) => ask(at(name))));
    await vi.runAllTimersAsync();
    expect(times()).toEqual([0, 100]);
    expect((await answers).slice(2)).toEqual([
      { kind: 'failed', why: 'out of time' },
      { kind: 'failed', why: 'out of time' },
    ]);
  });

  it('isn’t waited for past the end of the run', async () => {
    const { send, times } = host(list);
    const ask = boardAsker(send, { [HOST]: { gap: 100, atOnce: 1 } }, Date.now() + 5_000);
    const began = Date.now();
    const answers = Promise.all([0, 60_000, 0].map((gap) => ask(at('a'), 'page', { gap })));
    await vi.runAllTimersAsync();
    expect((await answers).at(-1)).toEqual({ kind: 'failed', why: OUT_OF_TIME });
    expect(times()).toEqual([0, 100]);
    expect(Date.now() - began).toBeLessThan(5_000);
  });

  it('isn’t asked past a request’s own end, nor again for one that failed before it', async () => {
    const { send, times } = host(list, status(500));
    const ask = boardAsker(send, { [HOST]: { gap: 100, atOnce: 1 } }, START + DAY);
    const within = { gap: 60_000, until: START + 100_000 };
    const answers = Promise.all([0, 1, 2].map(() => ask(at('a'), 'page', within)));
    await vi.runAllTimersAsync();
    expect((await answers).map((one) => (one.kind === 'failed' ? one.why : one.kind))).toEqual([
      'answered',
      'HTTP 500',
      OUT_OF_TIME,
    ]);
    expect(times()).toEqual([0, 60_000]);
    // Another isn't held to that end.
    void ask(at('b'), 'page');
    await vi.runAllTimersAsync();
    expect(times()[2]).toBe(120_000);
    // Nor is one asked for that's too late from the start.
    const late = ask('https://other.example/', 'page', { until: START });
    await vi.runAllTimersAsync();
    expect(await late).toEqual({ kind: 'failed', why: OUT_OF_TIME });
  });

  it('has failed as it did the last time it was asked', async () => {
    const { send } = host(status(500), status(403));
    expect(await askAll(send, ['a'])).toEqual([{ kind: 'failed', why: 'HTTP 403' }]);
  });

  /** One that sends its answer in pieces, each so long after the last, until it's stopped. */
  const inPieces = (...pieces: [after: number, piece: string][]) => {
    const times: number[] = [];
    const send = (_: unknown, { signal }: RequestInit = {}) => {
      times.push(Date.now() - START);
      const body = new ReadableStream<Uint8Array>({
        async start(to) {
          signal?.addEventListener('abort', () => {
            to.error(signal.reason);
          });
          for (const [after, piece] of pieces) {
            await new Promise((go) => setTimeout(go, after));
            if (signal?.aborted === true) return;
            to.enqueue(new TextEncoder().encode(piece));
          }
          to.close();
        },
      });
      return Promise.resolve(new Response(body));
    };
    return { send, times };
  };
  /** So many pieces with nothing in them, each this long after the last. */
  const more = (count: number, after: number) =>
    Array.from({ length: count }, (): [number, string] => [after, ' ']);

  it('is waited for while a long answer goes on coming', async () => {
    const { send, times } = inPieces([0, '{"jobs":['], ...more(9, 29_000), [29_000, ']}']);
    expect(await askAll(send, ['a'])).toEqual([{ kind: 'answered', data: { jobs: [] } }]);
    expect(times).toEqual([0]);
  });

  it.each([
    ['stops part-way', inPieces([10_000, '{'], [31_000, '}']), 40_000],
    ['never ends', inPieces(...more(1000, 20_000)), 5 * 60_000],
  ])('isn’t waited for where an answer %s', async (_, { send, times }, each) => {
    expect(await askAll(send, ['a'])).toEqual([{ kind: 'failed', why: 'TimeoutError' }]);
    expect(times).toEqual([0, each + 2000, 2 * each + 12_000, 3 * each + 42_000]);
  });

  it.each([
    ['refuses', 'list', { status: 403 }],
    ['leads elsewhere', 'lead', { status: 302, headers: { location: '/harbour' } }],
  ] as const)(
    'isn’t left sending an answer that’s not read, where it %s',
    async (_, what, init) => {
      const signals: (AbortSignal | null | undefined)[] = [];
      const ask = boardAsker((_address, { signal } = {}) => {
        signals.push(signal);
        return Promise.resolve(new Response('a long page', init));
      });
      const answer = ask(at('a'), what);
      await vi.runAllTimersAsync();
      await answer;
      expect(signals.map((signal) => signal?.aborted)).toEqual([true]);
    },
  );

  it('is left alone for good once it goes on not answering', async () => {
    const { send, asked } = host(status(429));
    const answers = await askAll(
      send,
      Array.from({ length: 100 }, (_, index) => `employer-${String(index)}`),
    );
    expect(asked).toHaveLength(12);
    // Those it was asked for failed as they did, and the rest weren't asked for.
    const why = answers.map((one) => (one.kind === 'failed' ? one.why : one.kind));
    const failed = Array.from({ length: 12 }, () => 'HTTP 429');
    expect(why).toEqual([...failed, ...Array.from({ length: 88 }, () => GIVEN_UP)]);
  });

  it.each(['boards.example', 'boards.example, of which each has a host of its own'])(
    'is asked for the others while a few next to each other go on not answering, on %s',
    async (kind) => {
      const isMany = kind !== 'boards.example';
      const ask = boardAsker(
        (address) => {
          const asked = new URL(new Request(address).url);
          return Promise.resolve(asked.href.includes('silent') ? status(500)() : list());
        },
        { [HOST]: { gap: 100, atOnce: 3 }, 'recruitee.com': { gap: 100, atOnce: 3 } },
      );
      const names = [
        ...Array.from({ length: 11 }, (_, index) => `silent-${String(index)}`),
        ...Array.from({ length: 30 }, (_, index) => `harbour-${String(index)}`),
      ];
      // They fill every place there is, so none that answers is asked in between.
      const next = names.values();
      const why: string[] = [];
      const work = Array.from({ length: 8 }, async () => {
        for (const name of next) {
          const answer = await ask(isMany ? `https://${name}.recruitee.com/` : at(name));
          why.push(answer.kind === 'failed' ? answer.why : answer.kind);
        }
      });
      await vi.runAllTimersAsync();
      await Promise.all(work);
      const times = (one: string) => why.filter((each) => each === one).length;
      expect({ failed: times('HTTP 500'), answered: times('answered') }).toEqual({
        failed: 11,
        answered: 30,
      });
    },
  );

  it('is left alone after as many tries where it’s one company’s own site', async () => {
    const { send, asked } = host(status(500));
    const ask = boardAsker(send, {});
    const answers = (async () => {
      const why: string[] = [];
      for (const name of ['a', 'b', 'c', 'd']) {
        const answer = await ask(at(name), 'page');
        why.push(answer.kind === 'failed' ? answer.why : answer.kind);
      }
      return why;
    })();
    await vi.runAllTimersAsync();
    expect(await answers).toEqual(['HTTP 500', 'HTTP 500', 'HTTP 500', GIVEN_UP]);
    expect(asked).toHaveLength(12);
  });

  it.each([
    ['answers', list],
    ['says they’re gone', status(404)],
  ])('isn’t given up on where it fails for some and %s for others', async (_, answer) => {
    const refused = status(403);
    const { send, asked } = host(
      ...Array.from({ length: 30 }, (_each, index) => (index % 3 === 0 ? answer : refused)),
    );
    await askAll(
      send,
      Array.from({ length: 30 }, (_each, index) => `employer-${String(index)}`),
    );
    expect(asked).toHaveLength(30);
  });

  it('is left alone too once it refuses one employer after another', async () => {
    const { send, asked } = host(status(403));
    const answers = await askAll(
      send,
      Array.from({ length: 20 }, (_, i) => String(i)),
    );
    expect(asked).toHaveLength(12);
    expect(answers.at(-1)).toEqual({ kind: 'failed', why: 'the host stopped answering' });
  });
});
