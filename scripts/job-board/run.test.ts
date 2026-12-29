import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Answer, Ask } from './ask';
import { readLeads } from './leads';
import { run as runWith } from './run';
import type { Feed } from './workable';
import { readHeld, writeHeld } from './known';

const NOW = Date.parse('2027-03-01T09:00:00Z');
const EMPLOYERS = ['northwind', 'harbour', 'brightwater'].map((name) => ({
  board: 'ashby',
  name,
  company: name,
}));

/** Workable's feed, on a day it can't be had. */
const NO_FEED: Feed = () => Promise.reject(new Error('HTTP 429'));
const run = (to: string, ask: Ask, now: number, feed = NO_FEED) => runWith(to, ask, now, feed);

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
  writeFileSync(join(folder, 'employers.json'), JSON.stringify(EMPLOYERS));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

/** What each employer's board answers. */
const answering = (answers: Record<string, Answer>) => (address: string) => {
  const name = new URL(address).pathname.split('/').at(-1) ?? '';
  return Promise.resolve<Answer>(answers[name] ?? { kind: 'gone' });
};
const list = (...ids: string[]): Answer => ({
  kind: 'answered',
  data: { jobs: ids.map((id) => ({ id, title: 'Software Engineer', location: 'Ystad, Sweden' })) },
});
const busy: Answer = { kind: 'failed', why: 'HTTP 503' };
const held = () => Object.fromEntries(readHeld(folder));

/** Workable's feed with these employers' jobs, each by its ID. */
const feedOf =
  (jobs: Record<string, string>): Feed =>
  () => {
    const parts = Object.entries(jobs).map(
      ([job, company]) =>
        `<job><title><![CDATA[Software Engineer]]></title><referencenumber><![CDATA[${job}]]>` +
        `</referencenumber><company><![CDATA[${company}]]></company>` +
        `<website><![CDATA[${company.split(' ', 1).join('')}.example]]></website></job>`,
    );
    const feed = new Blob([`<source>${parts.join('')}</source>`]).stream();
    return Promise.resolve(feed.pipeThrough(new TextDecoderStream()));
  };

describe('a run', () => {
  it('writes what each board holds beside its employers, and says how it went', async () => {
    const said = await run(folder, answering({ northwind: list('1', '2'), harbour: busy }), NOW);

    expect(
      Object.entries(held()).map(([key, { jobs }]) => [key, jobs.map(({ job }) => job)]),
    ).toEqual([['ashby:northwind', ['1', '2']]]);
    expect(said.split('\n')).toEqual([
      '3 employers, 0 left for later: 1 with a board, 1 gone (1 taken out), ' +
        '1 that couldn’t be read (0 kept from before)',
      'Workable’s feed couldn’t be read: HTTP 429',
      '2 jobs',
      '  HTTP 503: 1, such as ashby:harbour',
    ]);
    expect(readdirSync(folder).sort()).toEqual(['employers.json', 'held', 'robots-boards.json']);
  });

  it('keeps what the last one found where a board can’t be read now', async () => {
    await run(folder, answering({ northwind: list('1'), harbour: list('2') }), NOW);
    const said = await run(folder, answering({ northwind: busy, harbour: list('3') }), NOW + 1000);

    expect(held()).toMatchObject({
      'ashby:northwind': { readAt: NOW, jobs: [{ job: '1' }] },
      'ashby:harbour': { readAt: NOW + 1000, jobs: [{ job: '3' }] },
    });
    expect(said).toContain('1 that couldn’t be read (1 kept from before)');
  });

  it('reads no board on a site whose robots.txt keeps programs out, and remembers that', async () => {
    const employer = { board: 'teamtailor', name: 'harbour', company: 'Harbour' };
    writeFileSync(join(folder, 'employers.json'), JSON.stringify([employer]));
    const asked: string[] = [];
    const ask: Ask = (address) => {
      asked.push(address);
      return Promise.resolve<Answer>({ kind: 'answered', data: 'User-agent: *\nDisallow: /' });
    };
    const said = await run(folder, ask, NOW);
    expect(said).toContain('its robots.txt keeps programs out: 1, such as teamtailor:harbour');
    expect(asked).toEqual(['https://harbour.teamtailor.com/robots.txt']);
    asked.length = 0;
    await run(folder, ask, NOW + 1000);
    expect(asked).toEqual([]);
  });

  it('takes out the employers whose boards are gone, for the next one', async () => {
    const said = await run(folder, answering({ northwind: list('1'), harbour: busy }), NOW);

    const left = JSON.parse(readFileSync(join(folder, 'employers.json'), 'utf8')) as unknown;
    expect(left).toEqual(EMPLOYERS.slice(0, 2));
    expect(said).toContain('1 gone (1 taken out)');
  });

  it('keeps one whose board was there for a month, where only the board’s name is known', async () => {
    const known = { board: 'ashby', name: 'northwind' };
    const at = join(folder, 'employers.json');
    writeFileSync(at, JSON.stringify([known]));
    const month = 30 * 24 * 60 * 60 * 1000;

    await run(folder, answering({ northwind: list('1') }), NOW);
    const said = await run(folder, answering({}), NOW + 1000);
    expect(said).toContain('1 gone (0 taken out)');
    await run(folder, answering({}), NOW + month);
    expect(JSON.parse(readFileSync(at, 'utf8'))).toEqual([{ ...known, goneSince: NOW + 1000 }]);
    await run(folder, answering({}), NOW + 1001 + month);
    expect(JSON.parse(readFileSync(at, 'utf8'))).toEqual([]);
  });

  it('keeps what an employer’s page calls it with the employers', async () => {
    const at = join(folder, 'employers.json');
    writeFileSync(at, JSON.stringify([{ board: 'ashby', name: 'northwind' }]));
    const boards = answering({ northwind: list('1') });
    const titled: Answer = { kind: 'answered', data: '<title>Northwind Freight Jobs</title>' };
    await run(
      folder,
      (address, what) => (what === 'page' ? Promise.resolve(titled) : boards(address)),
      NOW,
    );
    expect(JSON.parse(readFileSync(at, 'utf8'))).toEqual([
      { board: 'ashby', name: 'northwind', company: 'Northwind Freight' },
    ]);
  });

  it('asks no board until Workable’s feed is here, or can’t be had', async () => {
    for (const comes of [true, false]) {
      const asked: string[] = [];
      let settle: () => void = () => undefined;
      const feed: Feed = () =>
        new Promise((resolve, reject) => {
          settle = () => {
            if (comes) feedOf({})().then(resolve, reject);
            else reject(new Error('HTTP 503'));
          };
        });
      const running = run(
        folder,
        (address) => {
          asked.push(address);
          return Promise.resolve(busy);
        },
        NOW,
        feed,
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(asked).toEqual([]);
      settle();
      await running;
      expect(asked).toHaveLength(3);
    }
  });

  it('takes Workable’s employers from its feed, and asks the boards of the rest', async () => {
    const at = join(folder, 'employers.json');
    const onWorkable = (name: string) => ({ board: 'workable', name });
    writeFileSync(at, JSON.stringify([onWorkable('northwind'), onWorkable('harbour')]));
    const asked: string[] = [];
    const boards: Ask = (address, what) => {
      asked.push(address.replace('https://apply.workable.com', ''));
      const name = address.endsWith('AAA1') ? 'northwind' : 'brightwater';
      const from = `https://apply.workable.com/${name}/j/1`;
      const answer = what === 'lead' ? { data: '', from } : { data: { jobs: [] } };
      return Promise.resolve({ kind: 'answered', ...answer });
    };

    const both = feedOf({ AAA1: 'Northwind Freight', BBB1: 'Brightwater' });
    expect(await run(folder, boards, NOW, both)).toContain(
      '2 in Workable’s feed, 1 of them new\n2 jobs',
    );
    expect(asked).toEqual(['/j/AAA1', '/j/BBB1', '/api/v1/widget/accounts/harbour?details=true']);
    expect(JSON.parse(readFileSync(at, 'utf8'))).toEqual([
      { ...onWorkable('northwind'), company: 'Northwind Freight' },
      onWorkable('harbour'),
      { ...onWorkable('brightwater'), company: 'Brightwater' },
    ]);
    expect([...readLeads(folder)]).toEqual([
      ['workable:northwind', { site: 'https://northwind.example/' }],
      ['workable:brightwater', { site: 'https://brightwater.example/' }],
    ]);
    const jobOf = (job: string, foundAt: number): unknown[] => [
      expect.objectContaining({ job, foundAt }),
    ];
    expect(held()).toEqual({
      'workable:harbour': { readAt: NOW, jobs: [] },
      'workable:northwind': { readAt: NOW, jobs: jobOf('AAA1', NOW) },
      'workable:brightwater': { readAt: NOW, jobs: jobOf('BBB1', NOW) },
    });

    // One no longer in it may only have left it, so its own board is asked.
    asked.length = 0;
    expect(await run(folder, boards, NOW + 1000, feedOf({ AAA1: 'Northwind Freight' }))).toContain(
      '3 employers, 1 left for later: 1 with a board',
    );
    expect(asked).toEqual(['/api/v1/widget/accounts/brightwater?details=true']);
    expect(held()).toMatchObject({
      'workable:northwind': { readAt: NOW + 1000, jobs: jobOf('AAA1', NOW) },
      'workable:brightwater': { readAt: NOW + 1000, jobs: [] },
    });
  });

  it('keeps the websites that postings name, and the feed’s where it has the employer', async () => {
    const employers = [
      { board: 'ashby', name: 'harbour', company: 'Harbour Ferries' },
      { board: 'workable', name: 'northwind', company: 'Northwind Freight' },
      { board: 'workable', name: 'tidewater', company: 'Tidewater Nets' },
    ];
    writeFileSync(join(folder, 'employers.json'), JSON.stringify(employers));
    const diver = { title: 'Diver', location: 'Ystad, Sweden' };
    const ashbys = { ...diver, id: '1', descriptionHtml: '<p>We are at www.harbour.example</p>' };
    const workables = {
      ...diver,
      shortcode: '1',
      description: '<p>We are at tidewater.example</p>',
    };
    const boards: Ask = (address, what) => {
      const jobs = [address.includes('ashby') ? ashbys : workables];
      const from = 'https://apply.workable.com/northwind/j/1';
      const answer = what === 'lead' ? { data: '', from } : { data: { jobs } };
      return Promise.resolve({ kind: 'answered', ...answer });
    };
    await run(folder, boards, NOW, feedOf({ AAA1: 'Northwind Freight' }));
    expect([...readLeads(folder)]).toEqual([
      ['ashby:harbour', { site: 'https://www.harbour.example/' }],
      ['workable:tidewater', { site: 'https://tidewater.example/' }],
      ['workable:northwind', { site: 'https://northwind.example/' }],
    ]);

    // Without the feed its employers' boards are all asked, and what it gave of one stays.
    ashbys.descriptionHtml = '<p>We are at harbourferries.example</p>';
    workables.description = '<p>We are at www.northwind.example and www.tidewater.example</p>';
    await run(folder, boards, NOW + 24 * 60 * 60 * 1000);
    expect(Object.fromEntries(readLeads(folder))).toMatchObject({
      'ashby:harbour': { site: 'https://harbourferries.example/' },
      'workable:northwind': { site: 'https://northwind.example/' },
    });
  });

  it('asks the other boards while it finds whose jobs are in the feed', async () => {
    let boardAsked = (): void => undefined;
    const board = new Promise<void>((resolve) => {
      boardAsked = resolve;
    });
    const ask: Ask = async (address, what) => {
      if (what !== 'lead') {
        boardAsked();
        return list('1');
      }
      await board;
      return { kind: 'answered', data: '', from: 'https://apply.workable.com/kelpline/j/AAA1' };
    };
    const said = await run(folder, ask, NOW, feedOf({ AAA1: 'Kelpline' }));
    expect(said).toContain('1 in Workable’s feed, 1 of them new\n4 jobs');
  });

  it('leaves a board with no jobs for a day, and keeps it as it was', async () => {
    await run(
      folder,
      answering({ northwind: list('1'), harbour: list(), brightwater: list() }),
      NOW,
    );
    const later = NOW + 4 * 60 * 60 * 1000;
    const said = await run(folder, answering({ northwind: list('2') }), later);

    expect(said).toContain('3 employers, 2 left for later: 1 with a board, 0 gone');
    expect(held()).toMatchObject({
      'ashby:northwind': { readAt: later, jobs: [{ job: '2' }] },
      'ashby:harbour': { readAt: NOW, jobs: [] },
      'ashby:brightwater': { readAt: NOW, jobs: [] },
    });
    expect(JSON.parse(readFileSync(join(folder, 'employers.json'), 'utf8'))).toEqual(EMPLOYERS);
  });

  it('reads a board again that was empty when only software jobs were kept', async () => {
    const [last, first] = [Date.parse('2026-12-28T17:23:59Z'), Date.parse('2026-12-28T17:24:00Z')];
    const job = {
      job: '1',
      title: 'Purser',
      places: [],
      countries: [],
      regions: [],
      remote: false,
    };
    writeHeld(
      folder,
      new Map([
        ['ashby:northwind', { readAt: last, jobs: [] }],
        ['ashby:harbour', { readAt: first, jobs: [] }],
        ['ashby:brightwater', { readAt: last, jobs: [job] }],
      ]),
    );
    const boards = answering({ northwind: list('2'), harbour: list('3'), brightwater: busy });
    const said = await run(folder, boards, first + 1000);
    expect(said).toContain('3 employers, 1 left for later: 2 with a board');
    expect(held()).toMatchObject({
      'ashby:northwind': { readAt: first + 1000, jobs: [{ job: '2' }] },
      'ashby:harbour': { readAt: first, jobs: [] },
      'ashby:brightwater': { readAt: last, jobs: [{ job: '1' }] },
    });
  });

  it('keeps one for a month where that’s gone, as its board was there', async () => {
    const before = Date.parse('2026-12-28T14:00:00Z');
    writeHeld(folder, new Map([['ashby:northwind', { readAt: before, jobs: [] }]]));
    const known = { board: 'ashby', name: 'northwind' };
    const at = join(folder, 'employers.json');
    writeFileSync(at, JSON.stringify([known]));
    await run(folder, answering({}), before + 1000);
    expect(JSON.parse(readFileSync(at, 'utf8'))).toEqual([{ ...known, goneSince: before + 1000 }]);
  });

  it('lets go of the jobs of an employer that isn’t in its list any more', async () => {
    await run(folder, answering({ northwind: list('1'), harbour: list('2') }), NOW);
    writeFileSync(join(folder, 'employers.json'), JSON.stringify(EMPLOYERS.slice(0, 1)));
    await run(folder, answering({ northwind: list('1') }), NOW + 1000);
    expect(Object.keys(held())).toEqual(['ashby:northwind']);
  });

  it('stops where there’s no list of employers, and leaves what’s held as it is', async () => {
    await run(folder, answering({ northwind: list('1') }), NOW);
    rmSync(join(folder, 'employers.json'));
    await expect(run(folder, answering({}), NOW)).rejects.toThrow('No employers.json');
    expect(Object.keys(held())).toEqual(['ashby:northwind']);
  });

  it('stops where the last one’s file can’t be read, and leaves it as it is', async () => {
    writeHeld(folder, new Map());
    const file = join(folder, 'held', '7.json');
    writeFileSync(file, '{"ashby:northwind":');
    await expect(run(folder, answering({ northwind: list('1') }), NOW)).rejects.toThrow(
      SyntaxError,
    );
    expect(readFileSync(file, 'utf8')).toBe('{"ashby:northwind":');
  });

  it('stops where an employer isn’t one it can read', async () => {
    const employers = [{ board: 'workday', name: 'northwind', company: 'Northwind Freight' }];
    writeFileSync(join(folder, 'employers.json'), JSON.stringify(employers));
    await expect(run(folder, answering({}), NOW)).rejects.toThrow('board');
    expect(readdirSync(folder)).toEqual(['employers.json']);
  });
});

describe('pnpm jobs:collect', () => {
  // Everything it imports from the extension has to load in Node as it is, with no bundler.
  it('runs in Node alone', () => {
    writeFileSync(join(folder, 'employers.json'), '[]');
    // What's wrong with one of its two sources doesn't stop the other.
    writeFileSync(join(folder, 'himalayas.json'), '{');
    const root = resolve(import.meta.dirname, '../..');
    const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    const [node = '', ...args] = (scripts['jobs:collect'] ?? '').split(' ');
    // With no network, so nobody is asked for anything: whatever would be isn't there.
    const nowhere = 'globalThis.fetch = () => Promise.resolve(new Response(null, { status: 404 }))';
    args.unshift('--import', `data:text/javascript,${encodeURIComponent(nowhere)}`);
    expect(node).toBe('node');
    const said = execFileSync(process.execPath, [...args, folder], { cwd: root, encoding: 'utf8' });
    expect(said).toContain('Workable’s feed couldn’t be read: HTTP 404\n0 jobs');
    expect(said).toContain('Himalayas’ jobs are as they were: SyntaxError');
    expect(held()).toEqual({});
  });
});
