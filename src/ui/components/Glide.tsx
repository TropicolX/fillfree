import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import {
  AFTER_A_PRESS,
  around,
  cutOf,
  HAIR,
  numberOf,
  offsetOf,
  overlap,
  shortOf,
  tokenOf,
  type Box,
} from './glide-read';
import { timeOf } from './moment';

/*
 * What a press changes on a page goes from where it was to where it is (DESIGN.md section 5.4, "The
 * dashboard's changes move, never cut"). A scope keeps where each of its parts marked `data-glide`
 * was as it was last shown; once a part that changes has shown its change, each part that moved
 * glides from its old place to its new one, and one that's new fades up 4px once the parts in its
 * way have made its room: from nothing into room that was empty, and from `--arrival-opacity` where
 * a part gone was drawn, so no frame shows neither. One that takes another part's place under its
 * name, as a card in another column, is marked where it lands. One marked `data-opens`, new or
 * grown taller, is there at once instead and opens down with what's under it: a list shown whole. One
 * marked `data-spans` that's wider or narrower than it was, as a board's column with its first card,
 * has its end go from where it was to where it is as it glides. What moves in a scope with no
 * change, as what scrolls in it or is pinned as the page scrolls, is a frame of it, marked
 * `data-glide-frame`: its parts' places are read in it, and a part gone from one shown in another
 * under its name glides across. A glide still going when the page changes again carries on, or goes
 * on from where it's drawn. Only a change soon after a press moves, and only once the page's own
 * content is read: a page opening, or reading what it shows, is still.
 */

/**
 * Where a part is: against the nearest marked part it's `within`, else its `frame`, the scope
 * unless it's in one of the scope's own, so a scroll moves nothing; and its box in that frame, to
 * tell which parts are in a new one's way, and whether its width is one it `spans`. One marked
 * `data-fades-out` has where it's laid out in the element it's in as well, to be drawn there once
 * it's gone.
 */
interface Place {
  x: number;
  y: number;
  within: Element;
  frame: Element;
  box: Box;
  spans: boolean;
  out?: { holder: Element; left: number; top: number };
}

/**
 * A glide going: its animation, whether it fades the part in as well as moving it, whether it
 * `lands` the part in another's place, as a card going to another column, and whether the part
 * `opens` down to its foot rather than moving.
 */
interface Going {
  animation: Animation;
  fades: boolean;
  lands: boolean;
  opens?: boolean;
}

/** Whether two places differ by what can be seen. */
const apart = (one: Place, other: Place) =>
  Math.abs(one.x - other.x) > HAIR || Math.abs(one.y - other.y) > HAIR;

/**
 * The name a part is marked with, as `data-glide="<name>"`, if it has one: a part shown in the
 * place of one gone under the same name, as a step's edit form takes its row's, or a card shown in
 * another column, is that part.
 */
const nameOf = (part: Element) => {
  const name = part.getAttribute('data-glide');
  return name === null || name === '' || name === 'true' ? undefined : name;
};

/** Whether a part is in no other part, only its frame. */
const inNoOther = ({ within, frame }: Place) => within === frame;

/** `place` as it is against another frame, where the two are now. */
function inFrame(place: Place, frame: Element): Place {
  const from = place.frame.getBoundingClientRect();
  const to = frame.getBoundingClientRect();
  const x = from.left - to.left;
  const y = from.top - to.top;
  const { left, top } = place.box;
  return {
    ...place,
    x: place.x + x,
    y: place.y + y,
    within: frame,
    frame,
    box: { ...place.box, left: left + x, top: top + y },
  };
}

/** Whether two parts share any of their area, in one frame. */
const meet = (one: Place, other: Place) => one.frame === other.frame && overlap(one.box, other.box);

/**
 * Where `part`, now `at`, was as last shown: as itself, else, `byName`, as a part gone with its
 * name, in another frame too.
 */
function placeBefore(
  part: Element,
  at: Place,
  was: ReadonlyMap<Element, Place>,
  byName: boolean,
): Place | undefined {
  const place = was.get(part);
  const name = nameOf(part);
  if (place !== undefined || name === undefined || !byName) return place;
  for (const [other, before] of was) {
    if (other.isConnected || nameOf(other) !== name) continue;
    if (before.within === at.within) return before;
    if (inNoOther(before) && inNoOther(at) && before.frame.isConnected)
      return inFrame(before, at.frame);
  }
  return undefined;
}

/** Where `part` is laid out in `holder`, wherever that's drawn, with its own glide not counted in. */
function laidOut(part: Element, holder: Element): { left: number; top: number } {
  const at = part.getBoundingClientRect();
  const from = holder.getBoundingClientRect();
  const off = offsetOf(part);
  return { left: at.left - from.left - off.x, top: at.top - from.top - off.y };
}

/**
 * Where each marked part in `scope` is laid out, with no glide going counted in: its own, not
 * those of a scope inside it, which glides them itself, as a page's section holds the board, nor
 * one that isn't drawn, as one its room has no place for.
 */
function placesIn(scope: HTMLElement, going: ReadonlyMap<Element, Going>): Map<Element, Place> {
  const places = new Map<Element, Place>();
  // How far each part is drawn from its place in the scope; the page's order has what holds first.
  const drawnOff = new Map<Element, { x: number; y: number }>();
  for (const part of scope.querySelectorAll('[data-glide]')) {
    const holder = part.parentElement;
    if (holder?.closest('[data-glide-scope]') !== scope || !drawn(part)) continue;
    const own = holder.closest('[data-glide-frame]');
    const frame = own !== null && scope.contains(own) ? own : scope;
    const parent = holder.closest('[data-glide]');
    const within = parent !== null && frame.contains(parent) ? parent : frame;
    const origin = frame.getBoundingClientRect();
    const from = within === frame ? origin : within.getBoundingClientRect();
    const at = part.getBoundingClientRect();
    const off = going.has(part) ? offsetOf(part) : { x: 0, y: 0 };
    // A part it's in takes it along, so in the frame it's off by that one's way too.
    const along = drawnOff.get(within);
    const all = { x: off.x + (along?.x ?? 0), y: off.y + (along?.y ?? 0) };
    drawnOff.set(part, all);
    places.set(part, {
      x: at.left - from.left - off.x,
      y: at.top - from.top - off.y,
      within,
      frame,
      spans: part.hasAttribute('data-spans'),
      box: {
        left: at.left - origin.left - all.x,
        top: at.top - origin.top - all.y,
        // One on its way to its width is laid out as wide as it will be.
        width: at.width + (part.hasAttribute('data-spans') ? shortOf(part) : 0),
        height: at.height,
      },
      ...(part.hasAttribute('data-fades-out') ? { out: { holder, ...laidOut(part, holder) } } : {}),
    });
  }
  return places;
}

/**
 * Whether a scope or a part is drawn: inside a part of the page that's hidden, a scope's parts have
 * no places, and shown again they start from where they are then.
 */
const drawn = (each: Element) => each.getClientRects().length > 0;

/** How long a scope's parts take to move, and how long one that's new waits for its room. */
interface Pace {
  move: number;
  room: number;
}

/** Each pace's times, as `scope` has them. */
const paceOf = (pace: 'base' | 'slow', scope: Element): Pace =>
  pace === 'slow'
    ? { move: timeOf('--duration-slow', 320, scope), room: timeOf('--duration-base', 200, scope) }
    : { move: timeOf('--duration-base', 200, scope), room: timeOf('--duration-quick', 120, scope) };

/**
 * Glides `part` to its place from `from` against it, fading it on from `opacity`; `above` the
 * parts it passes, for one that left its place for another's, as a card for another column. One
 * that `travels` there goes at the move's easing; the rest make or close room at the entrance's,
 * fast at first, so the room a part left or needs never shows empty (DESIGN 5.4).
 */
function glideFrom(
  part: Element,
  from: { x: number; y: number },
  {
    opacity,
    above,
    travels,
    duration,
    scope,
  }: { opacity: number; above: boolean; travels: boolean; duration: number; scope: Element },
): Animation {
  const first: Keyframe = { transform: `translate(${String(from.x)}px, ${String(from.y)}px)` };
  const last: Keyframe = { transform: 'none' };
  if (opacity < 1) {
    first['opacity'] = opacity;
    last['opacity'] = 1;
  }
  if (above) {
    first['zIndex'] = 1;
    last['zIndex'] = 1;
  }
  const easing = tokenOf(scope, travels ? '--ease-in-out' : '--ease-out');
  return part.animate([first, last], { duration, easing });
}

/**
 * Fades in a part that's new, rising 4px, from `from`, after `wait`: how long the parts in its way
 * take to make its room, so it never shows over one still on its way out of it. With reduced motion
 * nothing moves, so it only fades in, at once.
 */
function fadeUp(
  part: Element,
  { still, wait, from }: { still: boolean; wait: number; from: number },
  scope: Element,
): Animation {
  return part.animate(
    still
      ? [{ opacity: from }, { opacity: 1 }]
      : [
          { opacity: from, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
    {
      duration: still
        ? timeOf('--duration-quick', 120, scope)
        : timeOf('--duration-base', 200, scope),
      delay: wait,
      fill: 'backwards',
      easing: tokenOf(scope, '--ease-out'),
    },
  );
}

/**
 * Draws a part that's gone where it was, in the element it was in, as it fades out: under the
 * parts coming over it, out of reach and out of the reading order, and marked as nothing, so it's
 * no part of the scope again.
 */
function fadeOut(part: Element, { box, out }: Place, scope: Element) {
  if (!(part instanceof HTMLElement) || out?.holder.isConnected !== true) return;
  part.inert = true;
  part.setAttribute('aria-hidden', 'true');
  for (const each of [part, ...part.querySelectorAll('[data-glide]')]) {
    each.removeAttribute('data-glide');
  }
  Object.assign(part.style, {
    position: 'absolute',
    inset: 'auto',
    boxSizing: 'border-box',
    width: `${String(box.width)}px`,
    height: `${String(box.height)}px`,
    margin: '0',
    zIndex: '0',
  });
  out.holder.prepend(part);
  // From where it falls in there, as an inset is from the nearest thing up the page that's placed
  // or, only for as long as it does, moves.
  const falls = laidOut(part, out.holder);
  part.style.translate = `${String(out.left - falls.left)}px ${String(out.top - falls.top)}px`;
  const animation = part.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: timeOf('--duration-quick', 120, scope),
    easing: tokenOf(scope, '--ease-out'),
    fill: 'forwards',
  });
  const away = () => {
    part.remove();
  };
  animation.addEventListener('finish', away);
  animation.addEventListener('cancel', away);
}

/** The parts on their way to a width, by what takes each there. */
const spanning = new WeakMap<Element, Animation>();

/**
 * Takes the end of `part`, laid out `width` wide where it was `before`, from where it's drawn to its
 * place, by a margin after it, so what's in it keeps to its own end all the way.
 */
function span(part: Element, before: number, width: number, duration: number, scope: Element) {
  const drawn = before - shortOf(part);
  spanning.get(part)?.cancel();
  const animation = part.animate(
    [{ marginInlineEnd: `${String(width - drawn)}px` }, { marginInlineEnd: '0px' }],
    { duration, easing: tokenOf(scope, '--ease-out') },
  );
  spanning.set(part, animation);
}

/** A glide started on a part. */
type Started = Going & { part: Element };

/**
 * Starts the glides from `was` to `places`: each part that moved goes from where it's drawn to its
 * place; one that's new fades in once what's in its way has moved, and one that took a smaller
 * one's place, or is marked to open, is there at once, opening to its height with what makes its
 * room. A part `carried`
 * there by a pointer and dropped is in its place at once, over any part still making its room.
 * What's started, whether any part moved, and the parts dropped, landed.
 */
function glidesFor(
  scope: Element,
  was: ReadonlyMap<Element, Place>,
  places: ReadonlyMap<Element, Place>,
  going: ReadonlyMap<Element, Going>,
  { carried, pace }: { carried: boolean; pace: 'base' | 'slow' },
): { started: Started[]; moved: boolean; landed: Element[] } {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { move, room } = paceOf(pace, scope);
  const started: Started[] = [];
  const added: Element[] = [];
  // Each part in a smaller one's place, and how much taller it is.
  const grown: { part: Element; by: number }[] = [];
  // Each part marked to open that's new, or taller than it's drawn, and by how much.
  const opened = new Map<Element, number>();
  const dropped: Element[] = [];
  // Each part that moved, from where to where: a new part anywhere it goes over waits for it.
  const left: { part: Element; frame: Element; from: Box; to: Box }[] = [];
  const opens = (part: Element) => !still && part.hasAttribute('data-opens');
  for (const [part, at] of places) {
    const before = placeBefore(part, at, was, !carried);
    if (
      !still &&
      before?.spans === true &&
      at.spans &&
      Math.abs(at.box.width - before.box.width) > HAIR
    ) {
      span(part, before.box.width, at.box.width, move, scope);
    }
    if (before === undefined) {
      if (carried && placeBefore(part, at, was, true) !== undefined) dropped.push(part);
      // One in a part that's new too comes in with it.
      else if (!places.has(at.within) || was.has(at.within)) {
        added.push(part);
      }
    } else if (
      opens(part) &&
      was.has(part) &&
      !apart(before, at) &&
      at.box.height !== before.box.height
    ) {
      // One opening already goes on from where its foot is drawn.
      const now = going.get(part);
      const drawn = before.box.height - (now?.opens === true ? cutOf(part) : 0);
      if (now?.opens === true) now.animation.cancel();
      if (at.box.height > drawn + HAIR) opened.set(part, at.box.height - drawn);
    } else if (!was.has(part) && !apart(before, at) && at.box.height > before.box.height + HAIR) {
      grown.push({ part, by: at.box.height - before.box.height });
    } else if (!still && apart(before, at)) {
      // One gliding already goes on from where it's drawn, faded in as far as it is; one whose
      // place didn't change keeps its glide as it was.
      const now = going.get(part);
      const off = now === undefined ? { x: 0, y: 0, opacity: 1 } : offsetOf(part);
      now?.animation.cancel();
      const fades = now?.fades === true;
      const lands = !was.has(part) || now?.lands === true;
      const animation = glideFrom(
        part,
        { x: before.x + off.x - at.x, y: before.y + off.y - at.y },
        {
          opacity: fades ? off.opacity : 1,
          above: !was.has(part),
          travels: lands,
          duration: move,
          scope,
        },
      );
      started.push({ part, animation, fades, lands });
      left.push({ part, frame: at.frame, from: before.box, to: at.box });
    }
  }
  // Not for one it's in, which takes it along.
  const waitFor = (part: Element) => {
    const at = places.get(part);
    if (at === undefined) return 0;
    const inWay = left.some(
      (each) =>
        each.frame === at.frame &&
        overlap(around(each.from, each.to), at.box) &&
        !each.part.contains(part),
    );
    return inWay ? room : 0;
  };
  // Where each part gone was, or one now hidden, as "None yet" where a card comes: one new there
  // shows from the start.
  const gone = [...was].filter(([part]) => !places.has(part)).map(([, before]) => before);
  // One new past where an opening part's foot was comes in with it.
  const comesWith = (part: Element) => {
    const at = places.get(part);
    const list = at === undefined ? undefined : places.get(at.within)?.box;
    const by = at === undefined ? undefined : opened.get(at.within);
    if (at === undefined || list === undefined || by === undefined) return false;
    return at.box.top > list.top + list.height - by - HAIR;
  };
  // One marked to open does, unless a part over it goes to under it, across it: it fades in after.
  const crossed = ({ frame, box }: Place) =>
    left.some(
      ({ from, to, ...each }) =>
        each.frame === frame &&
        from.top < box.top - HAIR &&
        to.top > box.top + HAIR &&
        overlap(around(from, to), box),
    );
  for (const part of added) {
    const at = places.get(part);
    if (opens(part) && at !== undefined && !crossed(at)) opened.set(part, at.box.height);
  }
  const fading = added.filter((part) => !opened.has(part) && !comesWith(part));
  const arrivals = fading.map((part) => {
    const wait = waitFor(part);
    const at = places.get(part);
    const replaces = wait === 0 && at !== undefined && gone.some((each) => meet(each, at));
    return { part, wait, over: replaces ? at : undefined };
  });
  if (!still) {
    for (const [part, before] of was) {
      // One in a part that's gone too goes with it; and one whose place another takes at once goes
      // at once, or its words would show through the other's. One in another part isn't there yet
      // where that part is on its way, so only one beside it takes its place. One only hidden is
      // still the page's, and is left to it.
      const alone = inNoOther(before) || places.has(before.within);
      const taken = arrivals.some(
        ({ over }) => over?.within === before.within && overlap(over.box, before.box),
      );
      if (!part.isConnected && alone && !taken) fadeOut(part, before, scope);
    }
  }
  const arrival = numberOf(scope, '--arrival-opacity', 0.4);
  for (const { part, wait, over } of arrivals) {
    const from = over === undefined ? 0 : arrival;
    const animation = fadeUp(part, { still, wait, from }, scope);
    started.push({ part, animation, fades: true, lands: false });
  }
  // One in a smaller one's place shows at once, as it took that one's place, and opens from that
  // one's height to its own as what has to move out of its way does, at its pace: its foot goes
  // down with them, so it never covers one on its way and nothing shows where the smaller one was.
  // Over them still, with a ring's room on its other sides, so nothing of its own is cut but its
  // foot.
  const ring = numberOf(scope, '--focus-width', 2) + numberOf(scope, '--focus-offset', 2);
  const side = `-${String(ring)}px`;
  const openTo = (part: Element, by: number, over: Keyframe) =>
    part.animate(
      [
        { ...over, clipPath: `inset(${side} ${side} ${String(by)}px)` },
        { ...over, clipPath: `inset(${side} ${side} 0px)` },
      ],
      { duration: move, easing: tokenOf(scope, '--ease-out') },
    );
  for (const { part, by } of grown) {
    if (waitFor(part) === 0) continue;
    started.push({ part, animation: openTo(part, by, { zIndex: 1 }), fades: false, lands: false });
  }
  // One marked to open does the same, over nothing, as what's under it goes down with its foot.
  for (const [part, by] of opened) {
    started.push({
      part,
      animation: openTo(part, by, {}),
      fades: false,
      lands: false,
      opens: true,
    });
  }
  // One dropped has landed, and stays over the parts making its room until they're there. Under
  // reduced motion none moves, so it's just there.
  const landed = still ? [] : dropped;
  for (const part of landed) {
    const animation = part.animate([{ zIndex: 1 }, { zIndex: 1 }], { duration: move });
    started.push({ part, animation, fades: false, lands: false });
  }
  return { started, moved: left.length > 0, landed };
}

/** Parts marked as landed whose mark is waiting for its look to end. */
const landing = new WeakSet<Element>();

/**
 * Marks `part` as just landed in another's place, `data-landed`, for its scope's look to show
 * where (a board card's highlighter band); the mark goes as that look's animation ends, or, where
 * its look has none, as the part next sets off. Marked again while it shows, it carries on: taking
 * the mark off to start it again would cancel it, and a cancel fired a frame later could take the
 * new mark with it.
 */
export function land(part: Element) {
  part.setAttribute('data-landed', '');
  if (landing.has(part)) return;
  landing.add(part);
  const off = (event: Event) => {
    if (event.target !== part) return;
    part.removeAttribute('data-landed');
    landing.delete(part);
    part.removeEventListener('animationend', off);
  };
  part.addEventListener('animationend', off);
}

/**
 * Lands `part` once what it's coming in by is done, so the mark isn't spent while it fades in:
 * something a press added, such as an employer in the feed's list. Called as it's shown, it waits
 * for its scope's glide, which starts as a microtask.
 */
export async function landOnceIn(part: Element): Promise<void> {
  await Promise.resolve();
  try {
    await Promise.all(part.getAnimations().map((each) => each.finished));
  } catch {
    return; // Moved again on its way in, or gone.
  }
  land(part);
}

/** What a scope gives the components in it. */
interface InScope {
  /** Glides its parts, once the showing is done. */
  settle: () => void;
  /** Counts what shows next as the press's. */
  arrives: () => void;
}

const Scope = createContext<InScope>({ settle: () => undefined, arrives: () => undefined });

/** Whether two lists hold the same things. */
const same = (one: readonly unknown[], other: readonly unknown[]) =>
  one.length === other.length && one.every((each, at) => Object.is(each, other[at]));

/** Nothing told apart: any change of the page's moves its parts. */
const ANY: readonly unknown[] = [];

/** A scope as last shown. */
interface Shown {
  /** Where its parts were, and how tall it was. */
  places: Map<Element, Place>;
  height: number;
  /** Whether its content was read then, and what it was of. */
  ready: boolean;
  of: readonly unknown[];
}

/**
 * Where the parts that glide are, as a box: `ready` once what it shows is read, so reading it moves
 * nothing. Its parts move at the base duration, or at the slow one for a part that travels further.
 */
export function GlideScope({
  className,
  hidden,
  ready,
  pace = 'base',
  of = ANY,
  children,
}: {
  className?: string | undefined;
  /** Hidden while the page shows something else in its place. */
  hidden?: boolean | undefined;
  ready: boolean;
  pace?: 'base' | 'slow';
  /**
   * What its parts are of, where they can change with none of it changing: a long list draws more
   * rows as it scrolls. Then only a change to one of these moves them.
   */
  of?: readonly unknown[];
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<Shown | undefined>(undefined);
  const pressed = useRef(Number.NEGATIVE_INFINITY);
  // When a pointer last dropped something carried in it: a press too, and the last one when its
  // change shows. What it carried is where it was dropped, so it lands there, not travels.
  const dropped = useRef(Number.NEGATIVE_INFINITY);
  const gliding = useRef(new Map<Element, Going>());
  const readyNow = useRef(ready);
  const paceNow = useRef(pace);
  const ofNow = useRef(of);

  useEffect(() => {
    const press = () => {
      pressed.current = performance.now();
    };
    addEventListener('pointerdown', press, true);
    addEventListener('keydown', press, true);
    const scope = box.current;
    const drop = () => {
      pressed.current = performance.now();
      dropped.current = pressed.current;
    };
    scope?.addEventListener('drop', drop, true);
    // A window made wider or narrower moves its parts with no change to glide: they're read again,
    // and its height, so it's never held taller than it was shown.
    const resized = new ResizeObserver(() => {
      if (scope === null) return;
      shown.current = drawn(scope)
        ? {
            ready: shown.current?.ready ?? readyNow.current,
            of: shown.current?.of ?? ofNow.current,
            places: placesIn(scope, gliding.current),
            height: scope.getBoundingClientRect().height,
          }
        : undefined;
    });
    if (scope !== null) resized.observe(scope);
    return () => {
      removeEventListener('pointerdown', press, true);
      removeEventListener('keydown', press, true);
      scope?.removeEventListener('drop', drop, true);
      resized.disconnect();
    };
  }, []);

  /** Glides once its parts are shown. */
  const glide = useCallback(() => {
    const scope = box.current;
    if (scope === null) return;
    if (!drawn(scope)) {
      shown.current = undefined;
      return;
    }
    const going = gliding.current;
    for (const [part, each] of going) {
      if (!scope.contains(part)) {
        each.animation.cancel();
        going.delete(part);
      }
    }
    // A height it's kept at while its parts glide is let go, to read the one layout gives it.
    let keep = Number.parseFloat(scope.style.minHeight) || 0;
    scope.style.minHeight = '';
    const was = shown.current;
    const places = placesIn(scope, going);
    const height = scope.getBoundingClientRect().height;
    shown.current = { places, height, ready: readyNow.current, of: ofNow.current };
    const changed = was !== undefined && (ofNow.current === ANY || !same(was.of, ofNow.current));
    if (was?.ready === true && changed && performance.now() - pressed.current <= AFTER_A_PRESS) {
      // Shorter now, it's as tall as it was while its glides go, so its frames are read there.
      const held = Math.max(keep, was.height);
      if (held > height + HAIR) scope.style.minHeight = `${String(held)}px`;
      const { started, moved, landed } = glidesFor(scope, was.places, places, going, {
        carried: dropped.current === pressed.current,
        pace: paceNow.current,
      });
      for (const part of landed) land(part);
      for (const { part, ...each } of started) {
        const { animation, lands } = each;
        going.set(part, each);
        // On its way again, it's marked again where it lands.
        if (lands) part.removeAttribute('data-landed');
        animation.addEventListener('finish', () => {
          if (going.get(part) === each) going.delete(part);
          if (going.size === 0) scope.style.minHeight = '';
          if (lands) land(part);
        });
      }
      // One cancelled with nothing in its place, as a list closed on its way open, never finishes.
      for (const [part, { animation }] of going) {
        if (animation.playState === 'idle') going.delete(part);
      }
      if (moved) keep = held;
    }
    // Shorter now, it keeps its height until its parts are in place, so none is cut off on its
    // way.
    scope.style.minHeight = going.size > 0 && keep > height + HAIR ? `${String(keep)}px` : '';
  }, []);

  /**
   * Glides once a showing is done: as a microtask, after every part's effects for it and before
   * it's drawn, so a showing several parts call it for reads every place once.
   */
  const queued = useRef(false);
  const settle = useCallback(() => {
    if (queued.current) return;
    queued.current = true;
    queueMicrotask(() => {
      queued.current = false;
      glide();
    });
  }, [glide]);

  const arrives = useCallback(() => {
    pressed.current = performance.now();
  }, []);
  const inScope = useMemo(() => ({ settle, arrives }), [settle, arrives]);

  // Whether the content is read, as the showing's glide (queued after these effects) finds it:
  // the showing that reads it glides from places taken before it was, so it moves nothing.
  useLayoutEffect(() => {
    readyNow.current = ready;
    paceNow.current = pace;
    ofNow.current = of;
  });
  useLayoutEffect(settle);

  return (
    <Scope value={inScope}>
      <div ref={box} className={className} hidden={hidden} data-glide-scope>
        {children}
      </div>
    </Scope>
  );
}

/**
 * Glides its scope's parts each time the component calling it shows a change. What it gives back
 * is for something a press asked for that can take longer than a press counts for, as an employer
 * whose board is asked first: called just before it's shown, it moves as the press's own.
 */
export function useGlide(): () => void {
  const { settle, arrives } = useContext(Scope);
  useLayoutEffect(settle);
  return arrives;
}
