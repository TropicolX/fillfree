import { Dexie } from 'dexie';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { JobsRepository } from '../../jobs/jobs-repository';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import type { Live } from '../live';
import { shortDay } from '../short-day';
import type { Adding } from './AddApplication';
import { ApplicationsPage } from './ApplicationsPage';
import type { Reading } from './application-view';
import type { StartAsking } from './BeforeStart';
import { boardView } from './board-view';
import { dayOf } from './next-steps';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';
/** A day as the text matcher reads it, which takes its no-break spaces for spaces. */
const spaced = (day: string) => day.replace(/\u00a0/g, ' ');

/* "Add an application" on the Applications page, over a database of made-up applications. */

let root: Root | undefined;
let restore: (() => void) | undefined;
const opened: AppDb[] = [];

afterEach(async () => {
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
const asking: StartAsking = { asks: unused, save: unused, keep: unused, settle: unused };

/**
 * The Applications page over its own database, with one application saved where `saved` says,
 * adding through the tracker's records unless `adding` stands in for it.
 */
async function show({
  saved = true,
  adding,
}: { saved?: boolean; adding?: (records: RecordsRepository) => Adding } = {}) {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  const records = new RecordsRepository(db);
  if (saved) {
    await records.keep({
      address: 'https://jobs.lever.co/brightwater/1/apply',
      title: 'Harbour Pilot',
      by: 'panel',
    });
  }
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(ApplicationsPage, {
          queue: fixed([]),
          board: boardView(records, new JobsRepository(db)),
          application: () => fixed<Reading>(undefined),
          moving: records,
          changes: records,
          control,
          actions,
          asking,
          adding: adding?.(records) ?? {
            add: (byHand) => records.addByHand(byHand),
            undo: (id) => records.delete(id),
          },
        }),
      ),
    );
  });
  return { records };
}

const dialog = () => page.getByRole('dialog', { name: 'Add an application' });
const title = () => dialog().getByRole('textbox', { name: 'Job title' });
const link = () => dialog().getByRole('textbox', { name: 'Link to the posting (optional)' });
const addButton = () => page.getByRole('button', { name: 'Add an application' });
const logs = () => {
  const logged: { level: LogLevel; message: string }[] = [];
  restore = setLogSink((level, message) => logged.push({ level, message }));
  return logged;
};

describe('adding an application by hand', () => {
  it('opens from the board’s head on its title, and adds it to the top of its stage, its card taking focus, with Undo', async () => {
    const { records } = await show();
    await expect.element(page.getByRole('grid', { name: 'Saved 1' })).toBeVisible();

    await userEvent.click(addButton());
    await expect.element(title()).toHaveFocus();
    // Applied as it opens, with today as the day they applied.
    await expect
      .element(dialog().getByRole('button', { name: /Stage/ }))
      .toHaveTextContent('Applied');
    const day = dialog().getByLabelText('Applied on');
    await expect.element(day).toHaveValue(dayOf(Date.now()));
    await expect.element(day).toHaveAttribute('max', dayOf(Date.now()));
    await expect.element(link()).toHaveAccessibleDescription('Where the job is, if it’s online.');
    await userEvent.keyboard('Deck Officer');
    await userEvent.click(dialog().getByRole('textbox', { name: 'Company (optional)' }));
    await userEvent.keyboard('Island Lines{Enter}');

    await expect.element(dialog()).not.toBeInTheDocument();
    const card = page.getByRole('grid', { name: 'Applied 1' }).getByRole('row').first();
    await expect
      .element(card)
      .toHaveTextContent(
        `ILDeck OfficerIsland LinesSince ${spaced(shortDay(Date.now(), Date.now()))}Move`,
      );
    await expect.element(card).toHaveFocus();
    await expect.element(page.getByText('Added to Applied.')).toBeVisible();
    const added = (await records.list()).find(({ title: named }) => named === 'Deck Officer');
    expect(added).toMatchObject({
      company: 'Island Lines',
      stage: 'applied',
      byHand: { stage: 'applied' },
      sentBy: 'person',
    });
    expect(added).not.toHaveProperty('address');

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(page.getByRole('heading', { name: 'Applied 0' })).toBeVisible();
    await expect.element(addButton()).toHaveFocus();
    expect(await records.count()).toBe(1);
  });

  it('says what’s wrong once “Add application” is pressed, focus going to the first, and adds nothing', async () => {
    const { records } = await show();
    await userEvent.click(addButton());
    await userEvent.click(link());
    await userEvent.keyboard('deckhand');
    // Nothing's said while it's typed.
    await expect.element(link()).not.toHaveAttribute('aria-invalid');

    await userEvent.click(dialog().getByRole('button', { name: 'Add application' }));
    await expect.element(title()).toHaveFocus();
    await expect.element(title()).toHaveAccessibleDescription('Enter the job’s title.');
    await expect
      .element(link())
      .toHaveAccessibleDescription('That isn’t a web address. Check it, or leave it empty.');
    await userEvent.keyboard('Purser{Enter}');
    await expect.element(link()).toHaveFocus();
    await expect.element(title()).not.toHaveAttribute('aria-invalid');

    // Saved asks no day.
    await userEvent.click(dialog().getByRole('button', { name: /Stage/ }));
    await userEvent.click(page.getByRole('option', { name: 'Saved' }));
    await expect.element(dialog().getByLabelText('Applied on')).not.toBeInTheDocument();
    expect(await records.count()).toBe(1);
  });

  it('adds nothing for a job already kept, saying where that one stands', async () => {
    const { records } = await show();
    await userEvent.click(addButton());
    await userEvent.keyboard('Harbour Pilot');
    await userEvent.click(link());
    await userEvent.keyboard('jobs.lever.co/brightwater/1/apply?utm_source=board{Enter}');

    await expect.element(link()).toHaveFocus();
    await expect
      .element(link())
      .toHaveAccessibleDescription('That job’s already in your applications, at Saved.');
    expect(await records.count()).toBe(1);
    // Changed, the link says nothing until it's pressed again.
    await userEvent.keyboard('2');
    await expect.element(link()).not.toHaveAttribute('aria-invalid');
  });

  it('closes with Escape or “Cancel”, not a press on the scrim, adding nothing, with focus back on what opened it', async () => {
    const { records } = await show();
    await userEvent.click(addButton());
    await userEvent.keyboard('Deck Officer');
    // A press on the scrim leaves it, with what's typed.
    const scrim = dialog().element().parentElement?.parentElement;
    if (!scrim) throw new Error('The dialog has no scrim.');
    await userEvent.click(scrim, { position: { x: 4, y: 4 } });
    // Past the time a closing dialog takes to fade.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(scrim.isConnected).toBe(true);
    expect(scrim).not.toHaveAttribute('data-exiting');
    await expect.element(title()).toHaveValue('Deck Officer');
    await userEvent.click(title());
    await userEvent.keyboard('{Escape}');
    await expect.element(dialog()).not.toBeInTheDocument();
    await expect.element(addButton()).toHaveFocus();

    await userEvent.click(addButton());
    await expect.element(title()).toHaveValue('');
    await userEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    await expect.element(dialog()).not.toBeInTheDocument();
    await expect.element(addButton()).toHaveFocus();
    expect(await records.count()).toBe(1);
  });

  it('offers “Cancel” as a link under “Add application”, in the middle, no wider than its words', async () => {
    await show();
    await userEvent.click(addButton());
    const add = dialog().getByRole('button', { name: 'Add application' }).element();
    const cancel = dialog().getByRole('button', { name: 'Cancel' }).element();
    const main = add.getBoundingClientRect();
    const out = cancel.getBoundingClientRect();
    const words = cancel.querySelector('[data-words]')?.getBoundingClientRect();
    if (!words) throw new Error('“Cancel” isn’t drawn as a link.');

    expect(getComputedStyle(cancel).textDecorationLine).toBe('underline');
    expect(out.top).toBeGreaterThanOrEqual(main.bottom);
    expect(Math.abs(out.left + out.width / 2 - (main.left + main.width / 2))).toBeLessThan(1);
    // Its target is its words, or 44px where they're narrower.
    expect(out.width).toBeCloseTo(Math.max(words.width, 44), 0);
    expect(out.width).toBeLessThan(main.width / 2);
  });

  it('adds the first from the empty state, and Undo brings it back with focus on “Add an application”', async () => {
    await show({ saved: false });
    await expect.element(page.getByText('no applications yet.')).toBeVisible();
    await userEvent.click(addButton());
    await userEvent.keyboard('Deck Officer');
    await userEvent.click(dialog().getByRole('button', { name: /Stage/ }));
    await userEvent.click(page.getByRole('option', { name: 'Saved' }));
    await userEvent.click(dialog().getByRole('button', { name: 'Add application' }));

    const card = page.getByRole('grid', { name: 'Saved 1' }).getByRole('row').first();
    await expect.element(card).toHaveFocus();
    await expect.element(page.getByText('Added to Saved.')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    // The head keeps “Add an application” with none left, so focus goes back to it.
    await expect.element(page.getByText('no applications yet.')).toBeVisible();
    await expect.element(addButton()).toHaveFocus();
  });

  it('stays open with what was written where it can’t be kept, saying so, with its cause logged', async () => {
    const logged = logs();
    await show({
      adding: () => ({
        add: () => Promise.reject(new Error('DatabaseClosedError: the database is closed')),
        undo: unused,
      }),
    });
    await userEvent.click(addButton());
    await userEvent.keyboard('Deck Officer{Enter}');

    await expect.element(dialog().getByText('fillfree couldn’t add it. Try again.')).toBeVisible();
    await expectReportIt('E167', 'applications');
    await expect.element(title()).toHaveValue('Deck Officer');
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['error', 'Applications: an application added by hand wasn’t kept'],
    ]);
  });

  it('says where Undo can’t take it off, with its code, and Undo again', async () => {
    const logged = logs();
    await show({
      adding: (records) => ({
        add: (byHand) => records.addByHand(byHand),
        undo: () => Promise.reject(new Error('DatabaseClosedError: the database is closed')),
      }),
    });
    await userEvent.click(addButton());
    await userEvent.keyboard('Deck Officer{Enter}');
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    await expect
      .element(page.getByText('fillfree couldn’t undo adding it. Try again. Code E168.'))
      .toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect.element(page.getByRole('grid', { name: 'Applied 1' })).toBeVisible();
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['error', 'Applications: an application added by hand wasn’t taken off again'],
    ]);
  });
});
