import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ask } from './ask';
import type { Held } from './collect';
import { megabytes, memoryHeld } from './memory.fixture';
import { fromWorkable, workableFeed, type Feed } from './workable';

/** A job as the feed writes it, each part in a CDATA section. */
const part = (over: Record<string, string>) => {
  const said = {
    title: 'Software Engineer',
    date: 'Mon, 01 Mar 2027 09:00:00 UTC',
    referencenumber: 'AAA1',
    url: 'https://apply.workable.com/j/AAA1',
    company: 'Northwind Freight',
    city: 'Ystad',
    state: 'Skåne',
    country: 'SE',
    remote: 'false',
    postalcode: '',
    description: '<p>We sail every night.</p>',
    website: 'https://northwind.example',
    ...over,
  };
  const parts = Object.entries(said).map(
    ([name, value]) => `    <${name}>\n      <![CDATA[${value}]]>\n    </${name}>\n`,
  );
  return `  <job>\n${parts.join('')}  </job>\n`;
};
const written = (...jobs: Record<string, string>[]) =>
  '<?xml version="1.0" encoding="utf-8"?>\n<source>\n  <publisher>Workable</publisher>\n' +
  `${jobs.map(part).join('')}</source>\n`;

/** The feed as it comes, in pieces that end anywhere. */
async function* inPieces(text: string) {
  for (const piece of text.match(/[\s\S]{1,37}/g) ?? []) yield await Promise.resolve(piece);
}
const feedOf =
  (...jobs: Record<string, string>[]): Feed =>
  () =>
    Promise.resolve(inPieces(written(...jobs)));

/** Boards where each job's short address leads to its page, by the job, as far as they answer. */
const leading = (boards: Record<string, string>) =>
  vi.fn<Ask>((address) => {
    const job = address.split('/').at(-1) ?? '';
    const board = boards[job];
    return Promise.resolve(
      board === undefined
        ? { kind: 'failed', why: 'HTTP 429' }
        : { kind: 'answered', data: '', from: `https://apply.workable.com/${board}/j/${job}` },
    );
  });
const NONE = new Map<string, Held>();

describe('fromWorkable', () => {
  it('gives each employer’s jobs, by the name its board goes by', async () => {
    const ask = leading({ AAA1: 'northwind-1', BBB1: 'harbour' });
    const fed = await fromWorkable(
      feedOf(
        {
          description:
            '<h2>Requirements</h2><p>5 years of Kotlin at Northwind Freight</p>' +
            '<h2>Benefits</h2><p>Visa sponsorship</p>',
        },
        {
          referencenumber: 'BBB1',
          title: 'Backend Developer',
          company: 'Harbour Ferries - Careers',
          website: 'https://harbour.example',
          city: '',
          state: '',
          country: 'GB',
          remote: 'true',
        },
      ),
      NONE,
      ask,
    );

    expect([...fed]).toEqual([
      [
        'workable:northwind-1',
        {
          employer: { board: 'workable', name: 'northwind-1', company: 'Northwind Freight' },
          site: 'https://northwind.example/',
          jobs: [
            {
              job: 'AAA1',
              title: 'Software Engineer',
              places: ['Ystad, Skåne, Sweden'],
              countries: ['SE'],
              regions: [],
              remote: false,
              postedAt: Date.parse('2027-03-01T09:00:00Z'),
              visa: 'yes',
              asks: {
                words: '48 kotlin',
                years: 5,
                languages: [],
              },
            },
          ],
        },
      ],
      [
        'workable:harbour',
        {
          employer: { board: 'workable', name: 'harbour', company: 'Harbour Ferries' },
          site: 'https://harbour.example/',
          jobs: [
            expect.objectContaining({
              job: 'BBB1',
              places: ['United Kingdom'],
              countries: ['GB'],
              remote: true,
            }) as unknown,
          ],
        },
      ],
    ]);
    expect(ask.mock.calls).toEqual([
      ['https://apply.workable.com/j/AAA1', 'lead'],
      ['https://apply.workable.com/j/BBB1', 'lead'],
    ]);
  });

  it('has a job in several places once, with each of them', async () => {
    const fed = await fromWorkable(
      feedOf(
        { description: '<p>We offer visa sponsorship.</p>' },
        { city: 'Lund', date: 'Wed, 03 Mar 2027 09:00:00 UTC' },
        { city: 'Lund' },
        { city: '', state: '', country: 'NO', remote: 'true' },
      ),
      NONE,
      leading({ AAA1: 'northwind' }),
    );
    expect(fed.get('workable:northwind')?.jobs).toMatchObject([
      {
        job: 'AAA1',
        places: ['Ystad, Skåne, Sweden', 'Lund, Skåne, Sweden', 'Norway'],
        countries: ['SE', 'NO'],
        remote: true,
        // Each place is posted on its own day: it's as new as the newest.
        postedAt: Date.parse('2027-03-03T09:00:00Z'),
        visa: 'yes',
      },
    ]);
  });

  it('says no country where the feed gives none', async () => {
    const fed = await fromWorkable(
      feedOf({ city: '', state: '', country: '' }),
      NONE,
      leading({ AAA1: 'northwind' }),
    );
    const [job] = fed.get('workable:northwind')?.jobs ?? [];
    expect(job).toMatchObject({ places: [], countries: [], regions: [] });
  });

  it('knows an employer again by the jobs held for it, and asks for no other', async () => {
    const jobs = [{ job: 'AAA1' }] as unknown as Held['jobs'];
    const before = new Map([
      ['workable:northwind', { readAt: 0, jobs }],
      ['ashby:brightwater', { readAt: 0, jobs: [{ job: 'BBB1' }] as unknown as Held['jobs'] }],
    ]);
    const ask = leading({ BBB1: 'harbour' });
    const fed = await fromWorkable(
      feedOf(
        { referencenumber: 'AAA2' },
        {},
        { referencenumber: 'BBB1', company: 'Harbour Ferries' },
      ),
      before,
      ask,
    );
    expect([...fed.keys()]).toEqual(['workable:northwind', 'workable:harbour']);
    expect(fed.get('workable:northwind')?.jobs.map(({ job }) => job)).toEqual(['AAA2', 'AAA1']);
    expect(ask).toHaveBeenCalledOnce();
  });

  it('asks by each employer’s newest job, whoever posted last first', async () => {
    const ask = leading({});
    await fromWorkable(
      feedOf(
        { referencenumber: 'AAA1', date: 'Mon, 01 Feb 2027 09:00:00 UTC' },
        { referencenumber: 'AAA2', date: 'Tue, 02 Feb 2027 09:00:00 UTC' },
        { referencenumber: 'BBB1', company: 'Harbour Ferries' },
      ),
      NONE,
      ask,
    );
    expect(ask.mock.calls.map(([address]) => address.split('/').at(-1))).toEqual(['BBB1', 'AAA2']);
  });

  it('asks for so many names a run, and has those it didn’t ask for in a later one', async () => {
    const jobs: Record<string, string>[] = [
      { referencenumber: 'AAA1', date: 'Mon, 01 Feb 2027 09:00:00 UTC' },
      { referencenumber: 'BBB1', company: 'Harbour Ferries' },
      { referencenumber: 'CCC1', company: 'Kelpline', date: 'Tue, 02 Feb 2027 09:00:00 UTC' },
    ];
    const names = { AAA1: 'northwind', BBB1: 'harbour', CCC1: 'kelpline' };
    const first = await fromWorkable(feedOf(...jobs), NONE, leading(names), 1);
    expect([...first.keys()]).toEqual(['workable:harbour']);
    const before = new Map([...first].map(([key, fed]) => [key, { readAt: 0, jobs: fed.jobs }]));
    // One that's known isn't asked for again, and takes nobody's turn.
    const second = await fromWorkable(feedOf(...jobs), before, leading(names), 1);
    expect([...second.keys()]).toEqual(['workable:harbour', 'workable:kelpline']);
  });

  it('leaves out an employer whose board can’t be found, and one no list could hold', async () => {
    const fed = await fromWorkable(
      feedOf(
        {},
        { referencenumber: 'BBB1', company: 'Harbour Ferries' },
        { referencenumber: 'CCC1', company: 'Brightwater' },
      ),
      NONE,
      leading({ BBB1: 'harbour', CCC1: 'b'.repeat(101) }),
    );
    expect([...fed.keys()]).toEqual(['workable:harbour']);
  });

  it('tells apart two employers of one name, and joins one that has two sites', async () => {
    const site = { website: 'https://northwind.example/en' };
    const jobs = feedOf(
      {},
      { referencenumber: 'BBB1', website: 'https://other.example' },
      { referencenumber: 'CCC1', ...site },
    );
    const fed = await fromWorkable(
      jobs,
      NONE,
      leading({ AAA1: 'northwind', BBB1: 'northwind-2', CCC1: 'northwind' }),
    );
    expect([...fed].map(([key, { jobs }]) => [key, jobs.map(({ job }) => job)])).toEqual([
      ['workable:northwind', ['AAA1', 'CCC1']],
      ['workable:northwind-2', ['BBB1']],
    ]);
  });

  it('has the newest website given for one, whichever of its jobs that’s with', async () => {
    const siteOf = async (...websites: string[]) => {
      const jobs = websites.map((website, at) => {
        const date = `Mon, 0${String(9 - at)} Mar 2027 09:00:00 UTC`;
        return { referencenumber: `AAA${String(at)}`, website, date };
      });
      const leads = Object.fromEntries(
        jobs.map(({ referencenumber }) => [referencenumber, 'northwind']),
      );
      const fed = await fromWorkable(feedOf(...jobs), NONE, leading(leads));
      return fed.get('workable:northwind')?.site;
    };
    const [site, older] = ['https://northwind.example/', 'https://older.example/'];
    expect(await siteOf(site, older)).toBe(site);
    expect(await siteOf('', site, older)).toBe(site);
    expect(await siteOf(site, '')).toBe(site);
    expect(await siteOf('', 'n/a')).toBeUndefined();
  });

  it('keeps the jobs, and lets go of the feed they came in', async () => {
    async function* long() {
      for (let at = 0; at < 30; at += 1) {
        yield part({ referencenumber: `AAA${String(at)}`, postalcode: megabytes(2) });
        // What's read in one turn is let go only after it.
        await new Promise(setImmediate);
      }
      yield '</source>';
    }
    const before = memoryHeld();
    let held = Infinity;
    const ask = vi.fn<Ask>(() => {
      held = memoryHeld() - before;
      return Promise.resolve({
        kind: 'answered',
        data: '',
        from: 'https://apply.workable.com/northwind/j/AAA0',
      });
    });
    const fed = await fromWorkable(() => Promise.resolve(long()), NONE, ask);
    expect(fed.get('workable:northwind')?.jobs).toHaveLength(30);
    expect(ask).toHaveBeenCalledOnce();
    // Of the sixty it came in.
    expect(held).toBeLessThan(25);
  });

  it('is an error where the feed is cut short, or has no job that can be read', async () => {
    const whole = written({}, { referencenumber: 'BBB1' });
    const cut: Feed = () => Promise.resolve(inPieces(whole.slice(0, -20)));
    await expect(fromWorkable(cut, NONE, leading({}))).rejects.toThrow('it was cut short');
    await expect(fromWorkable(feedOf(), NONE, leading({}))).rejects.toThrow('no job in it');
  });
});

describe('workableFeed', () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'feed-'));
    vi.stubEnv('TMPDIR', folder);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true });
  });

  it('asks for it compressed, once, and has all of it before any is read', async () => {
    const pieces = [...new TextEncoder().encode('<source>å</source>')].map((byte) =>
      Uint8Array.of(byte),
    );
    let ended = false;
    const send = vi.fn<typeof fetch>(() => {
      const body = new ReadableStream({
        pull(to) {
          const piece = pieces.shift();
          if (piece !== undefined) to.enqueue(piece);
          else {
            ended = true;
            to.close();
          }
        },
      });
      return Promise.resolve(new Response(body));
    });
    const feed = await workableFeed(send);
    expect(ended).toBe(true);
    let text = '';
    for await (const piece of feed) text += piece;
    expect(text).toBe('<source>å</source>');
    expect(readdirSync(folder)).toEqual([]);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      'https://www.workable.com/boards/workable.xml',
      expect.objectContaining({
        headers: { 'accept-encoding': 'gzip', 'user-agent': 'job-board-collector/1.0' },
      }),
    );
  });

  it('says why it can’t be had, and leaves nothing where it’s cut off', async () => {
    const busy = () => Promise.resolve(new Response('', { status: 429 }));
    await expect(workableFeed(busy)).rejects.toThrow('HTTP 429');
    const cut = () => {
      const body = new ReadableStream({
        start(to) {
          to.enqueue(new TextEncoder().encode('<source>'));
        },
        pull(to) {
          to.error(new TypeError('terminated'));
        },
      });
      return Promise.resolve(new Response(body));
    };
    // Often, as now and then it breaks before its file is there.
    for (let time = 0; time < 40; time += 1) {
      await expect(workableFeed(cut)).rejects.toThrow('terminated after 0 MB in 0 s');
    }
    expect(readdirSync(folder)).toEqual([]);
  });
});
