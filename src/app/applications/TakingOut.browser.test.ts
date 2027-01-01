import { Dexie } from 'dexie';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { JobsRepository } from '../../jobs/jobs-repository';
import { setLogSink } from '../../lib/logger';
import { QueueRepository } from '../../queue/queue-repository';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import { endMotion, withMotion } from '../../ui/browser-test-motion';
import type { Live } from '../live';
import type { Reading } from './application-view';
import { ApplicationsPage } from './ApplicationsPage';
import type { StartAsking } from './BeforeStart';
import { boardView } from './board-view';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';
import { queueView } from './queue-view';

/*
 * A job taken out of the queue before fillfree starts on it, and put back with "Undo" (DESIGN 7,
 * "A job comes out of the queue"), over a database of made-up jobs.
 */

let root: Root | undefined;
let restore: (() => void) | undefined;
const opened: AppDb[] = [];

afterEach(async () => {
  document.documentElement.removeAttribute('style');
  root?.unmount();
  root = undefined;
  restore?.();
  restore = undefined;
  document.body.replaceChildren();
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const fixed = <T>(value: T): Live<T> => ({
  subscribe: () => () => undefined,
  value: () => value,
});
const unused = () => Promise.reject(new Error('Not asked here.'));
const control: QueueControl = {
  on: fixed(false),
  start: () => Promise.resolve(),
  resume: () => undefined,
  stop: () => Promise.resolve(),
  keptAwake: unused,
};
const asking: StartAsking = {
  asks: () => Promise.resolve({ cards: [], asked: [], pieces: [], captures: [] }),
  save: unused,
  keep: unused,
  settle: unused,
};

/**
 * The page over its own database, with `titles` in the queue and `sent` on the board, the queue's ways
 * as `over` has them.
 */
async function show(
  titles: readonly string[],
  over: Partial<QueueActions> = {},
  sent: readonly string[] = [],
  switched = control,
) {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  const queue = new QueueRepository(db);
  const records = new RecordsRepository(db);
  const added = await queue.add(
    titles.map((title, at) => ({
      address: `https://job-boards.greenhouse.io/northwind/jobs/${String(at)}`,
      title,
    })),
  );
  for (const title of sent) await records.addByHand({ title, stage: 'applied', sentAt: 1 });
  const actions: QueueActions = {
    goTo: unused,
    closes: unused,
    skip: unused,
    carryOn: unused,
    allow: unused,
    sent: unused,
    chooseNoAi: unused,
    takeOut: ({ id }) => queue.takeOut(id),
    putBack: (item) => queue.putBack(item),
    ...over,
  };
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  const lined = queueView(queue, new JobsRepository(db), records);
  const board = boardView(records, new JobsRepository(db));
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(ApplicationsPage, {
          queue: lined,
          board,
          application: () => fixed<Reading>(undefined),
          moving: records,
          changes: records,
          control: switched,
          actions,
          asking,
          adding: { add: unused, undo: unused },
        }),
      ),
    );
  });
  await expect.element(way(titles[0] ?? '')).toBeInTheDocument();
  // What the queue asks before it starts is read, so its rows are where they stay.
  await expect
    .element(page.getByRole('region', { name: 'Applying for you' }))
    .toHaveAttribute('aria-busy', 'false');
  return { queue, added };
}

const way = (title: string) => page.getByRole('button', { name: `Remove from queue: ${title}` });
/** Its way shows, and takes a press, once the pointer is on its row. */
const press = async (title: string) => {
  await userEvent.hover(page.getByRole('listitem').filter({ hasText: title }));
  await userEvent.click(way(title));
};
const undo = () => page.getByRole('button', { name: 'Undo' });
/** The section's title, one on its way out too. */
const heading = () =>
  [...document.querySelectorAll('h2')].find((each) => each.textContent === 'Applying for you');
const upNext = () =>
  page
    .getByRole('region', { name: /^Up next/ })
    .getByRole('listitem')
    .elements()
    .map((row) => row.querySelector('p')?.textContent);

describe('taking a job out of the queue', () => {
  it('takes it out at the press, focus on the next, and puts it back where it was with Undo', async () => {
    const { queue } = await show(['Fleet Planner', 'Harbour Pilot', 'Dock Scheduler']);

    await press('Harbour Pilot');

    await expect.element(way('Harbour Pilot')).not.toBeInTheDocument();
    expect(upNext()).toEqual(['Fleet Planner', 'Dock Scheduler']);
    await expect.element(way('Dock Scheduler')).toHaveFocus();
    await expect.element(page.getByText('Removed from your queue.')).toBeVisible();
    expect((await queue.all()).map(({ title }) => title)).toEqual([
      'Fleet Planner',
      'Dock Scheduler',
    ]);

    await userEvent.click(undo());

    await expect.element(way('Harbour Pilot')).toHaveFocus();
    expect(upNext()).toEqual(['Fleet Planner', 'Harbour Pilot', 'Dock Scheduler']);
  });

  it('fades the row out where it was as the ones under it close up over it', async () => {
    await withMotion();
    // Slowed, to read both partway.
    document.documentElement.style.setProperty('--duration-quick', '1200ms');
    document.documentElement.style.setProperty('--duration-base', '2000ms');
    await show(['Fleet Planner', 'Harbour Pilot', 'Dock Scheduler']);
    const row = (title: string) =>
      [...document.querySelectorAll('li')].find((each) => each.textContent.startsWith(title));
    const from = row('Dock Scheduler')?.getBoundingClientRect().top ?? NaN;
    const place = row('Harbour Pilot')?.getBoundingClientRect().top ?? NaN;

    await press('Harbour Pilot');

    await expect.poll(() => row('Harbour Pilot')?.getAttribute('aria-hidden')).toBe('true');
    expect(row('Harbour Pilot')?.getBoundingClientRect().top).toBeCloseTo(place, 0);
    const now = row('Dock Scheduler')?.getBoundingClientRect().top ?? NaN;
    expect(now).toBeGreaterThan(place);
    expect(now).toBeLessThanOrEqual(from);
    await expect.poll(() => row('Harbour Pilot'), { timeout: 4000 }).toBeUndefined();
  });

  it('goes on to the right row while the ones just taken out still fade', async () => {
    await withMotion();
    document.documentElement.style.setProperty('--duration-quick', '30s');
    await show(['Fleet Planner', 'Harbour Pilot', 'Dock Scheduler', 'Deckhand', 'Mate']);
    const focused = (title: string) => expect.element(way(title)).toHaveFocus();

    // One in the middle, then the first of all, then the last.
    await press('Harbour Pilot');
    await focused('Dock Scheduler');
    await press('Fleet Planner');
    await focused('Dock Scheduler');
    await press('Mate');
    await focused('Deckhand');

    // Each still drawn on its way out.
    expect(document.querySelectorAll('li[inert]')).toHaveLength(3);
    await userEvent.click(undo());
    await focused('Mate');
  });

  it('fades the whole section out as its last job goes, the board closing up over it', async () => {
    await withMotion();
    document.documentElement.style.setProperty('--duration-quick', '1200ms');
    await show(['Fleet Planner'], {}, ['Harbour Pilot']);
    await expect.element(page.getByRole('link', { name: /Harbour Pilot/ })).toBeVisible();

    await press('Fleet Planner');

    await expect.poll(() => heading()?.closest('[inert]')?.tagName).toBe('SECTION');
    await expect.poll(heading, { timeout: 4000 }).toBeUndefined();
  });

  it('has the empty board there at once as the last job of all goes, never both or neither', async () => {
    await withMotion();
    document.documentElement.style.setProperty('--duration-quick', '30s');
    document.documentElement.style.setProperty('--duration-base', '30s');
    await show(['Fleet Planner']);

    await press('Fleet Planner');

    await expect.poll(heading).toBeUndefined();
    const board = page.getByRole('region', { name: /^Your applications/ }).element();
    // On its way in from part of the way, so it shows from its first frame.
    expect(Number(getComputedStyle(board).opacity)).toBeGreaterThanOrEqual(0.4);
  });

  it('leaves focus on the one before where it was last, and on the head with none left', async () => {
    await show(['Fleet Planner', 'Harbour Pilot']);

    await press('Harbour Pilot');
    await expect.element(way('Fleet Planner')).toHaveFocus();
    await press('Fleet Planner');

    await expect
      .element(page.getByRole('region', { name: 'Applying for you' }))
      .not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Add an application' })).toHaveFocus();

    await userEvent.click(undo());

    await expect.element(way('Fleet Planner')).toHaveFocus();
  });

  it('offers it only on one not started on, and keeps one that starts as it’s pressed, saying so', async () => {
    const { queue, added } = await show(['Fleet Planner', 'Harbour Pilot', 'Dock Scheduler']);
    const [first, second] = added;
    if (first === undefined || second === undefined) throw new Error('Nothing was added.');
    await queue.start(first.id, { tabId: 41, windowId: 7 }, 5_000);
    await expect.element(way('Fleet Planner')).not.toBeInTheDocument();
    // Sent back to wait, it has been started on all the same.
    await queue.requeue(first.id);
    await expect.poll(upNext).toEqual(['Fleet Planner', 'Harbour Pilot', 'Dock Scheduler']);
    await expect.element(way('Fleet Planner')).not.toBeInTheDocument();

    // It starts in the moment of the press, before the page has read so.
    const pressed = way('Harbour Pilot').element();
    if (!(pressed instanceof HTMLElement)) throw new Error('Not a button.');
    const starting = queue.start(second.id, { tabId: 42, windowId: 7 }, 5_000);
    pressed.click();
    await starting;

    await expect.element(page.getByText('fillfree has already started on that one.')).toBeVisible();
    await expect.element(undo()).not.toBeInTheDocument();
    await expect
      .element(page.getByRole('region', { name: /^Applying now/ }))
      .toMatchTextContent(/Harbour Pilot/);
    await expect.element(way('Dock Scheduler')).toHaveFocus();
  });

  it('says so with its code where it can’t be taken out, or put back, and Undo tries again', async () => {
    restore = setLogSink(() => undefined);
    const broken = () => Promise.reject(new Error('The database is closed.'));
    await show(['Fleet Planner', 'Harbour Pilot'], { takeOut: broken });
    await press('Fleet Planner');
    await expect
      .element(page.getByText(/^fillfree couldn’t take that out of your queue\. Try again\..*E189/))
      .toBeVisible();
    await expect.element(way('Fleet Planner')).toBeInTheDocument();
    root?.unmount();
    document.body.replaceChildren();

    let fails = true;
    const shown: { queue: QueueRepository } = await show(['Fleet Planner', 'Harbour Pilot'], {
      putBack: (item) => (fails ? broken() : shown.queue.putBack(item)),
    });
    await press('Fleet Planner');
    await userEvent.click(undo());
    await expect
      .element(page.getByText(/^fillfree couldn’t put that back in your queue\. Try again\..*E190/))
      .toBeVisible();

    fails = false;
    await userEvent.click(undo());

    await expect.element(way('Fleet Planner')).toHaveFocus();
  });
});

it('has “Stop” where “Start applying” was at the press, never one over the other', async () => {
  await withMotion();
  document.documentElement.style.setProperty('--duration-quick', '30s');
  document.documentElement.style.setProperty('--duration-base', '30s');
  let on = false;
  const listeners = new Set<() => void>();
  const turn = (to: boolean) => () => {
    on = to;
    for (const each of listeners) each();
    return Promise.resolve();
  };
  await show(['Fleet Planner'], {}, [], {
    ...control,
    on: {
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      value: () => on,
    },
    start: turn(true),
    stop: turn(false),
    keptAwake: () => Promise.resolve(true),
  });
  const drawn = () =>
    [...document.querySelectorAll('button')]
      .map((each) => each.textContent)
      .filter((words) => words === 'Stop' || words === 'Start applying');

  await userEvent.click(page.getByRole('button', { name: 'Start applying' }));
  await expect.poll(drawn).toEqual(['Stop']);

  // There, and still, for the next press.
  endMotion();
  await userEvent.click(page.getByRole('button', { name: 'Stop' }));
  await expect.poll(drawn).toEqual(['Start applying']);
});
