import { Dexie } from 'dexie';
import { createElement, Fragment, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { KeptInterview } from '../../calendars/kept-interviews';
import { ShownAt } from '../../errors/Failure';
import { JobsRepository } from '../../jobs/jobs-repository';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import { withMotion } from '../../ui/browser-test-motion';
import { pressInRow, seen } from '../../ui/components/row-ways.fixture';
import { Toasts } from '../../ui/components/Toast';
import { shortDay } from '../short-day';
import type { Moving } from './board-moves';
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

/**
 * Two applications, one saved and one applied to, on the board with its toasts; their moves kept
 * as `movingOf` keeps them, where a test needs them slow or failing. With `booked`, the one
 * applied to has an interview found for it in a week.
 */
async function board(
  movingOf?: (records: RecordsRepository) => Moving,
  { booked = false }: { booked?: boolean } = {},
) {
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
  const inAWeek = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const interview: KeptInterview = {
    uid: 'i1',
    calendarId: 'c1',
    recordId: planner.id,
    title: 'Interview, Northwind',
    start: inAWeek,
    end: inAWeek + 60 * 60 * 1000,
    place: '',
    people: [],
    foundAt: Date.now(),
  };
  const kept = { all: () => Promise.resolve(booked ? [interview] : []) };
  const view = boardView(records, new JobsRepository(db), { kept });
  const moving = movingOf?.(records) ?? records;
  function Board() {
    const cards = useSyncExternalStore(view.subscribe, view.value);
    return createElement(
      Fragment,
      null,
      cards !== undefined && createElement(BoardSection, { cards, now: Date.now(), moving }),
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
  await expect.element(page.getByRole('grid', { name: 'Saved 1' })).toBeVisible();
  return { records, pilot, planner };
}

/** Today, as the text matcher reads it, which takes its no-break spaces for spaces. */
const today = () => shortDay(Date.now(), Date.now()).replace(/\u00a0/g, ' ');

/** A card in a column, as the row that takes focus. */
const cardIn = (column: string, title: string) =>
  page.getByRole('grid', { name: column }).getByRole('row').filter({ hasText: title });

const itemsOf = (name: string) =>
  page
    .getByRole('grid', { name })
    .getByRole('row')
    .elements()
    .map((each) => each.querySelector('p')?.textContent);

describe('moving a card on the board', () => {
  it('opens its menu by the keys on the first stage it can go to, past the one it’s at', async () => {
    await board();

    const move = page.getByRole('button', { name: 'Move: Harbour Pilot' });
    (move.element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    const menu = page.getByRole('menu', { name: 'Move: Harbour Pilot' });
    await expect.element(menu.getByRole('menuitem', { name: 'Applied' })).toHaveFocus();
    // Up from there wraps round to the last, and down comes back, never stopping at "Saved".
    await userEvent.keyboard('{ArrowUp}');
    await expect.element(menu.getByRole('menuitem', { name: 'Withdrawn' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(menu.getByRole('menuitem', { name: 'Applied' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
  });

  it('moves it from its menu to the top of the stage picked, says so, and focus follows the card', async () => {
    await board();

    await pressInRow(page.getByRole('button', { name: 'Move: Harbour Pilot' }), 'row');
    // Named by its button, as React Aria names a menu; its one group is headed "Move to".
    const menu = page.getByRole('menu', { name: 'Move: Harbour Pilot' });
    await expect.element(menu.getByRole('group', { name: 'Move to' })).toBeVisible();
    // Every stage in order, the one it's at marked "now" and not to be picked.
    expect(
      menu
        .getByRole('menuitem')
        .elements()
        .map((each) => each.textContent),
    ).toEqual([
      'Saved now',
      'Applied',
      'Screening',
      'Interviewing',
      'Offer',
      'Rejected',
      'Withdrawn',
    ]);
    await expect
      .element(menu.getByRole('menuitem', { name: 'Saved now', exact: true }))
      .toHaveAttribute('aria-disabled', 'true');
    await menu.getByRole('menuitem', { name: 'Applied' }).click();

    await expect.element(page.getByRole('grid', { name: 'Applied 2' })).toBeVisible();
    expect(itemsOf('Applied 2')).toEqual(['Harbour Pilot', 'Fleet Planner']);
    await expect.element(page.getByRole('heading', { name: 'Saved 0' })).toBeVisible();
    // Out of Saved, it's said to be sent that day.
    await expect
      .element(page.getByRole('grid', { name: 'Applied 2' }).getByRole('row').first())
      .toHaveTextContent(`Harbour PilotSince ${today()}Move`);
    await expect.element(page.getByText('Moved to Applied.')).toBeVisible();
    const moved = cardIn('Applied 2', 'Harbour Pilot');
    await expect.element(moved).toHaveFocus();
    // Moved by pointer, it shows no ring, though the browser may match its own :focus-visible.
    expect(getComputedStyle(moved.element()).outlineColor).toBe('rgba(0, 0, 0, 0)');
    await expect.element(moved).not.toHaveAttribute('data-focus-visible');
  });

  it('keeps focus on a card whose move takes a while to keep, not on the column it leaves', async () => {
    // Kept once its menu has closed and given focus back, as a slow database might.
    await board((records) => ({
      move: async (id, to) => {
        await new Promise((resolve) => setTimeout(resolve, 200));
        return records.move(id, to);
      },
      putBack: (moved) => records.putBack(moved),
    }));
    /** A while after focus has followed the card, for anything that would take it. */
    const held = () => new Promise((resolve) => setTimeout(resolve, 300));

    // Out of Saved, left empty: React Aria focuses an empty list whose focused item goes.
    await moveTo('Harbour Pilot', 'Applied');
    const moved = cardIn('Applied 2', 'Harbour Pilot');
    await expect.element(moved).toHaveFocus();
    await held();
    expect(document.activeElement).toBe(moved.element());

    // Out of Applied, with a card left in it, which would take the focus in its place.
    await moveTo('Harbour Pilot', 'Interviewing');
    const again = cardIn('Interviewing 1', 'Harbour Pilot');
    await expect.element(again).toHaveFocus();
    await held();
    expect(document.activeElement).toBe(again.element());
  });

  it('puts focus on the card where it was when its move can’t be kept', async () => {
    await board((records) => ({
      move: () => Promise.reject(new Error('The database is closed.')),
      putBack: (moved) => records.putBack(moved),
    }));

    await moveTo('Harbour Pilot', 'Applied');
    await expect
      .element(page.getByText('fillfree couldn’t move it. Try again. Code E154.'))
      .toBeVisible();
    await expect.element(cardIn('Saved 1', 'Harbour Pilot')).toHaveFocus();
  });

  it('changes both columns’ counts, and fills or empties their segments, as the card sets off', async () => {
    await withMotion();
    const { pilot, records } = await board();
    // Another at Saved, so its count goes down by one and stays.
    await records.keep({
      address: 'https://jobs.lever.co/harbourline/3/apply',
      title: 'Deck Officer',
      by: 'panel',
    });
    await expect.element(page.getByRole('heading', { name: 'Saved 2' })).toBeVisible();
    // Each frame from the press on: whether the card is on its way, and how each count is moving.
    const frames: { travelling: boolean; applied?: string | null; saved?: string | null }[] = [];
    let watching = true;
    onTestFinished(() => {
      watching = false;
    });
    const way = (stage: string) =>
      page
        .getByRole('heading', { name: new RegExp(`^${stage} \\d`, 'u') })
        .query()
        ?.querySelector('[data-way]')
        ?.getAttribute('data-way');
    const watch = () => {
      const travelling =
        document
          .querySelector(`[data-glide="${pilot.id}"]`)
          ?.getAnimations()
          .some((animation) =>
            (animation.effect as KeyframeEffect).getKeyframes().some((key) => key['transform']),
          ) ?? false;
      frames.push({ travelling, applied: way('Applied'), saved: way('Saved') });
      if (watching) requestAnimationFrame(watch);
    };
    await pressInRow(page.getByRole('button', { name: 'Move: Harbour Pilot' }), 'row');
    requestAnimationFrame(watch);
    await page.getByRole('menuitem', { name: 'Applied' }).click();

    // The card sets off with both counts already on their way: one more, one fewer.
    await expect.element(page.getByRole('heading', { name: 'Applied 2' })).toBeVisible();
    await expect.poll(() => frames.some((frame) => frame.travelling)).toBe(true);
    expect(frames.find((frame) => frame.travelling)).toEqual({
      travelling: true,
      applied: 'up',
      saved: 'down',
    });
    // And never before it.
    expect(
      frames.slice(
        0,
        frames.findIndex((frame) => frame.travelling),
      ),
    ).not.toContainEqual(expect.objectContaining({ applied: 'up' }));
    // The segments fill at the card's pace and easing, so they're whole as it lands.
    const filled = page.getByRole('heading', { name: 'Applied 2' }).element()
      .firstElementChild?.firstElementChild;
    const style = filled && getComputedStyle(filled);
    expect([style?.transitionDuration, style?.transitionTimingFunction]).toEqual([
      '0.32s',
      'cubic-bezier(0.65, 0, 0.35, 1)',
    ]);
  });

  it('opens a stage to its first card and closes one that gives up its last', async () => {
    await board();
    /** How wide a stage's column is, and how much of its segment is filled. */
    const drawn = (name: string) => {
      const segment = page.getByRole('heading', { name }).element().firstElementChild;
      const width = segment?.getBoundingClientRect().width ?? NaN;
      const filled = segment?.firstElementChild?.getBoundingClientRect().width ?? NaN;
      return { width, filled: filled / width };
    };
    expect(drawn('Saved 1')).toEqual({ width: 182, filled: 1 });
    expect(drawn('Screening 0')).toEqual({ width: 84, filled: 0 });

    await pressInRow(page.getByRole('button', { name: 'Move: Harbour Pilot' }), 'row');
    await page.getByRole('menuitem', { name: 'Screening' }).click();

    await expect.element(page.getByRole('heading', { name: 'Screening 1' })).toBeVisible();
    expect(drawn('Screening 1')).toEqual({ width: 182, filled: 1 });
    expect(drawn('Saved 0')).toEqual({ width: 84, filled: 0 });
  });

  /** The first frame of what `part` is on its way by: the margin after it, and whether it moves. */
  const firstOf = (part: Element | null | undefined) => {
    const frames = (part?.getAnimations() ?? []).flatMap((each) =>
      (each.effect as KeyframeEffect).getKeyframes().slice(0, 1),
    );
    const margin = frames.map((frame) => frame['marginInlineEnd'] ?? frame['marginRight']);
    return {
      margin: Number.parseFloat(String(margin.find((each) => each !== undefined) ?? 0)),
      moves: frames.some((frame) => frame['transform'] !== undefined),
    };
  };

  /** `firstOf` the first part of a kind in each column, Saved to Offer. */
  const firsts = (part: string) =>
    page
      .getByRole('heading', { level: 3 })
      .elements()
      .slice(0, 5)
      .map((heading) => firstOf(heading.parentElement?.querySelector(part)));

  it('takes the wells and segments from their old edges to their new ones as a card moves', async () => {
    await withMotion();
    await board();
    await pressInRow(page.getByRole('button', { name: 'Move: Harbour Pilot' }), 'row');
    await page.getByRole('menuitem', { name: 'Screening' }).click();
    await expect
      .poll(() => firsts('[class*="ground"]').some(({ margin }) => margin !== 0))
      .toBe(true);

    // Saved closes from 182px to 84px and Screening opens from 84px; the rest are as they were.
    const moved = [-98, 0, 98, 0, 0];
    expect(firsts('[class*="ground"]').map(({ margin }) => margin)).toEqual(moved);
    expect(firsts('[class*="segment"]').map(({ margin }) => margin)).toEqual(moved);
  });

  it('takes the names along, and the cards to their new width, where the room is shared again', async () => {
    await page.viewport(1280, 800);
    onTestFinished(() => page.viewport(414, 896));
    await withMotion();
    await board();
    const wide = cardIn('Applied 1', 'Fleet Planner').element().getBoundingClientRect().width;
    await pressInRow(page.getByRole('button', { name: 'Move: Harbour Pilot' }), 'row');
    await page.getByRole('menuitem', { name: 'Applied' }).click();
    await expect.poll(() => firsts('h3').some(({ moves }) => moves)).toBe(true);

    // One stage with cards where there were two, so it and every slim one has more room. Saved's
    // name stays where it is, and each of the others goes to its place.
    expect(firsts('h3').map(({ moves }) => moves)).toEqual([
      false,
      ...Array<boolean>(4).fill(true),
    ]);
    // By its row alone, as its column's count is on its way from one to two.
    const card = page.getByRole('row').filter({ hasText: 'Fleet Planner' }).element();
    const { margin } = firstOf(card);
    await Promise.all(card.getAnimations().map((each) => each.finished));
    const { width } = card.getBoundingClientRect();
    expect(width).toBeGreaterThan(wide + 20);
    expect(margin).toBeCloseTo(width - wide, 0);
  });

  it('carries a copy as wide as the card it’s picked up from', async () => {
    await board();
    const card = cardIn('Saved 1', 'Harbour Pilot').element();
    const carried = vi.spyOn(DataTransfer.prototype, 'setDragImage');
    onTestFinished(() => {
      carried.mockRestore();
    });
    const { width } = card.getBoundingClientRect();
    let copy: number | undefined;
    carried.mockImplementation((image) => {
      copy = image.getBoundingClientRect().width;
    });
    card.dispatchEvent(
      new DragEvent('dragstart', { bubbles: true, dataTransfer: new DataTransfer() }),
    );
    expect(copy).toBeCloseTo(width, 0);
  });

  it('opens its menu under the card, lined up with the end of its link, not the window’s edge', async () => {
    await page.viewport(1024, 768);
    try {
      await board();
      // A card in the second column, as on the page there's room on the menu's left for it.
      const link = page.getByRole('button', { name: 'Move: Fleet Planner' });
      await pressInRow(link, 'row');
      const menu = page.getByRole('menu', { name: 'Move: Fleet Planner' });
      await expect.element(menu).toBeVisible();

      const panel = menu.element().closest('[data-placement]');
      expect(panel?.getAttribute('data-placement')).toBe('bottom');
      const under = panel?.getBoundingClientRect();
      const from = link.element().getBoundingClientRect();
      expect(Math.abs((under?.right ?? 0) - from.right)).toBeLessThanOrEqual(1);
      expect(under?.top ?? 0).toBeGreaterThanOrEqual(from.bottom);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('puts it back where and as it was with Undo, and focus follows the card back', async () => {
    const { records, pilot } = await board();
    await pressInRow(page.getByRole('button', { name: 'Move: Harbour Pilot' }), 'row');
    await page.getByRole('menuitem', { name: 'Screening' }).click();
    await expect.element(page.getByRole('grid', { name: 'Screening 1' })).toBeVisible();

    await page.getByRole('button', { name: 'Undo' }).click();

    await expect.element(page.getByRole('grid', { name: 'Saved 1' })).toBeVisible();
    await expect
      .element(page.getByRole('grid', { name: 'Saved 1' }))
      .toHaveTextContent(`Harbour PilotSince ${today()}Move`);
    await expect.element(page.getByRole('heading', { name: 'Screening 0' })).toBeVisible();
    await expect.element(cardIn('Saved 1', 'Harbour Pilot')).toHaveFocus();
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

    await expect.element(page.getByRole('grid', { name: 'Screening 1' })).toBeVisible();
    const moved = cardIn('Screening 1', 'Harbour Pilot');
    await expect.element(moved).toHaveFocus();
    // By keyboard, its ring shows.
    await expect.element(moved).toHaveAttribute('data-focus-visible');
  });

  it('shows “Move” only on its card’s hover or focus, and keeps it while its menu is open', async () => {
    await board();
    const move = page.getByRole('button', { name: 'Move: Harbour Pilot' });
    const card = page.getByRole('row').filter({ has: move });
    await expect.element(card).toBeVisible();
    await userEvent.hover(page.getByRole('heading', { name: 'Saved 1' }));
    await expect.poll(() => seen(move.element())).toBe(0);

    await userEvent.hover(card);
    await expect.poll(() => seen(move.element())).toBe(1);
    await userEvent.click(move);
    const menu = page.getByRole('menu', { name: 'Move: Harbour Pilot' });
    // The pointer and the keyboard both in the menu, outside the card: "Move" stays under it.
    await userEvent.hover(menu.getByRole('menuitem', { name: 'Offer' }));
    await expect.element(menu).toBeVisible();
    expect(seen(move.element())).toBe(1);

    await userEvent.keyboard('{Escape}');
    await expect.element(menu).not.toBeInTheDocument();
    await userEvent.hover(page.getByRole('heading', { name: 'Saved 1' }));
    // Closed, the keyboard is back on "Move", so it still shows until focus leaves the card.
    await expect.element(move).toHaveFocus();
    await expect.poll(() => seen(move.element())).toBe(1);
  });

  it('gives focus back to “Move” when Escape closes its menu, as a menu’s button', async () => {
    await board();
    const move = page.getByRole('button', { name: 'Move: Harbour Pilot' });
    move.element().focus();
    await userEvent.keyboard('{Enter}');
    const menu = page.getByRole('menu', { name: 'Move: Harbour Pilot' });
    await expect.element(menu).toBeVisible();
    await userEvent.keyboard('{ArrowDown}{Escape}');

    await expect.element(menu).not.toBeInTheDocument();
    await expect.element(move).toHaveFocus();
    // Nothing moved, and the card is where it was.
    await expect.element(page.getByRole('grid', { name: 'Saved 1' })).toBeVisible();
    // A second press opens it again from where focus is.
    await userEvent.keyboard('{Enter}');
    await expect.element(menu).toBeVisible();
  });

  it('offers “Move to Interviewing” on a card short of it with an interview coming, as its menu would move it', async () => {
    const { records, planner } = await board(undefined, { booked: true });
    const offer = page.getByRole('button', { name: 'Move to Interviewing: Fleet Planner' });
    // Shown at rest, as it asks, where "Move" waits for the card's hover or focus.
    await userEvent.hover(page.getByRole('heading', { name: 'Saved 1' }));
    await expect.element(offer).toBeVisible();
    expect(seen(offer.element())).toBe(1);
    await expect.element(offer).toHaveTextContent('Move to Interviewing');
    // Not on a card with nothing coming.
    expect(cardIn('Saved 1', 'Harbour Pilot').element().textContent).not.toContain('Interviewing');

    await userEvent.click(offer);

    await expect.element(page.getByRole('grid', { name: 'Interviewing 1' })).toBeVisible();
    await expect.element(page.getByText('Moved to Interviewing.')).toBeVisible();
    const moved = cardIn('Interviewing 1', 'Fleet Planner');
    await expect.element(moved).toHaveFocus();
    // There, it no longer asks.
    expect(moved.element().textContent).not.toContain('Move to Interviewing');
    expect((await records.get(planner.id))?.stage).toBe('interviewing');

    // Undo puts it back, and it asks again.
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.element(cardIn('Applied 1', 'Fleet Planner')).toHaveFocus();
    await expect.element(offer).toBeVisible();
  });

  it('gives “Move to Interviewing” a 44px target, its words clear of “Move”’s under it', async () => {
    await board(undefined, { booked: true });
    const offer = page.getByRole('button', { name: 'Move to Interviewing: Fleet Planner' });
    const move = page.getByRole('button', { name: 'Move: Fleet Planner' });
    await userEvent.hover(cardIn('Applied 1', 'Fleet Planner'));
    await expect.poll(() => seen(move.element())).toBe(1);

    const box = offer.element().getBoundingClientRect();
    expect(box.height).toBe(44);
    const words = document.createRange();
    words.selectNodeContents(offer.element());
    const drawn = words.getBoundingClientRect();
    const under = move.element().getBoundingClientRect();
    const since = cardIn('Applied 1', 'Fleet Planner')
      .getByText(/^Since /)
      .element();
    // A press on its words is its own, the day's line as close under as that allows.
    expect(under.top).toBeGreaterThanOrEqual(drawn.bottom - 0.5);
    expect(since.getBoundingClientRect().top - drawn.bottom).toBeLessThan(16);
    // As close under the interview as the card's lines are.
    const interview = cardIn('Applied 1', 'Fleet Planner')
      .getByText(/^Interview on /)
      .element();
    expect(drawn.top - interview.getBoundingClientRect().bottom).toBeLessThan(6);
  });

  it('gives "Move" a 44px target inside its card’s line', async () => {
    await board();
    const target = page.getByRole('button', { name: 'Move: Harbour Pilot' }).element();
    const box = target.getBoundingClientRect();
    expect(box.height).toBe(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    const card = target.closest('[role="row"]')?.getBoundingClientRect();
    expect(box.right).toBeLessThanOrEqual(card?.right ?? 0);
  });
});

// A pointer's drag is the browser's own, which a test in this frame can't make: e2e moves one.
describe('dragging a card on the board', () => {
  it('moves it by keyboard: its grip picks it up, Tab and Shift+Tab go between columns, Enter drops it', async () => {
    await board();
    const card = cardIn('Saved 1', 'Harbour Pilot');
    card.element().focus();
    // From the card, Tab goes to its title's link, then its grip, shown as it takes focus.
    await userEvent.keyboard('{Tab}');
    await expect.element(card.getByRole('link', { name: 'Harbour Pilot' })).toHaveFocus();
    await userEvent.keyboard('{Tab}');
    const grip = card.getByRole('button', { name: 'Drag Harbour Pilot' });
    await expect.element(grip).toHaveFocus();
    await expect.poll(() => getComputedStyle(grip.element()).opacity).toBe('1');

    // Picked up, it's faded in its place, and the first column it can go to is where it would
    // drop, its well ringed.
    await userEvent.keyboard('{Enter}');
    const applied = page.getByRole('grid', { name: 'Applied 1' });
    await expect.element(applied).toHaveAttribute('data-drop-target');
    await expect.poll(() => getComputedStyle(card.element()).opacity).toBe('0.4');
    const well = applied.element().parentElement ?? document.body;
    await expect.poll(() => getComputedStyle(well).outlineStyle).toBe('solid');
    await userEvent.keyboard('{Tab}');
    await expect
      .element(page.getByRole('grid', { name: 'Screening 0' }))
      .toHaveAttribute('data-drop-target');
    await expect.element(applied).not.toHaveAttribute('data-drop-target');
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect.element(applied).toHaveAttribute('data-drop-target');
    await userEvent.keyboard('{Enter}');

    await expect.element(page.getByRole('grid', { name: 'Applied 2' })).toBeVisible();
    expect(itemsOf('Applied 2')).toEqual(['Harbour Pilot', 'Fleet Planner']);
    await expect.element(page.getByText('Moved to Applied.')).toBeVisible();
    await expect.element(cardIn('Applied 2', 'Harbour Pilot')).toHaveFocus();
  });

  it('puts it back with Escape, moving nothing', async () => {
    const { records, pilot } = await board();
    const card = cardIn('Saved 1', 'Harbour Pilot');
    card.element().focus();
    await userEvent.keyboard('{Tab}');

    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Tab}');
    await userEvent.keyboard('{Escape}');

    await expect.element(page.getByRole('grid', { name: 'Saved 1' })).toBeVisible();
    expect((await records.get(pilot.id))?.stage).toBe('saved');
    await expect.element(page.getByText(/^Moved to/)).not.toBeInTheDocument();
  });
});

/** Moves a card from its menu, as a person does with the pointer. */
async function moveTo(title: string, stage: string) {
  await pressInRow(page.getByRole('button', { name: `Move: ${title}` }), 'row');
  await page.getByRole('menuitem', { name: stage }).click();
}

/** Whether a card is marked as just moved to Offer, for its pop. */
const popping = (column: string, title: string) =>
  cardIn(column, title).element().hasAttribute('data-offered');

/** What the toast's words have on the highlighter. */
const markedIn = (words: string) =>
  page.getByText(words).element().querySelector('[data-sweep]')?.textContent;

describe('a card moved to Offer, the search’s best day', () => {
  it('pops once it’s glided in, then is left as it was, and marks “Offer.” in its toast', async () => {
    await withMotion();
    await board();
    // What each card starts, heard from before the move, as the pop is over in under a second.
    const started: string[] = [];
    const heard = (event: AnimationEvent) => {
      if (event.target instanceof Element && event.target.matches('[role="row"]')) {
        started.push(`${event.target.textContent.slice(0, 13)} ${event.animationName}`);
      }
    };
    document.addEventListener('animationstart', heard, true);
    onTestFinished(() => {
      document.removeEventListener('animationstart', heard, true);
    });

    await moveTo('Harbour Pilot', 'Offer');
    await expect.element(cardIn('Offer 1', 'Harbour Pilot')).toHaveFocus();
    await expect.element(page.getByText('Moved to Offer.')).toBeVisible();
    // Its full stop on the highlighter too, as a head's marked word has.
    expect(markedIn('Moved to Offer.')).toBe('Offer.');
    await expect
      .poll(() => started.filter((each) => each.includes('offered')))
      .toEqual([expect.stringMatching(/^Harbour Pilot .*offered/u)]);
    await expect.poll(() => popping('Offer 1', 'Harbour Pilot'), { timeout: 3000 }).toBe(false);
  });

  it('is still with reduced motion, and a move elsewhere, or Undo putting one back in Offer, has no pop', async () => {
    await board();
    await moveTo('Harbour Pilot', 'Offer');
    await expect.element(cardIn('Offer 1', 'Harbour Pilot')).toHaveFocus();
    expect(popping('Offer 1', 'Harbour Pilot')).toBe(true);
    expect(getComputedStyle(cardIn('Offer 1', 'Harbour Pilot').element()).animationName).toBe(
      'none',
    );

    await moveTo('Harbour Pilot', 'Interviewing');
    await expect.element(cardIn('Interviewing 1', 'Harbour Pilot')).toHaveFocus();
    await expect.element(page.getByText('Moved to Interviewing.')).toBeVisible();
    expect(markedIn('Moved to Interviewing.')).toBeUndefined();
    expect(popping('Interviewing 1', 'Harbour Pilot')).toBe(false);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.element(cardIn('Offer 1', 'Harbour Pilot')).toHaveFocus();
    expect(popping('Offer 1', 'Harbour Pilot')).toBe(false);
  });
});
