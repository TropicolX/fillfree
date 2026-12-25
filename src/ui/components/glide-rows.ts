import { AFTER_A_PRESS, HAIR, numberOf, offsetOf, overlap, tokenOf, type Box } from './glide-read';
import { timeOf } from './moment';

/*
 * The side panel's one column, moved by a press (DESIGN.md section 5.4, "The panel's presses move
 * too"). Its rows are its children, and those of any part in it marked `data-glide-rows`. A row
 * that grows or shrinks sends the rows under it to their new places, opening to its new foot as
 * they go; one that takes another's place comes in from the right, or from the left where the
 * person is going back; one that comes into empty room fades up. Where a view of rows takes
 * another's place, a row both have under one name (`data-glide="<name>"`) is the same row, and only
 * the rest come in. It watches the column itself, so whatever is drawn in it moves the same way,
 * with nothing to call. Only a press moves anything: not the page beside the panel changing, not a
 * box growing as they type, and nothing with reduced motion.
 *
 * A way in on the dashboard asks a thing at a time in one column too, and moves the same (DESIGN
 * 7, "A way in moves, and shows what it makes"). It's a part of its page, so it keeps its height
 * till its rows are in place (`keepsHeight`); and its card has an edge of its own, so though it
 * holds rows it opens to its new foot itself (`data-edged`), and its edge, which it draws behind
 * them as its `::before`, comes down or up to that foot with them. A profile's lines open into their
 * fields the same way (DESIGN 7, "A line opens into its fields"), at the slow pace, as what opens
 * is half a window tall.
 */

const HOLDS_ROWS = '[data-glide-rows]';
const ROWS = `${HOLDS_ROWS} > *`;

/** How far to the side a row that takes another's place starts: inside a card's own padding. */
const ASIDE = '--space-3';

/** Where a row was drawn, as last read. */
interface Place {
  /** Against the row it's `within`, else the column, so a scroll moves nothing. */
  x: number;
  y: number;
  within: Element;
  /** Against the window: where a row pinned to its edge is, however the column scrolls. */
  fromLeft: number;
  fromTop: number;
  pinned: boolean;
  /** Against the column, to tell which rows are in another's way. */
  box: Box;
}

/** A row on its way: its animation, and whether it fades it in as well. */
interface Going {
  animation: Animation;
  fades: boolean;
}

/** A row in its place, whole. */
const SHOWN = { opacity: 1, transform: 'none' };

const footOf = ({ top, height }: Box) => top + height;

/**
 * How far down a row's foot is from where it was: in the row it's within, so one that only rode
 * down with it hasn't grown, and by the column where it was in another view.
 */
const grownBy = (now: Place, was: Place) =>
  now.within === was.within
    ? now.y + now.box.height - (was.y + was.box.height)
    : footOf(now.box) - footOf(was.box);

/** Where each row in `column` is laid out, whatever is moving it now left out. */
function placesIn(column: Element): Map<Element, Place> {
  const places = new Map<Element, Place>();
  const origin = column.getBoundingClientRect();
  for (const row of column.querySelectorAll(ROWS)) {
    if (row.getClientRects().length === 0) continue;
    const holder = row.parentElement?.closest(ROWS);
    const within =
      holder !== null && holder !== undefined && column.contains(holder) ? holder : column;
    const from = within === column ? origin : within.getBoundingClientRect();
    const at = row.getBoundingClientRect();
    const off = offsetOf(row);
    places.set(row, {
      x: at.left - from.left - off.x,
      y: at.top - from.top - off.y,
      within,
      fromLeft: at.left - off.x,
      fromTop: at.top - off.y,
      pinned: row.hasAttribute('data-pinned'),
      box: {
        left: at.left - origin.left - off.x,
        top: at.top - origin.top - off.y,
        width: at.width,
        height: at.height,
      },
    });
  }
  return places;
}

/**
 * How far `now` is from where the row was: by the window where it's pinned, before or now, and by
 * the column where it was in another view.
 */
function movedFrom(before: Place, now: Place): { x: number; y: number } {
  let by = { x: before.x - now.x, y: before.y - now.y };
  if (before.pinned || now.pinned)
    by = { x: before.fromLeft - now.fromLeft, y: before.fromTop - now.fromTop };
  else if (before.within !== now.within)
    by = { x: before.box.left - now.box.left, y: before.box.top - now.box.top };
  // A place read under a glide comes back a hair off the one it was read at.
  return { x: Math.abs(by.x) > HAIR ? by.x : 0, y: Math.abs(by.y) > HAIR ? by.y : 0 };
}

/** How many steps into the panel a row is (`data-depth`): one less than what it replaces goes back. */
const depthOf = (row: Element) => Number(row.getAttribute('data-depth') ?? 0);

/** How much of their area two boxes share. */
function shared(one: Box, other: Box): number {
  if (!overlap(one, other)) return 0;
  const wide =
    Math.min(one.left + one.width, other.left + other.width) - Math.max(one.left, other.left);
  return wide * (Math.min(footOf(one), footOf(other)) - Math.max(one.top, other.top));
}

/** The row gone whose place `now` takes: the one it covers most of, among the same rows. */
function replacedBy(now: Place, gone: readonly Gone[]): Gone | undefined {
  let most: { each: Gone; by: number } | undefined;
  for (const each of gone) {
    if (each[1].within !== now.within) continue;
    const by = shared(each[1].box, now.box);
    if (by > (most?.by ?? 0)) most = { each, by };
  }
  return most?.each;
}

const holdsRows = (row: Element) => row.matches(HOLDS_ROWS);
const isEdged = (row: Element) => row.hasAttribute('data-edged');

/** The animation bringing a row's edge to its foot, if one is. */
const edges = new WeakMap<Element, Animation>();

/**
 * Brings an edged row's edge, its `::before`, to its new foot from where it's drawn, now the row is
 * `by` taller: the rows under one on their way up are inside it all the way, and its corners are
 * its own.
 */
function moveEdge(row: Element, by: number, timing: KeyframeAnimationOptions) {
  const foot = () => Number.parseFloat(getComputedStyle(row, '::before').bottom) || 0;
  const drawn = foot();
  edges.get(row)?.cancel();
  const rest = foot();
  const bottom = (at: number) => ({ bottom: `${String(at)}px` });
  edges.set(
    row,
    row.animate([bottom(drawn + by), bottom(rest)], { ...timing, pseudoElement: '::before' }),
  );
}

/** A row gone, with where it was. */
type Gone = readonly [Element, Place];

/**
 * Each view of rows that took another's place, with the one it took: only the rows come in, so one
 * with an edge of its own has to have taken such a one's place, or its ground would be there before
 * them.
 */
function viewsIn(
  now: ReadonlyMap<Element, Place>,
  was: ReadonlyMap<Element, Place>,
  gone: readonly Gone[],
): Map<Element, Element> {
  const views = new Map<Element, Element>();
  for (const [row, at] of now) {
    if (was.has(row) || !holdsRows(row)) continue;
    const old = replacedBy(at, gone)?.[0];
    if (old !== undefined && holdsRows(old) && (isEdged(old) || !isEdged(row))) views.set(row, old);
  }
  return views;
}

/** What one change moves: the rows before and after it, those gone, and the views that swapped. */
interface Change {
  was: ReadonlyMap<Element, Place>;
  now: ReadonlyMap<Element, Place>;
  gone: readonly Gone[];
  views: ReadonlyMap<Element, Element>;
}

/** Where `row` was: as itself, else as the row of its name in the view its own took the place of. */
function placeBefore(row: Element, at: Place, { was, gone, views }: Change): Place | undefined {
  const name = row.getAttribute('data-glide');
  const old = views.get(at.within);
  if (was.has(row) || name === null || old === undefined) return was.get(row);
  return gone.find(
    ([other, { within }]) => within === old && other.getAttribute('data-glide') === name,
  )?.[1];
}

/**
 * How a new row comes in: aside of its place, from the side it comes from; faded up; or not here,
 * as it comes with the view it's in, or is pinned to the window's edge, over what's under it.
 */
function wayIn(
  row: Element,
  at: Place,
  change: Change,
): { from?: Place; side: number } | undefined {
  const { was, gone, views } = change;
  const sideOf = (one: Element, other: Element) => (depthOf(one) < depthOf(other) ? -1 : 1);
  if (at.pinned || views.has(row)) return undefined;
  const view = views.get(at.within);
  if (view !== undefined) return { side: sideOf(at.within, view) };
  if (change.now.has(at.within) && !was.has(at.within)) return undefined;
  const old = replacedBy(at, gone);
  return old === undefined ? { side: 0 } : { from: old[1], side: sideOf(row, old[0]) };
}

/** Moves `column`'s rows from `was` to `now`, those on their way already from where they're drawn. */
function moveRows(
  column: Element,
  change: Change,
  going: Map<Element, Going>,
  { pace, settled }: { pace: Pace; settled: () => void },
) {
  const duration =
    pace === 'slow'
      ? timeOf('--duration-slow', 320, column)
      : timeOf('--duration-base', 200, column);
  const easing = tokenOf(column, '--ease-out');
  const start = (row: Element, [first, last]: [Keyframe, Keyframe], fades: boolean, delay = 0) => {
    const animation = row.animate([first, last], { duration, easing, delay, fill: 'backwards' });
    const mine = { animation, fades };
    going.set(row, mine);
    animation.addEventListener('finish', () => {
      if (going.get(row) === mine) going.delete(row);
      if (going.size === 0) settled();
    });
  };

  // Where each row that moves was: one new there waits for it to go.
  const left: Box[] = [];
  const rest: { row: Element; at: Place; before: Place | undefined }[] = [];
  for (const [row, at] of change.now) {
    const before = placeBefore(row, at, change);
    const by = before === undefined ? { x: 0, y: 0 } : movedFrom(before, at);
    if (before === undefined || (by.x === 0 && by.y === 0)) {
      rest.push({ row, at, before });
      continue;
    }
    left.push(before.box);
    const last = going.get(row);
    const off = last === undefined ? { x: 0, y: 0, opacity: 1 } : offsetOf(row);
    last?.animation.cancel();
    const first: Keyframe = {
      transform: `translate(${String(by.x + off.x)}px, ${String(by.y + off.y)}px)`,
    };
    if (last?.fades === true) start(row, [{ ...first, opacity: off.opacity }, SHOWN], true);
    else start(row, [first, { transform: 'none' }], false);
  }
  const inTheWay = (box: Box) => left.some((each) => overlap(each, box));

  // Opened from another foot to its own, over the rows on their way out of its room, with a ring's
  // room on its other sides, so nothing of its own is cut but its foot.
  const ring = numberOf(column, '--focus-width', 2) + numberOf(column, '--focus-offset', 2);
  const opening = (at: Place, was: Place | undefined): [Keyframe, Keyframe] | undefined => {
    const by = was === undefined ? 0 : grownBy(at, was);
    if (by <= HAIR || !inTheWay(at.box)) return undefined;
    const cut = (px: number) => `inset(-${String(ring)}px -${String(ring)}px ${String(px)}px)`;
    return [
      { zIndex: 1, clipPath: cut(by) },
      { zIndex: 1, clipPath: cut(0) },
    ];
  };

  for (const [row, at] of change.now) {
    const before = change.was.get(row);
    const by = before === undefined ? 0 : at.box.height - before.box.height;
    if (isEdged(row) && Math.abs(by) > HAIR) moveEdge(row, by, { duration, easing });
  }

  const aside = numberOf(column, ASIDE, 12);
  const arrival = numberOf(column, '--arrival-opacity', 0.4);
  for (const { row, at, before } of rest) {
    if (before !== undefined) {
      // As it was, unless it grew where it is, and holds no rows to make that room themselves, or
      // has an edge of its own that would show over the rows on their way out of it.
      const held = holdsRows(row) || row.querySelector(HOLDS_ROWS) !== null;
      if (going.has(row) || (held && !isEdged(row))) continue;
      const opened = opening(at, before);
      if (opened !== undefined) start(row, opened, false);
      continue;
    }
    const way = wayIn(row, at, change);
    if (way === undefined) continue;
    const opened = opening(at, way.from);
    // One that brings itself in, as a card does, isn't brought in twice.
    if (row.getAnimations().length > 0) {
      if (opened !== undefined) start(row, opened, false);
      continue;
    }
    // Unless it opens over them, it isn't there till the rows in its way have left its room.
    const waits = opened === undefined && inTheWay(at.box);
    const [first, last] = opened ?? [{}, {}];
    const from: Keyframe =
      way.side === 0
        ? { opacity: 0, transform: 'translateY(4px)' }
        : {
            opacity: waits ? 0 : arrival,
            transform: `translateX(${String(way.side * aside)}px)`,
          };
    const wait = waits ? timeOf('--duration-quick', 120, column) : 0;
    start(
      row,
      [
        { ...first, ...from },
        { ...last, ...SHOWN },
      ],
      true,
      wait,
    );
  }
}

/** What words go into: an input that's ticked, slid or given a file is pressed by its keys. */
const TYPED_INTO =
  'textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"])';

/** The keys that do something from a box: Enter keeps what's in it, Escape leaves it. */
const PRESSES = new Set(['Enter', 'Escape']);

/** Whether a key is part of typing into a box, whose growing under their hands isn't a press. */
const isTyping = ({ target, key }: KeyboardEvent) =>
  !PRESSES.has(key) && target instanceof Element && target.matches(TYPED_INTO);

/** How long rows take to move: the base duration, or the slow one for those that travel further. */
type Pace = 'base' | 'slow';

/**
 * Moves `column`'s rows at each press that changes them, until what it returns is called. One that
 * `keepsHeight` is as tall as it was till they're in place where it's shorter now, so what's drawn
 * round it, as a page's panel, never leaves one on its way outside it.
 */
export function glideRows(
  column: HTMLElement,
  { keepsHeight = false, pace = 'base' }: { keepsHeight?: boolean; pace?: Pace } = {},
): () => void {
  const going = new Map<Element, Going>();
  let pressed = Number.NEGATIVE_INFINITY;
  let shown = { places: new Map<Element, Place>(), width: 0, height: 0 };
  const letGo = () => {
    if (keepsHeight) column.style.minHeight = '';
  };
  const read = () => {
    const places = placesIn(column);
    for (const row of shown.places.keys()) if (!places.has(row)) sizes.unobserve(row);
    for (const row of places.keys()) if (!shown.places.has(row)) sizes.observe(row);
    shown = { places, width: column.clientWidth, height: column.getBoundingClientRect().height };
  };
  // Called before what changed is drawn: as the page's parts change, and as a row changes size.
  const change = () => {
    const was = shown;
    letGo();
    read();
    for (const row of going.keys()) if (!shown.places.has(row)) going.delete(row);
    if (performance.now() - pressed > AFTER_A_PRESS || shown.width !== was.width) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const now = shown.places;
    const gone = [...was.places].filter(([row]) => !now.has(row));
    const views = viewsIn(now, was.places, gone);
    moveRows(column, { was: was.places, now, gone, views }, going, { pace, settled: letGo });
    if (!keepsHeight || going.size === 0 || shown.height >= was.height) return;
    column.style.minHeight = `${String(was.height)}px`;
    shown.height = was.height;
  };
  const sizes = new ResizeObserver(change);
  const parts = new MutationObserver(change);
  // Read again at the press: a row pinned to the window's edge has moved with each scroll since.
  const press = (event: Event) => {
    if (event instanceof KeyboardEvent && isTyping(event)) {
      pressed = Number.NEGATIVE_INFINITY;
      return;
    }
    pressed = performance.now();
    read();
  };
  read();
  parts.observe(column, { childList: true, subtree: true });
  addEventListener('pointerdown', press, true);
  addEventListener('keydown', press, true);
  return () => {
    sizes.disconnect();
    parts.disconnect();
    removeEventListener('pointerdown', press, true);
    removeEventListener('keydown', press, true);
  };
}

/** The ref of a profile's column: its lines open and close at each press while it's there. */
export const opensLines = (column: HTMLElement | null) =>
  column === null ? undefined : glideRows(column, { keepsHeight: true, pace: 'slow' });
