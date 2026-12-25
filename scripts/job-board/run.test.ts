import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Answer } from './ask';
import { run } from './run';

const NOW = Date.parse('2027-03-01T09:00:00Z');
const EMPLOYERS = ['northwind', 'harbour', 'brightwater'].map((name) => ({
  board: 'ashby',
  name,
  company: name,
}));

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
const held = () =>
  JSON.parse(readFileSync(join(folder, 'held.json'), 'utf8')) as Record<
    string,
    { readAt: number; jobs: { job: string }[] }
  >;

describe('a run', () => {
  it('writes what each board holds beside its employers, and says how it went', async () => {
    const said = await run(folder, answering({ northwind: list('1', '2'), harbour: busy }), NOW);

    expect(
      Object.entries(held()).map(([key, { jobs }]) => [key, jobs.map(({ job }) => job)]),
    ).toEqual([['ashby:northwind', ['1', '2']]]);
    expect(said.split('\n')).toEqual([
      '3 employers, 0 left for later: 1 with a board, 1 gone (1 taken out), ' +
        '1 that couldn’t be read (0 kept from before)',
      '2 software jobs',
      '  HTTP 503: 1, such as ashby:harbour',
    ]);
    expect(readdirSync(folder).sort()).toEqual(['employers.json', 'held.json']);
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

  it('leaves a board with no software jobs for a day, and keeps it as it was', async () => {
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
    writeFileSync(join(folder, 'held.json'), '{"ashby:northwind":');
    await expect(run(folder, answering({ northwind: list('1') }), NOW)).rejects.toThrow(
      SyntaxError,
    );
    expect(readFileSync(join(folder, 'held.json'), 'utf8')).toBe('{"ashby:northwind":');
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
    const root = resolve(import.meta.dirname, '../..');
    const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    const [node = '', ...args] = (scripts['jobs:collect'] ?? '').split(' ');
    expect(node).toBe('node');
    const said = execFileSync(process.execPath, [...args, folder], { cwd: root, encoding: 'utf8' });
    expect(said).toContain('0 software jobs');
    expect(held()).toEqual({});
  });
});
