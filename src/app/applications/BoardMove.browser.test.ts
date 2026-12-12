import { Dexie } from 'dexie';
import { createElement, Fragment, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { JobsRepository } from '../../jobs/jobs-repository';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import { Toasts } from '../../ui/components/Toast';
import { shortDay } from '../short-day';
import { boardView } from './board-view';
import { BoardSection } from './BoardSection';

/* "Move" on the tracker's board, over a database of its own, read live as the page reads it. */

let root: Root | undefined;
const opened: AppDb[] = [];

afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

/** Two applications, one saved and one applied to, on the board with its toasts. */
async function board() {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  const records = new RecordsRepository(db);
  const pilot = await records.keep({
    address: 'https://jobs.lever.co/brightwater/1/apply',
    title: 'Harbour Pilot',
    by: 'panel',
  });
  const planner = await records.keep({
    address: 'https://jobs.lever.co/northwind/2/apply',
    title: 'Fleet Planner',
    by: 'panel',
  });
  await records.move(planner.id, 'applied');
  const view = boardView(records, new JobsRepository(db));
  function Board() {
    const cards = useSyncExternalStore(view.subscribe, view.value);
    return createElement(
      Fragment,
      null,
      createElement(BoardSection, { cards, now: Date.now(), moving: records }),
      createElement(Toasts),
    );
  }
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(ShownAt.Provider, { value: { step: 'applications' } }, createElement(Board)),
    );
  });
  await expect.element(page.getByRole('list', { name: 'Saved 1' })).toBeVisible();
  return { records, pilot };
}

const today = () => shortDay(Date.now(), Date.now());

const itemsOf = (name: string) =>
  page
    .getByRole('list', { name })
    .getByRole('listitem')
    .elements()
    .map((each) => each.querySelector('p')?.textContent);

describe('moving a card on the board', () => {
  it('moves it from its menu to the top of the stage picked, says so, and focus follows it', async () => {
    await board();

    await page.getByRole('button', { name: 'Move: Harbour Pilot' }).click();
    // Named by its button, as React Aria names a menu; its one group is headed "Move to".
    const menu = page.getByRole('menu', { name: 'Move: Harbour Pilot' });
    await expect.element(menu.getByRole('group', { name: 'Move to' })).toBeVisible();
    expect(
      menu
        .getByRole('menuitem')
        .elements()
        .map((each) => each.textContent),
    ).toEqual(['Applied', 'Screening', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn']);
    await menu.getByRole('menuitem', { name: 'Applied' }).click();

    await expect.element(page.getByRole('list', { name: 'Applied 2' })).toBeVisible();
    expect(itemsOf('Applied 2')).toEqual(['Harbour Pilot', 'Fleet Planner']);
    await expect.element(page.getByRole('heading', { name: 'Saved 0' })).toBeVisible();
    // Out of Saved, it's said to be sent that day.
    await expect
      .element(page.getByRole('list', { name: 'Applied 2' }).getByRole('listitem').first())
      .toHaveTextContent(`Harbour PilotApplied ${today()}Move`);
    await expect.element(page.getByText('Moved to Applied.')).toBeVisible();
    const moved = page.getByRole('button', { name: 'Move: Harbour Pilot' });
    await expect.element(moved).toHaveFocus();
    // Moved by pointer, it shows no ring, though the browser may match its own :focus-visible.
    expect(getComputedStyle(moved.element()).outlineColor).toBe('rgba(0, 0, 0, 0)');
    await expect.element(moved).not.toHaveAttribute('data-focus-visible');
  });

  it('puts it back where and as it was with Undo, and focus follows it back', async () => {
    const { records, pilot } = await board();
    await page.getByRole('button', { name: 'Move: Harbour Pilot' }).click();
    await page.getByRole('menuitem', { name: 'Screening' }).click();
    await expect.element(page.getByRole('list', { name: 'Screening 1' })).toBeVisible();

    await page.getByRole('button', { name: 'Undo' }).click();

    await expect.element(page.getByRole('list', { name: 'Saved 1' })).toBeVisible();
    await expect
      .element(page.getByRole('list', { name: 'Saved 1' }))
      .toHaveTextContent(`Harbour PilotSaved ${today()}Move`);
    await expect.element(page.getByRole('heading', { name: 'Screening 0' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Move: Harbour Pilot' })).toHaveFocus();
    const kept = await records.get(pilot.id);
    expect([kept?.stage, kept?.sentAt, kept?.moves]).toEqual(['saved', undefined, []]);
  });

  it('moves it by keyboard: Enter opens the menu, the arrows pick, Enter moves it', async () => {
    await board();
    const move = page.getByRole('button', { name: 'Move: Harbour Pilot' });
    move.element().focus();

    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByRole('menu', { name: 'Move: Harbour Pilot' })).toBeVisible();
    await userEvent.keyboard('{ArrowDown}{Enter}');

    await expect.element(page.getByRole('list', { name: 'Screening 1' })).toBeVisible();
    await expect.element(move).toHaveFocus();
    // By keyboard, its ring shows, round its word.
    await expect.element(move).toHaveAttribute('data-focus-visible');
  });

  it('gives "Move" a 44px target inside its card’s line', async () => {
    await board();
    const target = page.getByRole('button', { name: 'Move: Harbour Pilot' }).element();
    const box = target.getBoundingClientRect();
    expect(box.height).toBe(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    const card = target.closest('li')?.getBoundingClientRect();
    expect(box.right).toBeLessThanOrEqual(card?.right ?? 0);
  });
});
