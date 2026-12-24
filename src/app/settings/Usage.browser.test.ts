import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Connection } from '../../ai/connection';
import { expectReportIt } from '../../errors/report-it.fixture';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import {
  KEEP_MS,
  type ApplicationUsage,
  type ConnectionUsage,
  type UsageEntry,
} from '../../ai/usage-log';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { requestsWords, taskWords, Usage, whenWords } from './Usage';

/* Settings' "Usage" on its own, with a stand-in for the log and for the person's connections. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const connection = (id: string, kind: Connection['kind'], model: string): Connection => ({
  id,
  kind,
  model,
  capabilities: DEFAULT_CAPABILITIES[kind],
});

/** 30 November 2026, 9:41 in the morning, wherever the test runs. */
const NOW = new Date(2026, 10, 30, 9, 41).getTime();
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

let seq = 0;
const request = (
  ago: number,
  connectionId: string,
  kind: UsageEntry['kind'],
  task: string,
  outcome: UsageEntry['outcome'] = 'ok',
): UsageEntry => ({
  seq: (seq += 1),
  at: NOW - ago,
  connectionId,
  kind,
  model: outcome === 'ok' ? 'model-fixture' : '',
  task,
  inputTokens: 900,
  outputTokens: 120,
  outcome,
});

const total = (
  connectionId: string,
  kind: UsageEntry['kind'],
  requests: number,
  failures: ConnectionUsage['failures'] = {},
): ConnectionUsage => ({
  connectionId,
  kind,
  requests,
  inputTokens: 0,
  outputTokens: 0,
  failures,
});

/**
 * The section over a log that answers with `totals` and `recent` (or can't be read), and the
 * connections there are now. `asked` holds since when the totals and the latest were asked for.
 */
function show(
  recent: UsageEntry[] | 'unreadable',
  totals: ConnectionUsage[] = [],
  connected: Connection[] = [],
  applications: ApplicationUsage[] = [],
): { asked: { totals: number[]; latest: number[] } } {
  const asked = { totals: [] as number[], latest: [] as number[] };
  const usage = {
    applications: () => Promise.resolve(applications),
    summary: (since: number) => {
      asked.totals.push(since);
      return Promise.resolve(totals);
    },
    recent: (since: number) => {
      asked.latest.push(since);
      return recent === 'unreadable'
        ? Promise.reject(new Error('IndexedDB closed'))
        : Promise.resolve(recent);
    },
  };
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(Usage, {
        usage,
        connections: { list: () => Promise.resolve(connected) },
        now: () => NOW,
        locale: 'en-US',
      }),
    );
  });
  return { asked };
}

const section = () => page.getByRole('region', { name: 'Usage' });
const totalsOf = () => section().getByRole('list', { name: 'Requests to each AI' });
const latest = () => section().getByRole('list', { name: 'Latest requests' }).getByRole('listitem');
const textsOf = (rows: ReturnType<typeof latest>) =>
  rows.all().map((row) => row.element().textContent);

describe('settings’ “Usage”', () => {
  it('says how many requests each AI got in the 90 days the log keeps, and how many didn’t go through', async () => {
    const { asked } = show(
      [request(MINUTE, 'gemini', 'gemini', 'fill resume gaps')],
      [
        total('gemini', 'gemini', 6, { 'rate-limit': 1, quota: 1 }),
        total('openrouter-free', 'openrouter', 1),
        total('openai-gone', 'openai', 4, { auth: 4 }),
      ],
      [
        connection('gemini', 'gemini', 'gemini-fixture'),
        connection('openrouter-free', 'openrouter', 'heron/lark-70b:free'),
      ],
    );
    await expect.element(totalsOf()).toBeVisible();
    // One that's gone is named by what it was.
    expect(textsOf(totalsOf().getByRole('listitem'))).toEqual([
      'Your Gemini key6 requests, 2 didn’t go through',
      'Free AI with OpenRouter1 request',
      'Your OpenAI key, removed4 requests, 4 didn’t go through',
    ]);
    // Both from the same 90 days ago: a request the log hasn't cleared out yet is in neither.
    expect(asked).toEqual({ totals: [NOW - KEEP_MS], latest: [NOW - KEEP_MS] });
  });

  it('says how many requests each application took, by its title, the one worked on last first', async () => {
    show(
      [request(MINUTE, 'gemini', 'gemini', 'apply')],
      [total('gemini', 'gemini', 10)],
      [connection('gemini', 'gemini', 'gemini-fixture')],
      [
        {
          address: 'https://job-boards.greenhouse.io/northwind/jobs/4417702',
          title: 'Fleet Planner at Northwind',
          requests: 9,
          last: NOW - MINUTE,
        },
        {
          address: 'https://careers.harbour.example/apply',
          title: '',
          requests: 1,
          last: NOW - DAY,
        },
      ],
    );
    const each = section().getByRole('list', { name: 'Applications fillfree worked on' });
    await expect.element(each).toBeVisible();
    // One with no title is named by its site.
    expect(textsOf(each.getByRole('listitem'))).toEqual([
      'Fleet Planner at Northwind9 requests',
      'careers.harbour.example1 request',
    ]);
    expect(textsOf(latest())).toEqual([expect.stringContaining('Worked on an application')]);
  });

  it('lists no applications where the agent asked for none', async () => {
    show([request(MINUTE, 'gemini', 'gemini', 'fill resume gaps')], [total('gemini', 'gemini', 1)]);
    await expect.element(totalsOf()).toBeVisible();
    expect(
      section().getByRole('list', { name: 'Applications fillfree worked on' }).elements(),
    ).toEqual([]);
  });

  it('lists the latest requests: when, what each was for, which AI, and how it went', async () => {
    show(
      [
        request(5 * MINUTE, 'gemini', 'gemini', 'write what they want next'),
        request(6 * MINUTE, 'gemini', 'gemini', 'write what they want next', 'rate-limit'),
        request(DAY + 4 * MINUTE, 'openrouter-free', 'openrouter', 'fill resume gaps', 'quota'),
        request(3 * DAY, 'openai-gone', 'openai', 'tailor resume', 'auth'),
      ],
      [total('gemini', 'gemini', 2), total('openrouter-free', 'openrouter', 1)],
      [
        connection('gemini', 'gemini', 'gemini-fixture'),
        connection('openrouter-free', 'openrouter', 'heron/lark-70b:free'),
      ],
    );
    await expect.element(latest().first()).toBeVisible();
    // Today's by its time; an earlier day's by its date too. A task with no words of its own
    // yet is shown as the log names it.
    expect(textsOf(latest())).toEqual([
      '9:36\u00a0AMWrote what you’re looking for nextYour Gemini key\u00a0· Answered',
      '9:35\u00a0AMWrote what you’re looking for nextYour Gemini key\u00a0· Too many requests just then',
      'Nov\u00a029, 9:37\u00a0AMFilled in what your resume left unclearFree AI with OpenRouter\u00a0· Out of allowance',
      'Nov\u00a027, 9:41\u00a0AMTailor resumeYour OpenAI key, removed\u00a0· The key or sign-in was refused',
    ]);
    // No "Show all" for a list that's all there.
    expect(section().getByRole('button').all()).toHaveLength(0);
  });

  it('shows the latest 8, and the rest with “Show all”, which stays put under the keyboard', async () => {
    const twelve = Array.from({ length: 12 }, (_, index) =>
      request((index + 1) * MINUTE, 'gemini', 'gemini', 'fill resume gaps'),
    );
    show(twelve, [total('gemini', 'gemini', 12)], [connection('gemini', 'gemini', 'g')]);
    await expect.element(latest().first()).toBeVisible();
    expect(latest().all()).toHaveLength(8);
    const more = section().getByRole('button', { name: 'Show all 12' });
    more.element().focus();
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => latest().all().length).toBe(12);
    // The same button, still focused, now takes them away again.
    const fewer = section().getByRole('button', { name: 'Show fewer' });
    await expect.element(fewer).toHaveFocus();
    expect(section().getByText('These are the latest', { exact: false }).all()).toHaveLength(0);
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => latest().all().length).toBe(8);
    await expect.element(section().getByRole('button', { name: 'Show all 12' })).toHaveFocus();
  });

  it('says so when the log keeps more requests than it lists', async () => {
    const fifty = Array.from({ length: 50 }, (_, index) =>
      request((index + 1) * MINUTE, 'gemini', 'gemini', 'fill resume gaps'),
    );
    show(fifty, [total('gemini', 'gemini', 213)], [connection('gemini', 'gemini', 'g')]);
    await expect.element(latest().first()).toBeVisible();
    // Not "Show all": these aren't all of them.
    await userEvent.click(section().getByRole('button', { name: 'Show the latest 50' }));
    await expect.poll(() => latest().all().length).toBe(50);
    await expect.element(section().getByText('These are the latest 50 of 213.')).toBeVisible();
  });

  it('isn’t there with no AI and nothing asked of one', async () => {
    const { asked } = show([]);
    await expect.poll(() => asked.latest).toHaveLength(1);
    // Read, and drawn with what it read.
    await new Promise((drawn) => setTimeout(drawn, 50));
    await expect.element(section()).not.toBeInTheDocument();
  });

  it('is there with no AI now, where one was asked for something before', async () => {
    show([request(DAY, 'gemini-gone', 'gemini', 'fill resume gaps')]);
    await expect.element(latest().first()).toBeVisible();
  });

  it('with nothing asked yet, says where it will be listed', async () => {
    show([], [], [connection('gemini', 'gemini', 'g')]);
    await expect
      .element(
        section().getByText(
          'Nothing yet. Each time fillfree asks your AI for something, it’s listed here.',
        ),
      )
      .toBeVisible();
    expect(section().getByRole('list').all()).toHaveLength(0);
  });

  it('says when it couldn’t read the list, not that there’s nothing in it', async () => {
    show('unreadable');
    await expect
      .element(
        section().getByText('fillfree couldn’t read the list. Reload the page to try again.'),
      )
      .toBeVisible();
    await expectReportIt('E113', 'settings');
    expect(section().getByText('Nothing yet', { exact: false }).all()).toHaveLength(0);
  });

  it('says none of what was sent is in the list', async () => {
    show([], [], [connection('gemini', 'gemini', 'g')]);
    await expect
      .element(
        section().getByText(
          'What fillfree asked your AI to do in the last 90 days. The list is kept on this computer, and none of what was sent is in it.',
        ),
      )
      .toBeVisible();
  });

  it('words a count, a task and a time', () => {
    expect(requestsWords(1)).toBe('1 request');
    expect(requestsWords(14)).toBe('14 requests');
    expect(taskWords('fill resume gaps')).toBe('Filled in what your resume left unclear');
    expect(taskWords('apply')).toBe('Worked on an application');
    expect(taskWords('write a cover letter')).toBe('Write a cover letter');
    expect(whenWords(NOW - 2 * MINUTE, NOW, 'en-US')).toBe('9:39\u00a0AM');
    expect(whenWords(NOW - 10 * 60 * MINUTE, NOW, 'en-US')).toBe('Nov\u00a029, 11:41\u00a0PM');
  });
});
