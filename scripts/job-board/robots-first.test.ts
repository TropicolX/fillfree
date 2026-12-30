import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Answer, Ask } from './ask';
import { KEPT_OUT, robotsFirst } from './robots-first';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'robots-first-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2027-03-01T09:00:00Z');

const OPEN = 'User-Agent: *\nDisallow: /messages/\n';
const CLOSED = 'User-Agent: LinkedInBot\nAllow: /\n\nUser-Agent: *\nDisallow: /\n';
const answered = (data: string): Answer => ({ kind: 'answered', data });

const on = (employer: string, path = 'jobs.rss') => `https://${employer}.teamtailor.com/${path}`;

/** Some sites by their robots.txt, each with jobs, and what was asked for on them. */
function sites(robots: Record<string, Answer>) {
  const asked: string[] = [];
  const ask: Ask = (address, what) => {
    asked.push(`${address}${what === undefined ? '' : ` as a ${what}`}`);
    return Promise.resolve(robots[address] ?? answered('jobs'));
  };
  return { ask, asked };
}
const first = (ask: Ask, now = NOW) => robotsFirst(ask, folder, 'robots.json', now);

describe('asking by a site’s robots.txt first', () => {
  it('asks for what it lets a program, and for nothing where it’s closed', async () => {
    const { ask, asked } = sites({
      [on('harbour', 'robots.txt')]: answered(OPEN),
      [on('pilots', 'robots.txt')]: answered(CLOSED),
    });
    const { ask: byRobots } = first(ask);
    const closed = { kind: 'failed', why: KEPT_OUT };
    expect(await byRobots(on('harbour'))).toEqual(answered('jobs'));
    expect(await byRobots(on('harbour', 'messages/1'), 'page')).toEqual(closed);
    expect(await byRobots(on('pilots'))).toEqual(closed);
    expect(asked).toEqual([
      `${on('harbour', 'robots.txt')} as a file`,
      on('harbour'),
      `${on('pilots', 'robots.txt')} as a file`,
    ]);
  });

  it('does so on each board where an employer can close its own site', async () => {
    const domains = ['hire.trakstar.com', 'pinpointhq.com', 'teamtailor.com'];
    for (const domain of domains) {
      const site = `https://pilots.${domain}`;
      const { ask, asked } = sites({ [`${site}/robots.txt`]: answered(CLOSED) });
      expect(await first(ask).ask(`${site}/jobs`)).toEqual({ kind: 'failed', why: KEPT_OUT });
      expect(asked).toEqual([`${site}/robots.txt as a file`]);
    }
  });

  it('asks as it was asked to, and at once on a board where every site’s is the same', async () => {
    const how: unknown[] = [];
    const ask: Ask = (...what) => {
      how.push(what);
      return Promise.resolve(answered(OPEN));
    };
    const { ask: byRobots } = first(ask);
    const all = 'https://boards-api.greenhouse.io/v1/boards/teamtailor.com/jobs';
    await byRobots(all, 'page', { gap: 7 });
    await byRobots(on('harbour'), 'page', { gap: 7 });
    expect(how).toEqual([
      [all, 'page', { gap: 7 }],
      [on('harbour', 'robots.txt'), 'file'],
      [on('harbour'), 'page', { gap: 7 }],
    ]);
  });

  it('reads it once for all that’s asked for meanwhile', async () => {
    const { ask, asked } = sites({ [on('harbour', 'robots.txt')]: answered(OPEN) });
    const { ask: byRobots } = first(ask);
    await Promise.all([byRobots(on('harbour')), byRobots(on('harbour', 'jobs/1'))]);
    expect(asked.filter((what) => what.includes('robots.txt'))).toHaveLength(1);
    expect(asked).toHaveLength(3);
  });

  it('keeps what it said for a month', async () => {
    const { ask, asked } = sites({ [on('pilots', 'robots.txt')]: answered(CLOSED) });
    const run = async (now: number) => {
      asked.length = 0;
      const { ask: byRobots, save } = first(ask, now);
      const came = await byRobots(on('pilots'));
      save();
      return [came, asked.length];
    };
    const closed = { kind: 'failed', why: KEPT_OUT };
    expect(await run(NOW)).toEqual([closed, 1]);
    expect(await run(NOW + 29 * DAY)).toEqual([closed, 0]);
    // From when it was read, not from when it was last used.
    expect(await run(NOW + 30 * DAY)).toEqual([closed, 1]);
  });

  it('closes nothing where there’s none, and asks for nothing where it doesn’t come', async () => {
    const failed: Answer = { kind: 'failed', why: 'HTTP 503' };
    const robots = {
      [on('harbour', 'robots.txt')]: { kind: 'gone' } as const,
      [on('pilots', 'robots.txt')]: failed,
    };
    const { ask, asked } = sites(robots);
    const { ask: byRobots, save } = first(ask);
    expect(await byRobots(on('harbour'))).toEqual(answered('jobs'));
    expect(await byRobots(on('pilots'))).toEqual(failed);
    expect(asked).not.toContain(on('pilots'));
    save();

    asked.length = 0;
    const next = first(ask);
    await next.ask(on('harbour'));
    await next.ask(on('pilots'));
    expect(asked).toEqual([on('harbour'), `${on('pilots', 'robots.txt')} as a file`]);
  });
});
