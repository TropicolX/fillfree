import { describe, expect, it } from 'vitest';
import { QueueItem } from '../../queue/item';
import { clockTime } from '../clock';
import { doneNotice, heldNotice, pauseNotice } from './queue-notices';

/* What the queue tells the person outside the page, over a made-up queue. */

const NOW = new Date(2026, 11, 2, 14, 0).getTime();

const row = (title: string, over: Partial<QueueItem>) =>
  QueueItem.parse({
    id: title,
    createdAt: 1,
    updatedAt: 1,
    address: 'https://careers.northwind.example/jobs/fleet-planner',
    title,
    state: 'waiting',
    ...over,
  });

describe('the queue’s notifications', () => {
  it('tells of a pause that needs the person in its row’s words, and of none ready for their submit', () => {
    expect(pauseNotice(row('Route Analyst', { state: 'paused', why: 'bot-check' }), NOW)).toEqual({
      title: 'Route Analyst',
      message: 'There’s a check on the page only you can do.',
    });
    expect(
      pauseNotice(
        row('Deck Officer', { state: 'paused', why: 'assessment', assessments: ['take-home'] }),
        NOW,
      ),
    ).toEqual({ title: 'Deck Officer', message: 'It has a take-home task, which is yours to do.' });
    expect(
      pauseNotice(row('Dock Scheduler', { state: 'paused', why: 'ready-to-submit' }), NOW),
    ).toBeUndefined();
    // A long title is cut at a word's end, as the side panel's notifications cut theirs.
    const long =
      'Route Analyst, Inland Waterways and Coastal Freight Planning (Night Shift Rotation)';
    expect(pauseNotice(row(long, { state: 'paused', why: 'bot-check' }), NOW)?.title).toBe(
      'Route Analyst, Inland Waterways and Coastal Freight…',
    );
  });

  it('sums the queue up once it’s done: sent, ready to submit, needing the person, and skipped, and why', () => {
    const notice = doneNotice([
      row('Fleet Planner', { state: 'ended', why: 'sent' }),
      row('Tug Master', { state: 'ended', why: 'you-sent' }),
      row('Dock Scheduler', { state: 'paused', why: 'ready-to-submit' }),
      row('Harbour Pilot', { state: 'paused', why: 'daily-cap' }),
      row('Route Analyst', { state: 'paused', why: 'bot-check' }),
      row('Cargo Lead', { state: 'ended', why: 'skipped' }),
      row('Quay Supervisor', { state: 'ended', why: 'refused' }),
    ]);

    expect(notice).toEqual({
      title: 'Your queue is done',
      message:
        '2 sent. 2 are ready for you to submit. 1 needs you. You skipped 1. 1 LinkedIn job skipped: LinkedIn jobs stay hands-on.',
    });
  });

  it('counts one skipped at a site the person didn’t allow with the ones they skipped', () => {
    const notice = doneNotice([
      row('Cargo Lead', { state: 'ended', why: 'skipped' }),
      row('Quay Supervisor', {
        state: 'ended',
        why: 'not-allowed',
        site: 'https://apply.harbourworks.example/form',
      }),
    ]);

    expect(notice?.message).toBe('You skipped 2.');
  });

  it('tells once the queue is held, every free AI’s allowance used up, and when it carries on', () => {
    expect(heldNotice(new Date(2026, 11, 3, 1, 0).getTime())).toEqual({
      title: 'Your queue is waiting',
      message: `Your free AIs have used up today’s allowance. It carries on at ${clockTime(new Date(2026, 11, 3, 1, 0))}.`,
    });
  });

  it('says only what happened, and nothing where it worked on nothing', () => {
    expect(doneNotice([row('Fleet Planner', { state: 'ended', why: 'sent' })])).toEqual({
      title: 'Your queue is done',
      message: '1 sent.',
    });
    expect(doneNotice([])).toBeUndefined();
  });
});
