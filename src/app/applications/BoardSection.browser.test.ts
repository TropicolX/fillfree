import { type ComponentProps, createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { QueueItem } from '../../queue/item';
import type { Live } from '../live';
import pageHead from '../page-head.module.css';
import shell from '../shell.module.css';
import { shortDay } from '../short-day';
import { ApplicationsPage } from './ApplicationsPage';
import type { StartAsking } from './BeforeStart';
import type { Reading } from './application-view';
import type { Card } from './board';
import boardStyles from './board.module.css';
import type { ApplicationChanges } from './application-changes';
import type { Moving } from './board-moves';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';
import type { Lined } from './queue-view';
import { moreOf } from './use-sideways';
/** A day as the text matcher reads it, which takes its no-break spaces for spaces. */
const spaced = (day: string) => day.replace(/\u00a0/g, ' ');

/* The tracker's board on the Applications page, over made-up applications. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;

const fixed = <T>(value: T): Live<T> => ({
  subscribe: () => () => undefined,
  value: () => value,
});

/** None of the queue's ways is pressed here. */
const unused = () => Promise.reject(new Error('Not asked of the board.'));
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
const unmoved: Moving = { move: unused, putBack: unused };
const unchanged: ApplicationChanges = {
  note: unused,
  add: unused,
  replace: unused,
  take: unused,
  giveBack: unused,
};

/** One the agent sent, done in the queue, so nothing there asks before it starts. */
const sent: Lined = {
  item: QueueItem.parse({
    id: 'q1',
    createdAt: 1,
    updatedAt: 1,
    address: 'https://job-boards.greenhouse.io/northwind/jobs/1',
    title: 'Cargo Lead',
    state: 'ended',
    why: 'sent',
  }),
  company: 'Northwind Freight',
};

const card = (id: string, title: string, over: Partial<Card> = {}): Card => ({
  id,
  stage: 'applied',
  title,
  company: 'Northwind Freight',
  day: { sent: true, at: NOW - 3 * DAY },
  came: NOW - 3 * DAY,
  due: [],
  ...over,
});

/** The box the board scrolls sideways in where it's wider than it, round `element`. */
const scrollerOf = (element: Element): HTMLElement =>
  element.closest<HTMLElement>(`.${boardStyles['board'] ?? ''}`) ?? document.body;

function show(
  cards: readonly Card[] | 'unread' | undefined,
  lined: readonly Lined[] = [],
  over: Partial<ComponentProps<typeof ApplicationsPage>> = {},
) {
  // Inside the dashboard's page, as it's shown.
  const host = document.createElement('main');
  host.className = shell['headed'] ?? '';
  document.body.append(host);
  root = createRoot(host);
  const put = (shown: typeof cards) => {
    flushSync(() => {
      root?.render(
        createElement(
          ShownAt.Provider,
          { value: { step: 'applications' } },
          createElement(ApplicationsPage, {
            queue: fixed(lined),
            board: fixed(shown),
            application: () => fixed<Reading>(undefined),
            moving: unmoved,
            changes: unchanged,
            control,
            actions,
            asking,
            now: () => NOW,
            ...over,
          }),
        ),
      );
    });
  };
  put(cards);
  return { put };
}

const LAST_YEAR = new Date(2025, 10, 28).getTime();

const BOARD = [
  card('1', 'Harbour Pilot', {
    stage: 'saved',
    company: 'Brightwater Ports',
    day: { sent: false, at: NOW - 11 * DAY },
    came: NOW - 11 * DAY,
  }),
  card('2', 'Fleet Planner'),
  card('3', 'Dock Scheduler', { day: { sent: true, at: NOW - DAY }, came: NOW - DAY }),
  card('4', 'Route Analyst', {
    stage: 'screening',
    day: { sent: true, at: LAST_YEAR },
    came: NOW - 2 * DAY,
  }),
];

/** A card at every stage. */
const FULL = [
  ...BOARD,
  card('5', 'Cargo Lead', { stage: 'offer' }),
  card('6', 'Harbour Master', { stage: 'interviewing' }),
  card('7', 'Deck Officer', { stage: 'rejected' }),
  card('8', 'Cabin Crew', { stage: 'withdrawn' }),
];

describe('the tracker’s board', () => {
  it('puts each application in its stage’s column, the last to come first, by its job and day', async () => {
    show(BOARD);

    const board = page.getByRole('region', { name: 'Your applications 4' });
    await expect.element(board).toBeVisible();
    expect(
      board
        .getByRole('heading', { level: 3 })
        .elements()
        .map((each) => each.textContent),
    ).toEqual([
      'Saved 1',
      'Applied 2',
      'Screening 1',
      'Interviewing 0',
      'Offer 0',
      'Rejected 0',
      'Withdrawn 0',
    ]);
    expect(
      board
        .getByRole('grid', { name: 'Applied 2' })
        .getByRole('row')
        .elements()
        .map((each) => each.textContent),
    ).toEqual([
      `NFDock SchedulerNorthwind FreightSince ${shortDay(NOW - DAY, NOW)}Move`,
      `NFFleet PlannerNorthwind FreightSince ${shortDay(NOW - 3 * DAY, NOW)}Move`,
    ]);
    await expect
      .element(board.getByRole('grid', { name: 'Saved 1' }))
      .toHaveTextContent(
        `BPHarbour PilotBrightwater PortsSince ${spaced(shortDay(NOW - 11 * DAY, NOW))}Move`,
      );
    // Sent last year, at Screening for two days: the day it came there, not a stage it left.
    await expect
      .element(board.getByRole('grid', { name: 'Screening 1' }))
      .toHaveTextContent(
        `NFRoute AnalystNorthwind FreightSince ${spaced(shortDay(NOW - 2 * DAY, NOW))}Move`,
      );
    // A stage with nothing at it is its well, and no card: heard as "0", and "None yet".
    const offer = board.getByRole('grid', { name: 'Offer 0' });
    expect(offer.getByRole('link').elements()).toHaveLength(0);
    await expect.element(offer).toMatchTextContent('None yet');
  });

  it('names a card’s next interview on a line of its own, in the title’s colour', async () => {
    const booked = { start: NOW + 6 * DAY, end: NOW + 6 * DAY + 60 * 60 * 1000 };
    show([card('2', 'Fleet Planner', { interviews: [booked] })]);

    const row = page.getByRole('grid', { name: 'Applied 1' }).getByRole('row');
    await expect
      .element(row)
      .toHaveTextContent(
        `NFFleet PlannerNorthwind FreightInterview on ${spaced(shortDay(booked.start, NOW))}` +
          `Move to InterviewingSince ${spaced(shortDay(NOW - 3 * DAY, NOW))}Move`,
      );
    const line = (words: string) => {
      const found = row.getByText(words).element();
      return { color: getComputedStyle(found).color, top: found.getBoundingClientRect().top };
    };
    const title = getComputedStyle(row.getByRole('link').element()).color;
    const coming = line(`Interview on ${shortDay(booked.start, NOW)}`);
    const since = line(`Since ${shortDay(NOW - 3 * DAY, NOW)}`);
    // A day booked reads as the title does; how long it's sat, muted, on the line under it.
    expect(coming.color).toBe(title);
    expect(since.color).not.toBe(title);
    expect(since.top).toBeGreaterThan(coming.top);
  });

  it('marks each card with its company’s initials, hidden from screen readers, and counts each column on a chip', async () => {
    show(BOARD);

    const saved = page.getByRole('grid', { name: 'Saved 1' });
    const tile = saved.getByText('BP', { exact: true });
    await expect.element(tile).toBeVisible();
    expect(tile.element().closest('[aria-hidden="true"]')).not.toBeNull();
    // The figure is a tally's, which can move; the chip holds it and nothing else.
    const count = page
      .getByRole('heading', { name: 'Saved 1' })
      .getByText('1', { exact: true })
      .element().parentElement;
    expect(count?.textContent).toBe('1');
    expect(count && getComputedStyle(count).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  });

  it('says a step due today or overdue on its card, on the highlighter, with a yellow edge', async () => {
    const today = new Date(NOW);
    const day = (date: number) =>
      `${String(today.getFullYear())}-12-${String(date).padStart(2, '0')}`;
    const step = (id: string, due: string) => ({
      id,
      words: 'Call the crewing office',
      due,
      at: 1,
    });
    show([
      card('5', 'Deck Officer', { due: [step('s1', day(12))] }),
      card('6', 'Marine Planner', { due: [step('s2', day(10))] }),
      card('7', 'Bosun', { due: [step('s3', day(14))] }),
    ]);

    const applied = page.getByRole('grid', { name: 'Applied 3' });
    const row = (title: string) =>
      applied.getByRole('row').filter({ has: page.getByRole('link', { name: title }) });
    await expect.element(row('Deck Officer')).toMatchTextContent('Step due today');
    await expect.element(row('Marine Planner')).toMatchTextContent('Step overdue');
    expect(row('Bosun').element().textContent).not.toMatch(/Step/);
    const note = row('Deck Officer').getByText('Step due today', { exact: true });
    expect(getComputedStyle(note.element()).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    // Its own edge, as every card's, and inside it a 2px band of the highlighter, as a yellow
    // line alone all but goes on white.
    const look = (title: string) => getComputedStyle(row(title).element());
    expect(look('Deck Officer').borderTopColor).toBe(look('Bosun').borderTopColor);
    expect(look('Deck Officer').boxShadow).toBe('rgb(255, 228, 92) 0px 0px 0px 2px inset');
    expect(look('Marine Planner').boxShadow).toBe(look('Deck Officer').boxShadow);
    expect(look('Bosun').boxShadow).toBe('none');
  });

  it('stops Tab at a column with nothing in it, ringed round its well', async () => {
    show(BOARD);
    const screening = page.getByRole('grid', { name: 'Screening 1' }).getByRole('row');
    await expect.element(screening).toBeVisible();
    screening.element().focus();
    // Past the card's title, its grip and its Move, to the column after.
    await userEvent.keyboard('{Tab}{Tab}{Tab}{Tab}');

    const empty = page.getByRole('grid', { name: 'Interviewing 0' });
    await expect.element(empty).toHaveFocus();
    const well = empty.element().parentElement ?? document.body;
    await expect.poll(() => getComputedStyle(well).outlineStyle).toBe('solid');
    expect(getComputedStyle(empty.element()).outlineColor).toBe('rgba(0, 0, 0, 0)');
    // Shown whole: the board leaves room for it round its columns, inside its sideways scroll.
    const ring = getComputedStyle(well);
    const reach = parseFloat(ring.outlineWidth) + parseFloat(ring.outlineOffset);
    const room = getComputedStyle(scrollerOf(well));
    for (const side of [room.paddingTop, room.paddingRight, room.paddingBottom, room.paddingLeft]) {
      expect(parseFloat(side)).toBeGreaterThanOrEqual(reach);
    }
  });

  /** The columns of the board, Saved to Offer: the two after them are the ended stages' wells. */
  const wellsOf = (board: Locator) =>
    board
      .getByRole('heading', { level: 3 })
      .elements()
      .slice(0, 5)
      .map((heading) => heading.parentElement ?? document.body);

  /** Each column, as wide and tall as it is. */
  const columnsOf = (board: Locator) =>
    wellsOf(board).map((column) => column.getBoundingClientRect());

  it('gives its room to the stages with cards, the rest slim, all five on one screen', async () => {
    await page.viewport(1280, 768);
    onTestFinished(() => page.viewport(414, 896));
    show(BOARD);
    const board = page.getByRole('region', { name: 'Your applications 4' });
    await expect.element(board).toBeVisible();

    const [saved, applied, screening, ...none] = columnsOf(board).map(({ width }) => width);
    // Saved, Applied and Screening have cards, one width for all, and the two with none have less.
    expect(saved).toBeGreaterThan(182);
    expect(applied).toBeCloseTo(saved ?? 0, 0);
    expect(screening).toBeCloseTo(saved ?? 0, 0);
    expect(none).toHaveLength(2);
    for (const width of none) {
      expect(width).toBeGreaterThanOrEqual(84);
      expect((saved ?? 0) / width).toBeCloseTo(2.3, 1);
    }
    const row = scrollerOf(board.getByRole('heading', { level: 3 }).first().element());
    expect(row.scrollWidth).toBe(row.clientWidth);
    expect(board.element().querySelectorAll('[data-way]')).toHaveLength(0);
  });

  it('has room for a card at every stage from Saved to Offer in a window 1280px wide', async () => {
    // As wide as the page's panel is there, past the dashboard's rail: 966px inside its inset.
    await page.viewport(1100, 768);
    onTestFinished(() => page.viewport(414, 896));
    show(FULL);
    const board = page.getByRole('region', { name: 'Your applications 8' });
    await expect.element(board).toBeVisible();
    board.element().style.width = '966px';
    const row = scrollerOf(board.getByRole('heading', { level: 3 }).first().element());
    await expect.poll(() => row.dataset['more']).toBeUndefined();
    const widths = columnsOf(board).map(({ width }) => width);
    expect(new Set(widths.map(Math.round)).size).toBe(1);
    expect(widths[0]).toBeGreaterThanOrEqual(182);
  });

  it('draws a stage with nothing at it as its name and its well, on the others’ line', async () => {
    show(BOARD);
    const board = page.getByRole('region', { name: 'Your applications 4' });
    await expect.element(board).toBeVisible();
    const headOf = (name: string) => board.getByRole('heading', { name }).element();
    const colour = (name: string) => getComputedStyle(headOf(name)).color;
    expect(colour('Offer 0')).toBe('rgb(91, 95, 122)');
    expect(colour('Saved 1')).toBe('rgb(14, 15, 26)');
    // No count drawn beside it, nor "None yet" in its well: both are only heard.
    expect(headOf('Offer 0').querySelector('[class*="chip"]')).toBeNull();
    expect(headOf('Saved 1').querySelector('[class*="chip"]')).not.toBeNull();
    const none = board.getByRole('grid', { name: 'Offer 0' }).getByText('None yet').element();
    expect(none.getBoundingClientRect().width).toBeLessThanOrEqual(1);
    // Its well starts where the others do, and is as tall.
    const wells = board
      .getByRole('grid')
      .elements()
      .slice(0, 5)
      .map((grid) => grid.parentElement?.getBoundingClientRect());
    expect(wells).toHaveLength(5);
    expect(new Set(wells.map((well) => well?.top)).size).toBe(1);
    expect(new Set(wells.map((well) => well?.bottom)).size).toBe(1);
  });

  it('is never narrower than its cards and names need, where it scrolls and the page doesn’t', async () => {
    await page.viewport(1024, 768);
    onTestFinished(() => page.viewport(414, 896));
    show([
      ...FULL.filter(({ stage }) => stage !== 'interviewing'),
      card('9', `Senior ${'Logistics Operations '.repeat(4)}Planner`, {
        stage: 'offer',
        company: 'Northwind Freight International Shipping and Container Logistics Group',
      }),
    ]);

    const board = page.getByRole('region', { name: 'Your applications 8' });
    await expect.element(board).toBeVisible();
    const columns = columnsOf(board);
    board.element().style.width = '700px';
    expect(columnsOf(board).map(({ width }) => width)).toEqual([182, 182, 182, 84, 182]);
    expect(new Set(columns.map(({ height }) => height)).size).toBe(1);
    // A long title wraps in its card, the card inside its well.
    const offer = board.getByRole('grid', { name: 'Offer 2' }).getByRole('row').first().element();
    expect(offer.getBoundingClientRect().width).toBe(182 - 2 * 8);
    expect(offer.scrollWidth).toBe(offer.clientWidth);
    const row = scrollerOf(board.getByRole('heading', { level: 3 }).first().element());
    expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);
    expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
  });

  it('heads each column with its segment of the stage track, whole where it has any', async () => {
    show([
      card('1', 'Harbour Pilot', { stage: 'saved' }),
      ...Array.from({ length: 27 }, (_, index) => card(`a${String(index)}`, 'Fleet Planner')),
      card('3', 'Cargo Lead', { stage: 'rejected' }),
    ]);

    const board = page.getByRole('region', { name: 'Your applications 29' });
    await expect.element(board).toBeVisible();
    const heads = board.getByRole('heading', { level: 3 }).elements();
    // The names read as before: the segment says nothing.
    expect(heads.map((head) => head.textContent)).toEqual([
      'Saved 1',
      'Applied 27',
      'Screening 0',
      'Interviewing 0',
      'Offer 0',
      'Rejected 1',
      'Withdrawn 0',
    ]);
    // The two it can end at are off the road, so they have none.
    const parts = heads.slice(0, 5).map((head) => {
      const segment = head.firstElementChild ?? head;
      const filled = segment.firstElementChild ?? segment;
      return { head, segment, filled, width: segment.getBoundingClientRect().width };
    });
    for (const { head, segment, width } of parts) {
      expect(segment.getAttribute('aria-hidden')).toBe('true');
      // The column's width, over its name, as the track's segment is over its stage's.
      expect(width).toBe(head.getBoundingClientRect().width);
      expect(segment.getBoundingClientRect().height).toBe(10);
      expect(getComputedStyle(segment).backgroundColor).toBe('rgb(232, 234, 243)');
    }
    // All of it with one card as with twenty-seven, and none of it with none.
    expect(parts.map(({ filled, width }) => filled.getBoundingClientRect().width / width)).toEqual([
      1, 1, 0, 0, 0,
    ]);
    const [saved] = parts;
    expect(getComputedStyle(saved?.filled ?? document.body).backgroundColor).toBe(
      'rgb(43, 59, 255)',
    );
    // On the panel, over its well, not in it.
    const well = board.getByRole('grid', { name: 'Saved 1' }).element().parentElement;
    const ground = well?.querySelector('[class*="ground"]') ?? document.body;
    expect(getComputedStyle(ground).backgroundColor).toBe('rgb(244, 245, 250)');
    expect(ground.getBoundingClientRect()).toEqual(well?.getBoundingClientRect());
    expect(getComputedStyle(saved?.head ?? document.body).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(saved?.head.getBoundingClientRect().bottom).toBeLessThan(
      well?.getBoundingClientRect().top ?? 0,
    );
  });

  it('has those gone quiet at a column’s foot, under a rule and what they are', async () => {
    const old = (id: string, title: string, days: number, over: Partial<Card> = {}) =>
      card(id, title, {
        day: { sent: true, at: NOW - days * DAY },
        came: NOW - days * DAY,
        ...over,
      });
    show([
      old('1', 'Fleet Planner', 2),
      // Older than the quiet ones, but its interview is coming.
      old('2', 'Deck Officer', 30, { interviews: [{ start: NOW + DAY, end: NOW + 2 * DAY }] }),
      old('3', 'Harbour Pilot', 14),
      old('4', 'Fleet Analyst', 20),
      old('5', 'Crew Planner', 15, { stage: 'screening' }),
      old('6', 'Route Planner', 40, { stage: 'saved' }),
      old('7', 'Port Agent', 40, { stage: 'offer' }),
    ]);
    const board = page.getByRole('region', { name: 'Your applications 7' });
    await expect.element(board).toBeVisible();
    const inOrder = (name: string) =>
      board
        .getByRole('grid', { name })
        .getByRole('row')
        .elements()
        .map((row) => row.querySelector('a')?.textContent ?? row.textContent);
    const line = 'Quiet for 2 weeks or more';
    expect(inOrder('Applied 4')).toEqual([
      'Fleet Planner',
      'Deck Officer',
      line,
      'Harbour Pilot',
      'Fleet Analyst',
    ]);
    // What waits on the person is never quiet.
    expect(inOrder('Saved 1')).toEqual(['Route Planner']);
    expect(inOrder('Offer 1')).toEqual(['Port Agent']);
    // The quiet ones are a group of the list by that name, for a screen reader.
    const applied = board.getByRole('grid', { name: 'Applied 4' });
    const group = applied.getByRole('rowgroup', { name: line });
    expect(group.getByRole('link').elements()).toHaveLength(2);
    // Ruled off from the cards over it; at the top of its column there's nothing to rule off.
    const rule = (grid: string) => {
      const over = board
        .getByRole('grid', { name: grid })
        .getByRole('row')
        .filter({ hasText: line });
      return getComputedStyle(over.element()).borderBlockStartWidth;
    };
    expect(rule('Applied 4')).toBe('1px');
    expect(inOrder('Screening 1')).toEqual([line, 'Crew Planner']);
    expect(rule('Screening 1')).toBe('0px');

    // The arrow keys go past the line, from card to card.
    const rows = applied.getByRole('row').elements();
    (rows[1] as HTMLElement).focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect.poll(() => document.activeElement).toBe(rows[3]);
    await userEvent.keyboard('{ArrowUp}');
    await expect.poll(() => document.activeElement).toBe(rows[1]);
  });

  it('runs on to the panel’s edges, and fades out on a side with more past it, until all of it shows', async () => {
    await page.viewport(900, 768);
    onTestFinished(() => page.viewport(414, 896));
    show(FULL);
    const region = page.getByRole('region', { name: 'Your applications 8' });
    await expect.element(region).toBeVisible();
    const wells = wellsOf(region);
    const board = scrollerOf(wells[0] ?? document.body);
    // The page's panel, round it.
    const panel = board.closest(`.${pageHead['body'] ?? ''}`) ?? document.body;
    expect(panel).not.toBe(document.body);
    const edge = parseFloat(getComputedStyle(panel).borderLeftWidth);
    const inside = panel.getBoundingClientRect();
    const box = board.getBoundingClientRect();
    expect(box.left).toBeCloseTo(inside.left + edge, 1);
    expect(box.right).toBeCloseTo(inside.right - edge, 1);
    // At rest its first column starts where the panel's words do.
    const heading = region.getByRole('heading', { level: 2 }).element().getBoundingClientRect();
    expect(wells[0]?.getBoundingClientRect().left).toBeCloseTo(heading.left, 1);

    const fade = () => getComputedStyle(board).maskImage;
    await expect.poll(() => board.dataset['more']).toBe('end');
    expect(fade()).not.toBe('none');
    board.scrollLeft = 40;
    await expect.poll(() => board.dataset['more']).toBe('both');
    board.scrollLeft = board.scrollWidth;
    await expect.poll(() => board.dataset['more']).toBe('start');
    expect(fade()).not.toBe('none');
    // Scrolled to its end, its last column stops where the panel's words do.
    const inset = parseFloat(getComputedStyle(board).paddingRight);
    expect(wells.at(-1)?.getBoundingClientRect().right).toBeCloseTo(box.right - inset, 0);
    // A card cut at the end edge, taking focus, comes into view clear of the fade there.
    region.element().style.width = '400px';
    board.scrollLeft = 0;
    await expect.poll(() => board.dataset['more']).toBe('end');
    const cut = region.getByRole('grid', { name: 'Screening 1' }).getByRole('row').element();
    const narrow = board.getBoundingClientRect();
    expect(cut.getBoundingClientRect().right).toBeGreaterThan(narrow.right);
    cut.focus();
    const reach = parseFloat(getComputedStyle(board).scrollPaddingInlineEnd);
    await expect
      .poll(() => board.getBoundingClientRect().right - cut.getBoundingClientRect().right)
      .toBeGreaterThanOrEqual(reach - 1);
    await expect.poll(() => board.dataset['more']).toBe('both');

    // Its columns only reaching into its inset, all of them show: no fade.
    const ends = wells.map((well) => well.getBoundingClientRect());
    const all = (ends.at(-1)?.right ?? 0) - (ends[0]?.left ?? 0);
    region.element().style.width = `${String(all - 10)}px`;
    board.scrollLeft = 0;
    await expect.poll(() => board.dataset['more']).toBeUndefined();
    expect(fade()).toBe('none');
    // Nor does it cut what's on its way out of it, as it does while it scrolls.
    expect(getComputedStyle(board).overflowY).toBe('visible');
    // Past its inset by a little, it scrolls again, and only sideways, whatever leaves it.
    region.element().style.width = `${String(all - inset - 6)}px`;
    await expect.poll(() => board.dataset['more']).toBe('end');
    expect(getComputedStyle(board).overflow).toBe('auto hidden');
  });

  it('scrolls once a stage’s first card leaves its columns no room, the page never', async () => {
    await page.viewport(900, 768);
    onTestFinished(() => page.viewport(414, 896));
    const slim = FULL.filter(({ stage }) => stage !== 'interviewing' && stage !== 'offer');
    const { put } = show(slim);
    const region = page.getByRole('region', { name: /^Your applications/ });
    await expect.element(region).toBeVisible();
    const board = scrollerOf(wellsOf(region)[0] ?? document.body);
    // Just the room its columns need as they are.
    region.element().style.width = `${String(3 * 182 + 2 * 84 + 4 * 8)}px`;
    // It's read as it is now before the change, not after it.
    for (let frame = 0; frame < 2; frame += 1) {
      await new Promise((resolve) => {
        requestAnimationFrame(resolve);
      });
    }
    expect(board.dataset['fits']).toBe('');

    put(FULL);
    const html = document.documentElement;
    expect(html.scrollWidth).toBe(html.clientWidth);
    await expect.poll(() => board.dataset['more']).toBe('end');
    expect(getComputedStyle(board).overflowX).toBe('auto');
    expect(html.scrollWidth).toBe(html.clientWidth);
  });

  it('shows its ways on at its heading line’s end while it runs past an edge, a page of whole columns at a press', async () => {
    await page.viewport(700, 768);
    try {
      show([...BOARD, card('5', 'Cargo Lead', { stage: 'offer' })]);
      const region = page.getByRole('region', { name: 'Your applications 5' });
      await expect.element(region).toBeVisible();
      const wells = wellsOf(region);
      const board = scrollerOf(wells[0] ?? document.body);
      const onward = (way: string) =>
        region.element().querySelector<HTMLElement>(`[data-way="${way}"]`);
      const open = (way: string) => onward(way)?.hasAttribute('data-disabled') === false;
      await expect.poll(() => board.dataset['more']).toBe('end');
      await expect.poll(() => open('end')).toBe(true);
      // Both ways there, the one with nothing past it unavailable, so neither moves, and faded as
      // every unavailable button is.
      expect(onward('start')?.hasAttribute('data-disabled')).toBe(true);
      const faded = getComputedStyle(document.documentElement).getPropertyValue(
        '--disabled-opacity',
      );
      expect(getComputedStyle(onward('start') ?? document.body).opacity).toBe(faded.trim());
      expect(getComputedStyle(onward('end') ?? document.body).opacity).toBe('1');
      // For a pointer only: screen readers and Tab reach every column already.
      expect(onward('end')?.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(onward('end')?.tabIndex).toBe(-1);
      // On the heading's line, at its end, and clear of every column: none of their names is
      // covered (the column cut by the edge's included).
      const button = onward('end')?.getBoundingClientRect() ?? new DOMRect();
      const title = region.getByRole('heading', { level: 2 }).element().getBoundingClientRect();
      expect(
        Math.abs(button.top + button.height / 2 - (title.top + title.height / 2)),
      ).toBeLessThan(2);
      expect(button.right).toBeCloseTo(region.element().getBoundingClientRect().right, 0);
      for (const well of wells) {
        const column = well.getBoundingClientRect();
        expect(button.bottom <= column.top || button.top >= column.bottom).toBe(true);
      }

      // The first column not wholly clear of the end's fade comes to just inside the start's.
      const fade = parseFloat(getComputedStyle(board).scrollPaddingInlineStart);
      const edge = board.getBoundingClientRect();
      const firstCut = wells.find(
        (well) => well.getBoundingClientRect().right > edge.right - fade + 1,
      );
      expect(firstCut).toBeDefined();
      // A page on, or as far as the board goes, whichever comes first.
      const from = firstCut?.getBoundingClientRect().left ?? 0;
      const room = board.scrollWidth - board.clientWidth - board.scrollLeft;
      await userEvent.click(onward('end') ?? document.body);
      await expect
        .poll(() => firstCut?.getBoundingClientRect().left)
        .toBeCloseTo(Math.max(edge.left + fade, from - room), 0);
      await expect.poll(() => open('start')).toBe(true);

      // At the end, only the way back.
      board.scrollLeft = board.scrollWidth;
      await expect.poll(() => board.dataset['more']).toBe('start');
      await expect.poll(() => open('end')).toBe(false);
      await userEvent.click(onward('start') ?? document.body);
      await expect.poll(() => board.dataset['more']).not.toBe('start');
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('moves on at every press where no whole column fits between the fades', async () => {
    // Narrow enough, in the page's frame, that less than a column fits between the fades.
    await page.viewport(280, 800);
    try {
      show([...BOARD, card('5', 'Cargo Lead', { stage: 'offer' })]);
      const region = page.getByRole('region', { name: 'Your applications 5' });
      await expect.element(region).toBeVisible();
      const wells = wellsOf(region);
      const well = wells[0] ?? document.body;
      const board = scrollerOf(well);
      const fade = parseFloat(getComputedStyle(board).scrollPaddingInlineStart);
      // The narrow case itself: less than a column between the fades.
      expect(board.clientWidth - 2 * fade).toBeLessThan(well.getBoundingClientRect().width);
      const onward = (way: string) =>
        region.element().querySelector<HTMLElement>(`[data-way="${way}"]`);
      const open = (way: string) => onward(way)?.hasAttribute('data-disabled') === false;
      // The board reads a press on the scroll's event, after the press: until then its state and
      // its buttons agree on where it was. Settled, its state is where it is now.
      const settled = (way: string) =>
        board.dataset['more'] === moreOf(board) &&
        open(way) === ['both', way].includes(board.dataset['more'] ?? '');

      for (const way of ['end', 'start']) {
        await expect.poll(() => settled(way)).toBe(true);
        for (let press = 0; open(way); press += 1) {
          // A column a press at least, so no more presses than columns.
          expect(press).toBeLessThan(wells.length);
          const before = board.scrollLeft;
          await userEvent.click(onward(way) ?? document.body);
          await expect
            .poll(() => (way === 'end' ? board.scrollLeft - before : before - board.scrollLeft))
            .toBeGreaterThan(0);
          await expect.poll(() => settled(way)).toBe(true);
        }
      }
      expect(board.dataset['more']).toBe('end');
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('comes after the queue while it has anything, and is the page without one', async () => {
    show(BOARD, [sent]);
    await expect.element(page.getByRole('region', { name: 'Your applications 4' })).toBeVisible();
    expect(
      page
        .getByRole('heading', { level: 2 })
        .elements()
        .map((each) => each.textContent),
    ).toEqual(['Applying for you', 'Your applications 4']);
    root?.unmount();
    document.body.replaceChildren();

    show(BOARD);
    expect(
      page
        .getByRole('heading', { level: 2 })
        .elements()
        .map((each) => each.textContent),
    ).toEqual(['Your applications 4']);
  });

  it('leaves the page’s empty state with no application, and shows the queue alone without one', async () => {
    show([]);
    await expect.element(page.getByText('no applications yet.')).toBeVisible();
    root?.unmount();
    document.body.replaceChildren();

    show([], [sent]);
    await expect.element(page.getByRole('region', { name: 'Applying for you' })).toBeVisible();
    await expect
      .element(page.getByRole('heading', { name: /Your applications/ }))
      .not.toBeInTheDocument();
  });

  it('is drawn as it will be on an empty page: its seven stages, and what lands in two', async () => {
    show([]);
    const board = page.getByRole('region', { name: 'Your applications 0' });
    await expect.element(board).toBeVisible();
    expect(
      board
        .getByRole('heading', { level: 3 })
        .elements()
        .map((each) => each.textContent),
    ).toEqual([
      'Saved 0',
      'Applied 0',
      'Screening 0',
      'Interviewing 0',
      'Offer 0',
      'Rejected 0',
      'Withdrawn 0',
    ]);
    const lands = board.getByText('Jobs you save land here.');
    await expect.element(lands).toBeVisible();
    // Drawn over its well, not under it.
    const { left, top, width, height } = lands.element().getBoundingClientRect();
    expect(document.elementFromPoint(left + width / 2, top + height / 2)).toBe(lands.element());
    await expect
      .element(board.getByText('Send one with fillfree and it moves here by itself.'))
      .toBeVisible();
    // The two with something to say have the room, on one screen with the three to come.
    const [saved, applied, ...rest] = columnsOf(board).map(({ width }) => width);
    expect(applied).toBeCloseTo(saved ?? 0, 0);
    expect(rest.every((width) => width < (saved ?? 0) / 2)).toBe(true);
    // A card's slot over each of the two, hidden from screen readers, and nothing to download.
    const slots = board.element().querySelectorAll('[aria-hidden="true"][data-blank]');
    expect(slots).toHaveLength(2);
    expect(board.getByRole('button', { name: 'Download CSV' }).elements()).toHaveLength(0);
  });

  it('keeps its slots off a board with an application on it', async () => {
    show(BOARD.slice(0, 1));
    const board = page.getByRole('region', { name: /^Your applications 1/u });
    await expect.element(board).toBeVisible();
    expect(page.getByText('Jobs you save land here.').elements()).toHaveLength(0);
    expect(document.querySelectorAll('[data-blank]')).toHaveLength(0);
  });

  it('says where it can’t be read, with nothing to download', async () => {
    show('unread', [], { csv: () => Promise.resolve('') });

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'fillfree couldn’t read your applications.fillfree hasn’t deleted anything.',
      );
    await expect.element(page.getByRole('heading', { name: 'Your applications' })).toBeVisible();
    await expectReportIt('E153', 'applications');
    expect(page.getByRole('button', { name: 'Download CSV' }).elements()).toHaveLength(0);
  });

  it('shows no queue till the board is read, as the head grows with it, then both in their places', async () => {
    const { put } = show(undefined, [sent]);
    const queue = page.getByRole('region', { name: 'Applying for you' });
    await expect.element(page.getByText('Loading your applications')).toBeInTheDocument();
    await expect.element(queue).not.toBeInTheDocument();
    await expect.element(page.getByText('no applications yet.')).not.toBeInTheDocument();

    put(BOARD);
    await expect.element(queue).toBeVisible();
    await expect.element(page.getByRole('region', { name: 'Your applications 4' })).toBeVisible();
    await expect.element(page.getByText('Loading your applications')).not.toBeInTheDocument();
  });

  it('shows none of it till the weekly goal in the head is read', async () => {
    const goal = Promise.withResolvers<number | null>();
    show(BOARD, [sent], { goal: { read: () => goal.promise, keep: unused } });
    const board = page.getByRole('region', { name: 'Your applications 4' });
    await expect.element(page.getByText('Loading your applications')).toBeInTheDocument();
    await expect.element(board).not.toBeInTheDocument();

    goal.resolve(null);
    await expect.element(board).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Set a weekly goal' })).toBeVisible();
  });
});
