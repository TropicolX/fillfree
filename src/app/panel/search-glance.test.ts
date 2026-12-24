import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { KeptInterviews } from '../../calendars/kept-interviews';
import { JobsRepository } from '../../jobs/jobs-repository';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { RecordsRepository } from '../../tracker/records-repository';
import type { Card } from '../applications/board';
import { glanceOf, readSearch, type Search, searchView } from './search-glance';

/* A made-up deck officer's search, as the side panel's quiet pages show it. */

/** Tuesday 15 December 2026, 10:00, in the device's own time; weeks start on Monday. */
const NOW = new Date(2026, 11, 15, 10).getTime();
const MONDAY = 1;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const card = (id: string, more: Partial<Card> = {}): Card => ({
  id,
  stage: 'applied',
  title: 'Deck Officer',
  company: 'Harbourline',
  day: { sent: true, at: NOW - HOUR },
  came: NOW,
  due: [],
  ...more,
});

const glance = (cards: Card[], goal: number | null = null) =>
  glanceOf({ cards, goal }, NOW, MONDAY, 'en-GB');

describe('the search at a glance', () => {
  it('is nothing with no application, as a first run has no search to show', () => {
    expect(glance([])).toBeUndefined();
    expect(glance([], 10)).toBeUndefined();
  });

  it('says what’s in play and the week against the goal, as the Applications head', () => {
    const lastWeek = { sent: true, at: NOW - 3 * DAY };
    const said = glance(
      [
        card('a'),
        card('b'),
        card('c', { day: lastWeek }),
        card('d', { stage: 'saved', day: { sent: false, at: NOW } }),
      ],
      10,
    );
    expect(said?.line).toBe('3 in play\u00a0· 2 of 10 sent this week');
    expect(said?.week).toEqual({ sent: 2, goal: 10 });
    expect(glance([card('a'), card('b')], 2)?.line).toBe(
      '2 in play\u00a0· Goal met: 2 of 2 sent this week',
    );
  });

  it('has no bar with no goal, and leaves the week out where none was sent', () => {
    expect(glance([card('a')])).toEqual({
      line: '1 in play\u00a0· 1 sent this week',
      counted: { count: 1, words: 'in play' },
      sent: 1,
    });
    const saved = { stage: 'saved' as const, day: { sent: false, at: NOW } };
    expect(glance([card('a', saved), card('b', saved)])).toEqual({
      line: '2 saved',
      counted: { count: 2, words: 'saved' },
      sent: 0,
    });
  });

  it('has the offers where an application is at Offer, as the Applications head leads with them', () => {
    const offer = { stage: 'offer' as const, company: 'Island Lines' };
    expect(glance([card('a', offer), card('b')])?.offers).toEqual({
      count: 1,
      rest: ' from Island Lines.',
      more: 1,
    });
  });

  it('has the soonest interview not yet over, across applications, as Interviews says when', () => {
    const at = (hours: number) => ({ start: NOW + hours * HOUR, end: NOW + (hours + 1) * HOUR });
    const said = glance([
      card('over', { title: 'Cabin Crew', company: 'Harbour Ferries', interviews: [at(-2)] }),
      card('later', { title: 'Fleet Planner', interviews: [at(48)] }),
      card('next', { interviews: [at(24), at(72)] }),
    ]);
    expect(said?.interview).toEqual({
      id: 'next',
      what: 'Deck Officer at Harbourline',
      when: expect.stringMatching(/^Tomorrow\u00a0· Wed\u00a016\u00a0Dec, 10:00/u) as string,
    });
    // One under way is still to come; with no company, the title alone.
    expect(
      glance([card('now', { company: undefined, interviews: [at(-0.5)] })])?.interview,
    ).toMatchObject({
      id: 'now',
      what: 'Deck Officer',
      when: expect.stringMatching(/^Today/u) as string,
    });
    expect(glance([card('over', { interviews: [at(-2)] })])?.interview).toBeUndefined();
  });

  it('has the soonest step due, its words whole, its day as the head says it', () => {
    const step = (id: string, words: string, due: string) => ({ id, words, due, at: 1 });
    const said = glance([
      card('later', { due: [step('s1', 'Follow up about the role', '2026-12-20')] }),
      card('soonest', {
        title: 'Harbour Pilot',
        company: 'Practice Studio',
        due: [step('s2', '  Send references to the harbour master  ', '2026-12-14')],
      }),
    ]);
    expect(said?.step).toEqual({
      id: 'soonest',
      words: 'Send references to the harbour master',
      application: 'Harbour Pilot\u00a0· Practice Studio',
      day: {
        words: expect.stringMatching(/^Overdue since /u) as string,
        overdue: true,
        byToday: true,
      },
    });
    const dayOf = (due: string) => glance([card('a', { due: [step('s1', 'Follow up', due)] })]);
    expect(dayOf('2026-12-15')?.step?.day).toMatchObject({ overdue: false, byToday: true });
    expect(dayOf('2026-12-20')?.step?.day).toEqual({
      words: expect.stringMatching(/^Due /u) as string,
      overdue: false,
      byToday: false,
    });
    expect(glance([card('a')])?.step).toBeUndefined();
  });
});

const opened: AppDb[] = [];
let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => {
  logged.push({ level, message });
});
afterEach(async () => {
  logged = [];
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});
afterAll(restoreLog);

/** A database of its own, with the repositories the side panel reads the search from. */
function kept() {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return {
    records: new RecordsRepository(db),
    jobs: new JobsRepository(db),
    interviews: new KeptInterviews(db),
    settings: new SettingsRepository(db),
  };
}

describe('the search as the side panel reads it', () => {
  it('counts a send and a new goal as they happen, read again as they change', async () => {
    const { records, jobs, interviews, settings } = kept();
    const view = searchView(records, jobs, interviews, settings);
    const stop = view.subscribe(() => undefined);
    const lineNow = () => {
      const search = view.value();
      return typeof search === 'object' ? glanceOf(search, Date.now(), MONDAY)?.line : search;
    };
    await vi.waitFor(() => {
      expect(view.value()).toEqual({ cards: [], goal: null });
    });

    const record = await records.keep({
      address: 'https://careers.harbourline.example/jobs/3',
      title: 'Deck Officer',
      by: 'panel',
    });
    await vi.waitFor(() => {
      expect(lineNow()).toBe('1 saved');
    });
    await records.move(record.id, 'applied');
    await vi.waitFor(() => {
      expect(lineNow()).toBe('1 in play\u00a0· 1 sent this week');
    });
    await settings.set('weeklyGoal', 5);
    await vi.waitFor(() => {
      expect(lineNow()).toBe('1 in play\u00a0· 1 of 5 sent this week');
    });
    stop();
  });

  it('counts the week with no goal where the goal can’t be read, and logs it', async () => {
    const { records, jobs, interviews } = kept();
    const broken = { get: () => Promise.reject(new Error('The settings are locked.')) };
    const search: Search = await readSearch(records, jobs, interviews, broken);
    expect(search).toEqual({ cards: [], goal: null });
    expect(logged).toEqual([
      { level: 'warn', message: 'Side panel: the weekly goal couldn’t be read' },
    ]);
  });
});
