import { describe, expect, it, vi } from 'vitest';
import type { Ask } from './ask';
import type { Held } from './collect';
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
        : { kind: 'answered', data: `https://apply.workable.com/${board}/j/${job}` },
    );
  });
const NONE = new Map<string, Held>();

describe('fromWorkable', () => {
  it('gives each employer’s software jobs, by the name its board goes by', async () => {
    const ask = leading({ AAA1: 'northwind-1', BBB1: 'harbour' });
    const fed = await fromWorkable(
      feedOf(
        {},
        { referencenumber: 'AAA2', title: 'Deckhand' },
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
          jobs: [
            {
              job: 'AAA1',
              title: 'Software Engineer',
              place: 'Ystad, Skåne, Sweden',
              places: ['Ystad, Skåne, Sweden'],
              countries: ['SE'],
              postedAt: Date.parse('2027-03-01T09:00:00Z'),
              posting: [{ markup: '<p>We sail every night.</p>' }],
            },
          ],
        },
      ],
      [
        'workable:harbour',
        {
          employer: { board: 'workable', name: 'harbour', company: 'Harbour Ferries' },
          jobs: [
            expect.objectContaining({
              job: 'BBB1',
              place: 'United Kingdom',
              countries: ['GB'],
              workplace: 'remote',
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
      feedOf({}, { city: 'Lund' }, { city: 'Lund' }, { city: '', state: '', country: 'NO' }),
      NONE,
      leading({ AAA1: 'northwind' }),
    );
    expect(fed.get('workable:northwind')?.jobs).toMatchObject([
      {
        job: 'AAA1',
        place: 'Ystad, Skåne, Sweden',
        places: ['Ystad, Skåne, Sweden', 'Lund, Skåne, Sweden', 'Norway'],
        countries: ['SE', 'NO'],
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
    expect(job).toMatchObject({ place: '', places: [] });
    expect(job).not.toHaveProperty('countries');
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

  it('is an error where the feed is cut short, or has no job that can be read', async () => {
    const whole = written({}, { referencenumber: 'BBB1' });
    const cut: Feed = () => Promise.resolve(inPieces(whole.slice(0, -20)));
    await expect(fromWorkable(cut, NONE, leading({}))).rejects.toThrow('it was cut short');
    await expect(fromWorkable(feedOf(), NONE, leading({}))).rejects.toThrow('no job in it');
  });
});

describe('workableFeed', () => {
  it('asks for it compressed, once, and gives its words as they come', async () => {
    const send = vi.fn<typeof fetch>(() => Promise.resolve(new Response('<source>å</source>')));
    let text = '';
    for await (const piece of await workableFeed(send)) text += piece;
    expect(text).toBe('<source>å</source>');
    expect(send).toHaveBeenCalledExactlyOnceWith(
      'https://www.workable.com/boards/workable.xml',
      expect.objectContaining({
        headers: { 'accept-encoding': 'gzip', 'user-agent': 'job-board-collector/1.0' },
      }),
    );
  });

  it('says why it can’t be had', async () => {
    const busy = () => Promise.resolve(new Response('', { status: 429 }));
    await expect(workableFeed(busy)).rejects.toThrow('HTTP 429');
  });
});
