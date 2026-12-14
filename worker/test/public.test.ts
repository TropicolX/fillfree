import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { handle } from '../src/handle';
import { KEPT_SECONDS } from '../src/public';

/* The running totals, as anyone reads them: what they hold, which days, and kept at the edge. */

const ORIGIN = 'https://totals.example';
const TOTALS = `${ORIGIN}/totals.json`;
const NOW = new Date('2026-12-13T12:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const daysBefore = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

const report = (counts: Record<string, number>) =>
  new Request(`${ORIGIN}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: '0.1.0', browser: 'firefox', os: 'linux', counts }),
  });

const read = async (address = TOTALS) => {
  const response = await handle(new Request(address), env, NOW);
  return { response, body: (await response.json()) as unknown };
};

beforeEach(async () => {
  await env.TOTALS.prepare('DELETE FROM totals').run();
  await caches.default.delete(new Request(TOTALS));
});

describe('the totals', () => {
  it('hold everything added, and each of the last 30 days, as reported by installs', async () => {
    await handle(report({ 'fills started: Lever': 4 }), env, daysBefore(40));
    await handle(report({ 'fills started: Lever': 2 }), env, daysBefore(30));
    await handle(report({ 'fills started: Lever': 1, offers: 1 }), env, daysBefore(29));
    await handle(report({ 'fills started: Lever': 3 }), env, NOW);

    const { response, body } = await read();
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const counted = { reports: 1, 'version: 0.1.0': 1, 'browser: firefox': 1, 'os: linux': 1 };
    expect(body).toEqual({
      as: 'reported by installs',
      total: {
        reports: 4,
        'version: 0.1.0': 4,
        'browser: firefox': 4,
        'os: linux': 4,
        'fills started: Lever': 10,
        offers: 1,
      },
      // 29 days before today is the oldest of the 30; 30 before isn't among them.
      days: {
        '2026-11-14': { ...counted, 'fills started: Lever': 1, offers: 1 },
        '2026-12-13': { ...counted, 'fills started: Lever': 3 },
      },
    });
  });

  it('are empty before any report, and are counts and nothing else', async () => {
    expect((await read()).body).toEqual({ as: 'reported by installs', total: {}, days: {} });

    await caches.default.delete(new Request(TOTALS));
    await handle(report({ 'error E301 on Workday': 2 }), env, NOW);
    const { body } = await read();
    const { as, total, days } = body as {
      as: string;
      total: Record<string, unknown>;
      days: Record<string, Record<string, unknown>>;
    };
    expect(Object.keys(body as object).sort()).toEqual(['as', 'days', 'total']);
    expect(as).toBe('reported by installs');
    const counts = [...Object.values(total), ...Object.values(days).flatMap(Object.values)];
    expect(counts.length).toBeGreaterThan(0);
    for (const n of counts) expect(Number.isInteger(n)).toBe(true);
  });

  it('are kept at the edge for a while, whatever query the address has', async () => {
    await handle(report({ interviews: 1 }), env, NOW);
    const first = await read();
    expect(first.response.headers.get('Cache-Control')).toBe(
      `public, max-age=${String(KEPT_SECONDS)}`,
    );

    // A report after it shows once the kept answer goes, and no query reaches past it before then.
    await handle(report({ interviews: 1 }), env, NOW);
    expect((await read(`${TOTALS}?now=${String(Date.now())}`)).body).toEqual(first.body);
    await caches.default.delete(new Request(TOTALS));
    expect((await read()).body).toMatchObject({ total: { interviews: 2 } });
  });

  it('are read with GET, or HEAD for their headers alone, and nothing else', async () => {
    const head = await handle(new Request(TOTALS, { method: 'HEAD' }), env, NOW);
    expect(head.status).toBe(200);
    expect(head.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(await head.text()).toBe('');

    const posted = await handle(new Request(TOTALS, { method: 'POST', body: '{}' }), env, NOW);
    expect(posted.status).toBe(405);
    expect(posted.headers.get('Allow')).toBe('GET, HEAD');
  });
});
