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
import { setLogSink, type LogLevel } from '../../lib/logger';
import { QueueRepository } from '../../queue/queue-repository';
import { AppDb } from '../../storage/db';
import { deleteApplication, putBackApplication } from '../../tracker/delete-application';
import { RecordsRepository } from '../../tracker/records-repository';
import type { Live } from '../live';
import { ApplicationsPage, STARTED_IN_QUEUE, type Deleting } from './ApplicationsPage';
import { applicationView } from './application-view';
import type { StartAsking } from './BeforeStart';
import { boardView } from './board-view';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';
import { queueView } from './queue-view';

/* "Delete application" on an application's page, over a database of made-up applications. */

let root: Root | undefined;
let restore: (() => void) | undefined;
const opened: AppDb[] = [];

afterEach(async () => {
  root?.unmount();
  root = undefined;
  restore?.();
  restore = undefined;
  document.body.replaceChildren();
  location.hash = '';
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const fixed = <T>(value: T): Live<T> => ({
  subscribe: () => () => undefined,
  value: () => value,
});

/** None of the queue's ways is pressed here. */
const unused = () => Promise.reject(new Error('Not asked here.'));
const control: QueueControl = {
  on: fixed(false),
  start: () => Promise.resolve(),
  resume: () => undefined,
  stop: () => Promise.resolve(),
  keptAwake: unused,
};
const actions: QueueActions = {
  goTo: unused,
  closes: unused,
  skip: unused,
  carryOn: unused,
  allow: unused,
  sent: unused,
  chooseNoAi: unused,
  takeOut: unused,
  putBack: unused,
};
const nothing = { cards: [], asked: [], pieces: [], captures: [] };
const asking: StartAsking = {
  asks: () => Promise.resolve(nothing),
  save: unused,
  keep: unused,
  settle: unused,
};

const PAGE = 'https://jobs.lever.co/brightwater/1/apply';

/**
 * The Applications page over its own database, opened at Harbour Pilot's own page: with Fleet
 * Planner beside it on the board unless it's `alone`, and in the queue where it's `queued`,
 * started on or not. `instead` stands in for the delete or the Undo, as one that can't be kept.
 */
async function show({
  alone = false,
  queued,
  instead = () => ({}),
}: {
  alone?: boolean;
  queued?: 'waiting' | 'started';
  instead?: (kept: Deleting) => Partial<Deleting>;
} = {}) {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  const records = new RecordsRepository(db);
  const queue = new QueueRepository(db);
  const jobs = new JobsRepository(db);
  const { id } = await records.keep({ address: PAGE, title: 'Harbour Pilot', by: 'panel' });
  if (!alone) {
    const address = 'https://jobs.lever.co/northwind/2/apply';
    await records.keep({ address, title: 'Fleet Planner', by: 'panel' });
  }
  if (queued !== undefined) {
    const [item] = await queue.add([{ address: PAGE, title: 'Harbour Pilot' }]);
    if (item !== undefined && queued === 'started') {
      await queue.start(item.id, { tabId: 40, windowId: 7 }, Date.now());
      await queue.pause(item.id, 'asked');
    }
  }
  const deleting: Deleting = {
    delete: (each) => deleteApplication(db, each),
    putBack: (deleted) => putBackApplication(db, deleted),
  };
  location.hash = `#/applications/${id}`;
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(ApplicationsPage, {
          queue: queueView(queue, jobs, records),
          board: boardView(records, jobs),
          application: applicationView(records, jobs),
          moving: records,
          changes: records,
          control,
          actions,
          asking,
          adding: { add: unused, undo: unused },
          deleting: { ...deleting, ...instead(deleting) },
        }),
      ),
    );
  });
  await expect.element(page.getByRole('article', { name: 'Harbour Pilot' })).toBeVisible();
  return { records, queue, id };
}

const deleteIt = () => page.getByRole('button', { name: 'Delete application' });
const yours = (count: number) =>
  page.getByRole('heading', { name: `Your applications ${String(count)}` });
const card = (name: string) => page.getByRole('row', { name });
const undo = () => page.getByRole('button', { name: 'Undo' });
const logs = () => {
  const logged: { level: LogLevel; message: string }[] = [];
  restore = setLogSink((level, message) => logged.push({ level, message }));
  return logged;
};

describe('deleting an application from its page', () => {
  it('goes back to a board without it, focus on its heading, and Undo puts it back, its card taking focus', async () => {
    const { records, id } = await show();
    // Last on the page, after what happened to it.
    const history = page.getByRole('region', { name: 'History' }).element();
    const after = history.compareDocumentPosition(deleteIt().element());
    expect(after & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.click(deleteIt());
    await expect.element(page.getByText('Application deleted.')).toBeVisible();
    expect(location.hash).toBe('#/applications');
    await expect.element(yours(1)).toHaveFocus();
    await expect.element(card('Harbour Pilot')).not.toBeInTheDocument();
    expect(await records.get(id)).toBeUndefined();

    await userEvent.click(undo());
    await expect.element(yours(2)).toBeVisible();
    await expect.element(card('Harbour Pilot')).toHaveFocus();
    expect(location.hash).toBe('#/applications');
  });

  it('never says the application isn’t here as it goes', async () => {
    // The page reads it gone well before it's told the delete is kept.
    let kept: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      kept = resolve;
    });
    const { records, id } = await show({
      instead: ({ delete: take }) => ({
        delete: async (each) => {
          const taken = await take(each);
          await held;
          return taken;
        },
      }),
    });
    await userEvent.click(deleteIt());
    await expect.poll(() => records.get(id)).toBeUndefined();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect.element(page.getByRole('article', { name: 'Harbour Pilot' })).toBeVisible();
    kept();
    await expect.element(yours(1)).toHaveFocus();
  });

  it('leaves the empty page once the last one goes, focus on its board, and Undo brings it back', async () => {
    await show({ alone: true });
    await userEvent.click(deleteIt());
    await expect.element(page.getByText('Jobs you save land here.')).toBeVisible();
    await expect.element(yours(0)).toHaveFocus();
    await userEvent.click(undo());
    await expect.element(card('Harbour Pilot')).toHaveFocus();
  });

  it('takes the job waiting in the queue with it, and Undo puts it back there too', async () => {
    const { queue } = await show({ alone: true, queued: 'waiting' });
    await userEvent.click(deleteIt());
    await expect.element(page.getByText('Application deleted.')).toBeVisible();
    await expect.poll(() => queue.all()).toEqual([]);
    await userEvent.click(undo());
    await expect.element(card('Harbour Pilot')).toHaveFocus();
    expect(await queue.all()).toMatchObject([{ title: 'Harbour Pilot', state: 'waiting' }]);
  });

  it('stays, saying why, where fillfree has started on it in the queue', async () => {
    const { records, id } = await show({ queued: 'started' });
    await userEvent.click(deleteIt());
    await expect.element(page.getByText(STARTED_IN_QUEUE)).toBeVisible();
    await expect.element(deleteIt()).toHaveFocus();
    expect(location.hash).toBe(`#/applications/${id}`);
    expect(await records.get(id)).toBeDefined();
  });

  it('stays, saying so with its code, where it can’t be deleted', async () => {
    const logged = logs();
    const { records, id } = await show({ instead: () => ({ delete: unused }) });
    await userEvent.click(deleteIt());
    await expect
      .element(page.getByText('fillfree couldn’t delete that application. Try again. Code E191.'))
      .toBeVisible();
    expect(location.hash).toBe(`#/applications/${id}`);
    expect(await records.get(id)).toBeDefined();
    expect(logged).toEqual([
      { level: 'error', message: 'Applications: an application wasn’t deleted' },
    ]);
  });

  it('says where Undo can’t put it back, with its code, and Undo again', async () => {
    const logged = logs();
    await show({ instead: () => ({ putBack: unused }) });
    await userEvent.click(deleteIt());
    await expect.element(yours(1)).toHaveFocus();
    await userEvent.click(undo());
    await expect
      .element(page.getByText('fillfree couldn’t put that application back. Try again. Code E192.'))
      .toBeVisible();
    await expect.element(undo()).toBeVisible();
    expect(logged).toEqual([
      { level: 'error', message: 'Applications: a deleted application couldn’t be put back' },
    ]);
  });

  it('leaves focus where they are where Undo comes with another application open', async () => {
    await show();
    await userEvent.click(deleteIt());
    await expect.element(yours(1)).toHaveFocus();
    await userEvent.click(page.getByRole('link', { name: 'Fleet Planner' }));
    await expect.element(page.getByRole('heading', { name: 'Fleet Planner' })).toHaveFocus();
    await userEvent.click(undo());
    await expect.element(undo()).not.toBeInTheDocument();
    await userEvent.click(page.getByRole('link', { name: 'Back to your applications' }));
    await expect.element(yours(2)).toBeVisible();
    await expect.element(card('Fleet Planner')).toHaveFocus();
  });
});
