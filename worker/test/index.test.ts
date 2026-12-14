import { env } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { fold } from '../src/fold';
import { handle, MOST_BYTES } from '../src/handle';
import * as entry from '../src/index';

/* The Worker in the Workers runtime, over a local D1 database: what it adds, refuses and keeps. */

const ADDRESS = 'https://totals.example/report';
const DAY = new Date('2026-12-13T23:59:59Z');

const REPORT = {
  version: '0.1.0',
  browser: 'edge',
  os: 'win',
  counts: { 'fills started: Greenhouse': 2, 'fields filled: Greenhouse': 30, 'error E301': 1 },
};

const sent = (body: string, headers: Record<string, string> = {}) =>
  new Request(ADDRESS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body,
  });

/** Every row of every table the Worker can write, by table. */
async function everything(): Promise<Record<string, unknown[]>> {
  const { results: tables } = await env.TOTALS.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  ).all<{ name: string }>();
  const rows: Record<string, unknown[]> = {};
  for (const { name } of tables) {
    rows[name] = (await env.TOTALS.prepare(`SELECT * FROM "${name}"`).all()).results;
  }
  return rows;
}

/** The totals, by day and name. */
async function totals(): Promise<Record<string, Record<string, number>>> {
  const { results } = await env.TOTALS.prepare('SELECT day, name, n FROM totals').all<{
    day: string;
    name: string;
    n: number;
  }>();
  const byDay: Record<string, Record<string, number>> = {};
  for (const { day, name, n } of results) (byDay[day] ??= {})[name] = n;
  return byDay;
}

beforeEach(async () => {
  await env.TOTALS.batch(
    ['totals', 'running', 'folded'].map((table) => env.TOTALS.prepare(`DELETE FROM ${table}`)),
  );
});

describe('a report', () => {
  it('adds its counts to its day’s totals, with one under reports and its version, browser and OS', async () => {
    const response = await handle(sent(JSON.stringify(REPORT)), env, DAY);
    expect(response.status).toBe(204);
    expect(await totals()).toEqual({
      '2026-12-13': {
        reports: 1,
        'version: 0.1.0': 1,
        'browser: edge': 1,
        'os: win': 1,
        'fills started: Greenhouse': 2,
        'fields filled: Greenhouse': 30,
        'error E301': 1,
      },
    });

    // A second adds to the first; one a second later is the next day's, in UTC.
    await handle(sent(JSON.stringify(REPORT)), env, DAY);
    await handle(sent(JSON.stringify(REPORT)), env, new Date(DAY.getTime() + 1_000));
    const after = await totals();
    expect(after['2026-12-13']).toMatchObject({ reports: 2, 'fields filled: Greenhouse': 60 });
    expect(after['2026-12-14']).toMatchObject({ reports: 1, 'fields filled: Greenhouse': 30 });
  });

  it('counts a version that isn’t a release as other, so made-up ones add no names', async () => {
    for (const version of ['9999.1.1', '9999.1.2', '0.1.1']) {
      expect((await handle(sent(JSON.stringify({ ...REPORT, version })), env, DAY)).status).toBe(
        204,
      );
    }
    const names = Object.keys((await totals())['2026-12-13'] ?? {});
    expect(names.filter((name) => name.startsWith('version: '))).toEqual(['version: other']);
    expect((await totals())['2026-12-13']).toMatchObject({ 'version: other': 3, reports: 3 });
  });

  it('keeps its counts and drops a name the Worker doesn’t take', async () => {
    const counts = { ...REPORT.counts, 'fills started: Teamtailor': 3 };
    expect((await handle(sent(JSON.stringify({ ...REPORT, counts })), env, DAY)).status).toBe(204);
    expect(Object.keys((await totals())['2026-12-13'] ?? {})).not.toContain(
      'fills started: Teamtailor',
    );
  });

  it.each([
    ['isn’t JSON', sent('{"version": "1.4.0",'), 400],
    ['is refused', sent(JSON.stringify({ ...REPORT, counts: { 'error E301': 1_001 } })), 400],
    ['has a field it shouldn’t', sent(JSON.stringify({ ...REPORT, page: 'careers' })), 400],
    // A report as good as any other, past the size with spaces after it.
    ['is too large', sent(JSON.stringify(REPORT).padEnd(MOST_BYTES + 1)), 413],
    [
      'isn’t sent as JSON',
      new Request(ADDRESS, { method: 'POST', body: JSON.stringify(REPORT) }),
      415,
    ],
  ])('adds nothing, and says why, when it %s', async (_, request, status) => {
    const response = await handle(request, env, DAY);
    expect(response.status).toBe(status);
    expect(await response.text()).not.toBe('');
    expect(await totals()).toEqual({});
  });

  it('is taken at the size it may be', async () => {
    const response = await handle(sent(JSON.stringify(REPORT).padEnd(MOST_BYTES)), env, DAY);
    expect(response.status).toBe(204);
    expect((await totals())['2026-12-13']).toMatchObject({ reports: 1 });
  });

  it('leaves nothing of itself or of who sent it: totals are all that’s stored', async () => {
    const from = '203.0.113.7';
    const body = JSON.stringify(REPORT);
    await handle(
      sent(body, {
        'CF-Connecting-IP': from,
        'X-Forwarded-For': from,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/143.0',
      }),
      env,
      DAY,
    );
    // Folded into the running totals too, as the next day's run does.
    await fold(env.TOTALS, new Date(DAY.getTime() + 1000));
    const stored = await everything();
    // The migrations' own record of what ran, the totals by day, the running totals, and the
    // last day folded into them.
    expect(Object.keys(stored).sort()).toEqual(['d1_migrations', 'folded', 'running', 'totals']);
    const columns = {
      totals: ['day', 'n', 'name'],
      running: ['n', 'name'],
      folded: ['id', 'through'],
    };
    for (const [table, names] of Object.entries(columns)) {
      expect(stored[table]?.length).toBeGreaterThan(0);
      for (const row of stored[table] ?? [])
        expect(Object.keys(row as object).sort()).toEqual(names);
    }
    const all = JSON.stringify(stored);
    for (const trace of [from, body, 'Mozilla', 'Edg/143.0']) expect(all).not.toContain(trace);
  });
});

describe('the address', () => {
  it('lets the extension’s pages send a report from any origin', async () => {
    const asked = await exports.default.fetch(
      new Request(ADDRESS, {
        method: 'OPTIONS',
        headers: {
          Origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type',
        },
      }),
    );
    expect(asked.status).toBe(204);
    expect(Object.fromEntries(asked.headers)).toMatchObject({
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST',
      'access-control-allow-headers': 'Content-Type',
    });

    const response = await exports.default.fetch(sent(JSON.stringify(REPORT)));
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(Object.values(await totals())).toHaveLength(1);
  });

  it('takes a report only with POST, and answers nothing else', async () => {
    const got = await exports.default.fetch(ADDRESS);
    expect(got.status).toBe(405);
    expect(got.headers.get('Allow')).toBe('POST, OPTIONS');
    expect((await exports.default.fetch('https://totals.example/index.html')).status).toBe(404);
    expect((await exports.default.fetch('https://totals.example/reports')).status).toBe(404);
  });
});

describe('the entry', () => {
  it('exports the handler alone, as the runtime starts only with handlers', () => {
    expect(Object.keys(entry)).toEqual(['default']);
  });
});
