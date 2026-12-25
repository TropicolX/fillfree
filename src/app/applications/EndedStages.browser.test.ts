import { createElement, Fragment, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Stage } from '../../tracker/record';
import { withMotion } from '../../ui/browser-test-motion';
import { pressInRow } from '../../ui/components/row-ways.fixture';
import { Toasts } from '../../ui/components/Toast';
import { BoardSection } from './BoardSection';
import type { Card } from './board';
import type { Moving } from './board-moves';

/*
 * What's ended, along the foot of the tracker's board (DESIGN 7): over made-up applications, which
 * a move changes as the tracker would.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;

const card = (id: string, title: string, stage: Stage, over: Partial<Card> = {}): Card => ({
  id,
  stage,
  title,
  company: 'Northwind Freight',
  day: { sent: true, at: NOW - 3 * DAY },
  came: NOW - 3 * DAY,
  due: [],
  ...over,
});

const JOBS: Partial<Record<Stage, string>> = {
  applied: 'Fleet Planner',
  rejected: 'Harbour Pilot',
};

/** `count` cards at a stage, the first the last to come. */
const cards = (count: number, stage: Stage) =>
  Array.from({ length: count }, (_, at) =>
    card(`${stage}${String(at)}`, `${JOBS[stage] ?? 'Cargo Lead'} ${String(at + 1)}`, stage, {
      company: `${String.fromCharCode(65 + at)} Lines`,
      came: NOW - (at + 1) * DAY,
    }),
  );

/** The board with its toasts, in a window `width` by `height`. */
async function show(
  first: readonly Card[],
  {
    width = 1000,
    height = 700,
    returning,
  }: { width?: number; height?: number; returning?: string } = {},
) {
  await page.viewport(width, height);
  onTestFinished(() => page.viewport(414, 896));
  function Board() {
    const [all, setAll] = useState(first);
    const [back, setBack] = useState(returning);
    const put = (id: string, over: Partial<Card>) => {
      setAll((now) => now.map((each) => (each.id === id ? { ...each, ...over } : each)));
    };
    const moving = {
      move: (id: string, stage: Stage) => {
        const before = all.find((each) => each.id === id);
        put(id, { stage, came: NOW });
        return Promise.resolve({ before });
      },
      putBack: ({ before }: { before: Card }) => {
        put(before.id, before);
        return Promise.resolve(true);
      },
    } as unknown as Moving;
    return createElement(
      Fragment,
      null,
      createElement(BoardSection, {
        cards: all,
        now: NOW,
        moving,
        returning: back,
        onReturned: () => {
          setBack(undefined);
        },
      }),
      createElement(Toasts),
    );
  }
  const host = document.createElement('main');
  host.style.padding = '16px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(Board));
  });
  await expect.element(page.getByRole('heading', { level: 2 })).toBeVisible();
}

/** An ended stage's well, by its stage and count. */
const wellOf = (name: string) =>
  page.getByRole('grid', { name }).element().parentElement ?? document.body;

/** The companies on a well's tiles, those drawn. */
const tilesIn = (name: string) =>
  [...wellOf(name).querySelectorAll('[data-glide]')]
    .filter((tile) => tile.getClientRects().length > 0)
    .map((tile) => tile.textContent);

const showRejected = (count: number) =>
  page.getByRole('button', {
    name: `Show Rejected, ${String(count)} ${count === 1 ? 'application' : 'applications'}`,
  });

describe('what’s ended, along the board’s foot', () => {
  it('is a line each under the columns: the name, the count, the last six companies and “Show”', async () => {
    await show([...cards(2, 'applied'), ...cards(8, 'rejected')]);

    expect(tilesIn('Rejected 8')).toEqual(['AL', 'BL', 'CL', 'DL', 'EL', 'FL']);
    await expect.element(showRejected(8)).toBeVisible();
    // Its cards are put away: nothing of them is there, and it says so.
    expect(page.getByRole('grid', { name: 'Rejected 8' }).getByRole('link').elements()).toEqual([]);
    await expect
      .element(page.getByRole('grid', { name: 'Rejected 8' }).getByText('Put away'))
      .toBeInTheDocument();
    const rejected = wellOf('Rejected 8').getBoundingClientRect();
    const withdrawn = wellOf('Withdrawn 0').getBoundingClientRect();
    const applied = wellOf('Applied 2').getBoundingClientRect();
    expect(rejected.height).toBe(60);
    expect(withdrawn.top).toBe(rejected.top);
    expect(withdrawn.width).toBeCloseTo(rejected.width, 0);
    expect(withdrawn.left - rejected.right).toBeCloseTo(8, 0);
    expect(rejected.top - applied.bottom).toBeCloseTo(8, 0);
    // One with none is its name, quiet, and a place to drop a card.
    const colour = (name: string) =>
      getComputedStyle(page.getByRole('heading', { name }).element()).color;
    expect(colour('Withdrawn 0')).toBe('rgb(91, 95, 122)');
    expect(colour('Rejected 8')).toBe('rgb(14, 15, 26)');
    expect(page.getByRole('button', { name: /Withdrawn/ }).elements()).toEqual([]);
    await expect
      .element(page.getByRole('grid', { name: 'Withdrawn 0' }).getByText('None yet'))
      .toBeInTheDocument();
    // A card let go on its name is let go on its list.
    const named = page.getByRole('heading', { name: 'Withdrawn 0' }).element();
    const at = named.getBoundingClientRect();
    expect(document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2)).toBe(
      page.getByRole('grid', { name: 'Withdrawn 0' }).element(),
    );
  });

  it('shows fewer companies where it’s narrower, and one well over the other where both don’t fit', async () => {
    await show(cards(8, 'rejected'), { width: 760 });
    expect(tilesIn('Rejected 8')).toHaveLength(3);
    const inside = (name: string) => {
      const well = wellOf(name);
      return well.scrollWidth <= well.clientWidth;
    };
    expect(inside('Rejected 8')).toBe(true);

    await page.viewport(414, 896);
    await expect
      .poll(() => wellOf('Withdrawn 0').getBoundingClientRect().top)
      .toBeGreaterThan(wellOf('Rejected 8').getBoundingClientRect().bottom);
    expect(inside('Rejected 8')).toBe(true);
    expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
  });

  it('names a card with no company by its job’s initials', async () => {
    const { company: _, ...bare } = card('1', 'Dock Scheduler', 'withdrawn');
    await show([bare]);
    expect(tilesIn('Withdrawn 1')).toEqual(['DS']);
  });

  it('opens to its cards at “Show”, several to a row, and puts them away at “Hide”, focus on the button', async () => {
    await show([...cards(1, 'applied'), ...cards(3, 'rejected')]);
    await showRejected(3).click();

    const hide = page.getByRole('button', { name: 'Hide Rejected' });
    await expect.element(hide).toHaveFocus();
    const rows = page.getByRole('grid', { name: 'Rejected 3' }).getByRole('row');
    expect(rows.elements().map((row) => row.querySelector('p')?.textContent)).toEqual([
      'Harbour Pilot 1',
      'Harbour Pilot 2',
      'Harbour Pilot 3',
    ]);
    const [one, two, three] = rows.elements().map((row) => row.getBoundingClientRect());
    expect(two?.top).toBe(one?.top);
    expect(three?.top).toBeGreaterThan(one?.bottom ?? 0);
    expect(one?.width).toBeGreaterThanOrEqual(182);
    // Under its name and its button, inside its well; the other stays as it was.
    const well = wellOf('Rejected 3').getBoundingClientRect();
    expect(one?.top).toBeGreaterThanOrEqual(hide.element().getBoundingClientRect().bottom);
    expect(three?.bottom).toBeLessThan(well.bottom);
    expect(wellOf('Withdrawn 0').getBoundingClientRect().height).toBe(60);
    expect(wellOf('Rejected 3').querySelector('[aria-hidden="true"] [data-glide]')).toBeNull();
    // The arrow keys go the way the cards stand: along a row, and down to the next.
    const focused = () => rows.elements().indexOf(document.activeElement as HTMLElement);
    (rows.elements()[0] as HTMLElement).focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect.poll(focused).toBe(1);
    await userEvent.keyboard('{ArrowLeft}{ArrowDown}');
    await expect.poll(focused).toBe(2);

    await hide.click();
    await expect.element(showRejected(3)).toHaveFocus();
    expect(rows.getByRole('link').elements()).toEqual([]);
    expect(wellOf('Rejected 3').getBoundingClientRect().height).toBe(60);
  });

  it('stays at the window’s foot over a board taller than it, until one’s opened, then in sight', async () => {
    await show([...cards(12, 'applied'), ...cards(6, 'rejected')], { height: 600 });
    const bottom = (name: string) => wellOf(name).getBoundingClientRect().bottom;
    expect(bottom('Applied 12')).toBeGreaterThan(600);
    expect(bottom('Rejected 6')).toBeCloseTo(600 - 16, 0);
    // The cards go under it: what's drawn there is the well, and on the panel's ground round it.
    const { left, top } = wellOf('Rejected 6').getBoundingClientRect();
    const over = document.elementFromPoint(left + 4, top - 4);
    expect(over).toBe(wellOf('Rejected 6').parentElement);
    expect(getComputedStyle(over ?? document.body).backgroundColor).toBe('rgb(255, 255, 255)');

    await showRejected(6).click();
    const page0 = document.documentElement;
    await expect.poll(() => page0.scrollTop).toBeGreaterThan(0);
    expect(getComputedStyle(wellOf('Rejected 6').parentElement ?? page0).position).toBe('static');
    expect(bottom('Rejected 6')).toBeLessThanOrEqual(600);
    expect(bottom('Applied 12')).toBeLessThan(wellOf('Rejected 6').getBoundingClientRect().top);
  });

  it('never covers a card that takes focus in a column under it', async () => {
    await show([...cards(12, 'applied'), ...cards(2, 'rejected')], { height: 600 });
    const rows = page.getByRole('grid', { name: 'Applied 12' }).getByRole('row').elements();
    const covered = () => {
      const box = document.activeElement?.getBoundingClientRect();
      return (box?.bottom ?? 0) > wellOf('Rejected 2').getBoundingClientRect().top;
    };
    rows[0]?.focus();
    for (const row of rows.slice(1)) {
      await userEvent.keyboard('{ArrowDown}');
      await expect.poll(() => document.activeElement).toBe(row);
      await expect.poll(covered).toBe(false);
    }
  });

  it('takes a card moved to it as its company, focus on “Show”, and gives it back at Undo', async () => {
    await show([...cards(2, 'applied'), ...cards(1, 'rejected')]);
    await pressInRow(page.getByRole('button', { name: 'Move: Fleet Planner 2' }), 'row');
    await page.getByRole('menuitem', { name: 'Rejected' }).click();

    await expect.element(page.getByText('Moved to Rejected.')).toBeVisible();
    await expect.element(showRejected(2)).toHaveFocus();
    // The last to come first.
    expect(tilesIn('Rejected 2')).toEqual(['BL', 'AL']);

    await page.getByRole('button', { name: 'Undo' }).click();
    const back = page
      .getByRole('grid', { name: 'Applied 2' })
      .getByRole('row')
      .filter({ hasText: 'Fleet Planner 2' });
    await expect.element(back).toHaveFocus();
    expect(tilesIn('Rejected 1')).toEqual(['AL']);
  });

  it('gives a quiet one back among the quiet, with focus, its line gone while there was none', async () => {
    const quiet = cards(2, 'applied').map((each, at) =>
      at === 0 ? each : { ...each, came: NOW - 20 * DAY },
    );
    await show([...quiet, ...cards(1, 'rejected')]);
    const line = page.getByText('Quiet for 2 weeks or more');
    await expect.element(line).toBeVisible();
    await pressInRow(page.getByRole('button', { name: 'Move: Fleet Planner 2' }), 'row');
    await page.getByRole('menuitem', { name: 'Rejected' }).click();
    await expect.element(showRejected(2)).toHaveFocus();
    expect(line.elements()).toEqual([]);

    await page.getByRole('button', { name: 'Undo' }).click();
    const back = page
      .getByRole('rowgroup', { name: 'Quiet for 2 weeks or more' })
      .getByRole('row')
      .filter({ hasText: 'Fleet Planner 2' });
    await expect.element(back).toHaveFocus();
  });

  it('puts focus on a card moved to it, not on its button, while it’s open', async () => {
    await show([...cards(1, 'applied'), ...cards(1, 'rejected')]);
    await showRejected(1).click();
    const hide = page.getByRole('button', { name: 'Hide Rejected' }).element();
    await pressInRow(page.getByRole('button', { name: 'Move: Fleet Planner 1' }), 'row');
    let onHide = 0;
    hide.addEventListener('focus', () => {
      onHide += 1;
    });
    await page.getByRole('menuitem', { name: 'Rejected' }).click();
    const rows = page.getByRole('grid', { name: 'Rejected 2' }).getByRole('row');
    await expect.element(rows.first()).toHaveFocus();
    await expect.element(rows.first()).toMatchTextContent(/Fleet Planner 1/);
    // Nor on its way there, which a screen reader would say.
    expect(onHide).toBe(0);
  });

  it('is a line at the window’s foot again once its last card has moved away', async () => {
    await show([...cards(12, 'applied'), ...cards(1, 'rejected')], { height: 600 });
    await showRejected(1).click();
    await pressInRow(page.getByRole('button', { name: 'Move: Harbour Pilot 1' }), 'row');
    await page.getByRole('menuitem', { name: 'Offer' }).click();
    await expect.element(page.getByRole('grid', { name: 'Offer 1' })).toBeVisible();
    const well = wellOf('Rejected 0');
    await expect.poll(() => well.getBoundingClientRect().height).toBe(60);
    document.documentElement.scrollTo(0, 0);
    expect(well.getBoundingClientRect().bottom).toBeCloseTo(600 - 16, 0);
  });

  it('gives focus on the way back from an ended application’s page to “Show”', async () => {
    await show([...cards(1, 'applied'), ...cards(2, 'withdrawn')], { returning: 'withdrawn1' });
    await expect
      .element(page.getByRole('button', { name: 'Show Withdrawn, 2 applications' }))
      .toHaveFocus();
  });

  it('takes a card carried from the keyboard, put away or open, all over it', async () => {
    await show(cards(1, 'applied'));
    const applied = page.getByRole('grid', { name: 'Applied 1' }).getByRole('row');
    applied.element().focus();
    await userEvent.keyboard('{Tab}{Tab}{Enter}');
    // Back past Saved, the first on the board, to the last: Withdrawn, then Rejected.
    const target = (name: string) => page.getByRole('grid', { name });
    await expect.poll(() => document.querySelector('[data-drop-target]')).not.toBeNull();
    for (let step = 0; step < 7; step += 1) {
      if (target('Rejected 0').element().hasAttribute('data-drop-target')) break;
      await userEvent.keyboard('{Tab}');
    }
    await expect.element(target('Rejected 0')).toHaveAttribute('data-drop-target');
    const well = wellOf('Rejected 0');
    await expect.poll(() => getComputedStyle(well).outlineStyle).toBe('solid');
    // The list that takes it is as big as the well inside its edge.
    const list = target('Rejected 0').element().getBoundingClientRect();
    expect([list.width, list.height]).toEqual([well.clientWidth - 16, 44]);
    await userEvent.keyboard('{Enter}');
    await expect.element(showRejected(1)).toHaveFocus();
  });

  /**
   * Every glide made from now on, by the part it's on, kept as it's made: one that's over has left
   * `getAnimations`, and on a slow run a press can take twice as long as the glide it starts (702ms
   * in Firefox, against 320ms).
   */
  const keepGlides = () => {
    const animate = vi.spyOn(Element.prototype, 'animate');
    return (part: Element | null | undefined) =>
      animate.mock.results.flatMap((made, at) =>
        made.type === 'return' && animate.mock.contexts[at] === part ? [made.value] : [],
      );
  };
  const framesOf = (glide: Animation | undefined) =>
    (glide?.effect as KeyframeEffect | undefined)?.getKeyframes() ?? [];

  it('takes a card into its company’s tile from where the card’s own was, and marks it there', async () => {
    await withMotion();
    // The saved one keeps the board its height once the other's gone.
    await show([...cards(1, 'saved'), ...cards(1, 'applied'), ...cards(1, 'rejected')]);
    // Held from before, as its name is odd while its count is on its way from one to two.
    const well = wellOf('Rejected 1');
    const glidesOf = keepGlides();
    const tile = () => well.querySelector('[data-glide="applied0"]');
    const applied = page.getByRole('grid', { name: 'Applied 1' }).getByRole('row');
    const from = applied.element().querySelector('[data-size="card"]')?.getBoundingClientRect();
    await pressInRow(page.getByRole('button', { name: 'Move: Fleet Planner 1' }), 'row');
    await page.getByRole('menuitem', { name: 'Rejected' }).click();
    await expect.poll(() => glidesOf(tile()).length).toBeGreaterThan(0);
    const [glide] = glidesOf(tile());
    glide?.pause();
    if (glide !== undefined) glide.currentTime = 0;
    const at = tile()?.querySelector('[data-size="card"]')?.getBoundingClientRect();
    expect(at?.left).toBeCloseTo(from?.left ?? NaN, 0);
    expect(at?.top).toBeCloseTo(from?.top ?? NaN, 0);
    glide?.play();
    await expect.poll(() => tile()?.hasAttribute('data-landed')).toBe(true);
  });

  it('gives a card back over the well it leaves, in sight from the start', async () => {
    await withMotion();
    await show([...cards(1, 'applied'), ...cards(1, 'rejected')]);
    // Held from before, as its name is odd while its count is on its way.
    const well = wellOf('Rejected 1');
    await pressInRow(page.getByRole('button', { name: 'Move: Fleet Planner 1' }), 'row');
    await page.getByRole('menuitem', { name: 'Rejected' }).click();
    const undo = page.getByRole('button', { name: 'Undo' });
    await expect.element(undo).toBeVisible();
    await Promise.all(document.getAnimations().map((each) => each.finished.catch(() => undefined)));
    const glidesOf = keepGlides();
    await undo.click();
    const back = () =>
      [...document.querySelectorAll('[role="row"]')].find((each) =>
        each.textContent.includes('Fleet Planner 1'),
      );
    await expect.poll(() => glidesOf(back()).length).toBeGreaterThan(0);
    for (const each of glidesOf(back())) {
      each.pause();
      each.currentTime = 0;
    }
    const mark = back()?.querySelector('[data-size="card"]')?.getBoundingClientRect();
    expect(mark?.top).toBeGreaterThan(well.getBoundingClientRect().top);
    // The well's line lets a pointer through to its list: here what's drawn over the rest is found.
    const line = well.querySelector('h3')?.parentElement;
    if (line) line.style.pointerEvents = 'auto';
    const drawn = document.elementFromPoint(
      (mark?.left ?? 0) + (mark?.width ?? 0) / 2,
      (mark?.top ?? 0) + (mark?.height ?? 0) / 2,
    );
    expect(back()?.contains(drawn)).toBe(true);
  });

  it('keeps its foot in sight as it opens past the window’s', async () => {
    await withMotion();
    await show([...cards(1, 'applied'), ...cards(8, 'rejected')], { height: 600 });
    const well = wellOf('Rejected 8');
    const glidesOf = keepGlides();
    await showRejected(8).click();
    await expect.poll(() => glidesOf(well).length).toBe(1);
    await glidesOf(well)[0]?.finished;
    await expect.poll(() => document.documentElement.scrollTop).toBeGreaterThan(0);
    expect(well.getBoundingClientRect().bottom).toBeLessThanOrEqual(600);
  });

  it('goes back to its line from where it had opened to, put away on its way', async () => {
    await withMotion();
    await show([...cards(1, 'applied'), ...cards(8, 'rejected')], { height: 900 });
    const well = wellOf('Rejected 8');
    const glidesOf = keepGlides();
    await showRejected(8).click();
    await expect.poll(() => glidesOf(well).length).toBe(1);
    const [opening] = glidesOf(well);
    opening?.pause();
    if (opening !== undefined) opening.currentTime = 160;
    const half = well.getBoundingClientRect().height;
    expect(half).toBeGreaterThan(61);

    (page.getByRole('button', { name: 'Hide Rejected' }).element() as HTMLElement).click();
    await expect.poll(() => glidesOf(well).length).toBe(2);
    expect(opening?.playState).toBe('idle');
    expect(
      framesOf(glidesOf(well)[1]).map((each) => Math.round(parseFloat(String(each['height'])))),
    ).toEqual([Math.round(half), 60]);
  });

  it('opens by its height, its cards from their companies, the columns over it giving way', async () => {
    await withMotion();
    await show([...cards(1, 'applied'), ...cards(8, 'rejected')], { height: 900 });
    const well = wellOf('Rejected 8');
    const glidesOf = keepGlides();
    await showRejected(8).click();
    await expect.poll(() => glidesOf(well).length).toBe(1);
    expect(framesOf(glidesOf(well)[0])[0]?.['height']).toBe('60px');
    const rows = page.getByRole('grid', { name: 'Rejected 8' }).getByRole('row').elements();
    // The six with a tile go from it to their places; the two with none come in after.
    const moves = rows.map((row) =>
      glidesOf(row).some((glide) =>
        String(framesOf(glide)[0]?.['transform']).startsWith('translate('),
      ),
    );
    expect(moves).toEqual([true, true, true, true, true, true, false, false]);
    await glidesOf(well)[0]?.finished;
    const open = well.getBoundingClientRect().height;
    expect(open).toBeGreaterThan(300);

    await page.getByRole('button', { name: 'Hide Rejected' }).click();
    await expect.poll(() => glidesOf(well).length).toBe(2);
    const closing = glidesOf(well)[1];
    expect(parseFloat(String(framesOf(closing)[0]?.['height']))).toBeCloseTo(open, 0);
    await closing?.finished;
    expect(well.getBoundingClientRect().height).toBe(60);
  });
});
