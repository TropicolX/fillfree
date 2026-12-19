import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { timeOf } from './moment';

/*
 * What a press changes on a page goes from where it was to where it is (DESIGN.md section 5.4, "The
 * dashboard's changes move, never cut"). A scope keeps where each of its parts marked `data-glide`
 * was as it was last shown; once a part that changes has shown its change, each part that moved
 * glides from its old place to its new one, and one that's new fades up 4px once the parts in its
 * way have made its room: from nothing into room that was empty, and from `--arrival-opacity` where
 * a part gone was drawn, so no frame shows neither. One that takes another part's place under its
 * name, as a card in another column, is marked where it lands. A glide still going when the page
 * changes again carries on, or goes on from where it's drawn. Only a change soon after a press
 * moves, and only once the page's own content is read: a page opening, or reading what it shows, is
 * still.
 */

/** How long after a press what changes on the page is taken as the press's. */
const AFTER_A_PRESS = 2000;

/** A part's box against its scope's. */
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where a part is: against the nearest marked part it's `within`, else the scope, so a scroll moves
 * nothing; and its box, to tell which parts are in a new one's way.
 */
interface Place {
  x: number;
  y: number;
  within: Element;
  box: Box;
}

/**
 * A glide going: its animation, whether it fades the part in as well as moving it, and whether it
 * `lands` the part in another's place, as a card going to another column.
 */
interface Going {
  animation: Animation;
  fades: boolean;
  lands: boolean;
}

/** How far a glide going has its part from its place, and how far faded in, as it is drawn now. */
function offsetOf(part: Element): { x: number; y: number; opacity: number } {
  const style = getComputedStyle(part);
  const { e, f } =
    style.transform === 'none' ? { e: 0, f: 0 } : new DOMMatrixReadOnly(style.transform);
  return { x: e, y: f, opacity: Number(style.opacity) };
}

/**
 * Whether two places differ by what can be seen: a place read under a glide going comes back a
 * hair off the one it was read at.
 */
const apart = (one: Place, other: Place) =>
  Math.abs(one.x - other.x) > 0.5 || Math.abs(one.y - other.y) > 0.5;

/** Whether two boxes share any of their area. */
const overlap = (one: Box, other: Box) =>
  one.left < other.left + other.width &&
  other.left < one.left + one.width &&
  one.top < other.top + other.height &&
  other.top < one.top + one.height;

/**
 * The name a part is marked with, as `data-glide="<name>"`, if it has one: a part shown in the
 * place of one gone under the same name, as a step's edit form takes its row's, or a card shown in
 * another column, is that part.
 */
const nameOf = (part: Element) => {
  const name = part.getAttribute('data-glide');
  return name === null || name === '' || name === 'true' ? undefined : name;
};

/**
 * Where `part`, now `at`, was as last shown: as itself, else, `byName`, as a part gone with its
 * name.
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
    if (!other.isConnected && before.within === at.within && nameOf(other) === name) return before;
  }
  return undefined;
}

/**
 * Where each marked part in `scope` is laid out, with no glide going counted in: its own, not
 * those of a scope inside it, which glides them itself, as a page's section holds the board.
 */
function placesIn(scope: HTMLElement, going: ReadonlyMap<Element, Going>): Map<Element, Place> {
  const places = new Map<Element, Place>();
  const origin = scope.getBoundingClientRect();
  for (const part of scope.querySelectorAll('[data-glide]')) {
    const holder = part.parentElement;
    if (holder?.closest('[data-glide-scope]') !== scope) continue;
    const parent = holder.closest('[data-glide]');
    const within = parent !== null && scope.contains(parent) ? parent : scope;
    const from = within === scope ? origin : within.getBoundingClientRect();
    const at = part.getBoundingClientRect();
    const off = going.has(part) ? offsetOf(part) : { x: 0, y: 0 };
    places.set(part, {
      x: at.left - from.left - off.x,
      y: at.top - from.top - off.y,
      within,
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
 * Whether `scope` is drawn: inside a part of the page that's hidden, its parts have no places, and
 * shown again they start from where they are then.
 */
const drawn = (scope: Element) => scope.getClientRects().length > 0;

/** A design token's value, as `scope` has it. */
const tokenOf = (scope: Element, name: string) =>
  getComputedStyle(scope).getPropertyValue(name).trim();

/** A design token's number, as `scope` has it, or `otherwise` where it has none. */
function numberOf(scope: Element, name: string, otherwise: number): number {
  const value = Number.parseFloat(tokenOf(scope, name));
  return Number.isNaN(value) ? otherwise : value;
}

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

/** A glide started on a part. */
type Started = Going & { part: Element };

/**
 * Starts the glides from `was` to `places`: each part that moved goes from where it's drawn to its
 * place; one that's new fades in once what's in its way has moved, and one that took a smaller
 * one's place is there at once, opening to its height with what makes its room. A part `carried`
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
  const dropped: Element[] = [];
  // Where each part that moved was: a new part there waits for it to go.
  const left: Box[] = [];
  for (const [part, at] of places) {
    const before = placeBefore(part, at, was, !carried);
    if (before === undefined) {
      if (carried && placeBefore(part, at, was, true) !== undefined) dropped.push(part);
      else added.push(part);
    } else if (!was.has(part) && !apart(before, at) && at.box.height > before.box.height + 0.5) {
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
      left.push(before.box);
    }
  }
  const waitFor = (part: Element) => {
    const box = places.get(part)?.box;
    return box !== undefined && left.some((each) => overlap(each, box)) ? room : 0;
  };
  // Where each part gone was, as "None yet" where a card comes: one new there shows from the start.
  const gone = [...was].filter(([part]) => !places.has(part)).map(([, before]) => before.box);
  const arrival = numberOf(scope, '--arrival-opacity', 0.4);
  for (const part of added) {
    const wait = waitFor(part);
    const box = places.get(part)?.box;
    const replaces = wait === 0 && box !== undefined && gone.some((each) => overlap(each, box));
    const animation = fadeUp(part, { still, wait, from: replaces ? arrival : 0 }, scope);
    started.push({ part, animation, fades: true, lands: false });
  }
  // One in a smaller one's place shows at once, as it took that one's place, and opens from that
  // one's height to its own as what has to move out of its way does, at its pace: its foot goes
  // down with them, so it never covers one on its way and nothing shows where the smaller one was.
  // Over them still, with a ring's room on its other sides, so nothing of its own is cut but its
  // foot.
  const ring = numberOf(scope, '--focus-width', 2) + numberOf(scope, '--focus-offset', 2);
  for (const { part, by } of grown) {
    if (waitFor(part) > 0) {
      const room = `-${String(ring)}px`;
      const animation = part.animate(
        [
          { zIndex: 1, clipPath: `inset(${room} ${room} ${String(by)}px)` },
          { zIndex: 1, clipPath: `inset(${room} ${room} 0px)` },
        ],
        { duration: move, easing: tokenOf(scope, '--ease-out') },
      );
      started.push({ part, animation, fades: false, lands: false });
    }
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

const Settle = createContext<() => void>(() => undefined);

/** Runs `done` once no part in the scope is on its way to another's place: at once outside one. */
const Landed = createContext<(done: () => void) => void>((done) => {
  done();
});

/**
 * Where the parts that glide are, as a box: `ready` once what it shows is read, so reading it moves
 * nothing. Its parts move at the base duration, or at the slow one for a part that travels further.
 */
export function GlideScope({
  className,
  hidden,
  ready,
  pace = 'base',
  children,
}: {
  className?: string | undefined;
  /** Hidden while the page shows something else in its place. */
  hidden?: boolean | undefined;
  ready: boolean;
  pace?: 'base' | 'slow';
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  /** Where its parts were as last shown, how tall it was, and whether its content was read then. */
  const shown = useRef<{ places: Map<Element, Place>; height: number; ready: boolean } | undefined>(
    undefined,
  );
  const pressed = useRef(Number.NEGATIVE_INFINITY);
  // When a pointer last dropped something carried in it: a press too, and the last one when its
  // change shows. What it carried is where it was dropped, so it lands there, not travels.
  const dropped = useRef(Number.NEGATIVE_INFINITY);
  const gliding = useRef(new Map<Element, Going>());
  const readyNow = useRef(ready);
  const paceNow = useRef(pace);
  /** What waits for the parts on their way to another's place to land. */
  const waiting = useRef<(() => void)[]>([]);
  const release = useCallback(() => {
    if ([...gliding.current.values()].some(({ lands }) => lands)) return;
    const now = waiting.current;
    waiting.current = [];
    for (const done of now) done();
  }, []);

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

  /*
   * Glides once its parts are shown; then what waits for the parts on their way to another's place
   * goes, if none is, and the rest as the last of those lands.
   */
  const glide = useCallback(() => {
    const scope = box.current;
    try {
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
      shown.current = { places, height, ready: readyNow.current };
      if (was?.ready === true && performance.now() - pressed.current <= AFTER_A_PRESS) {
        const { started, moved, landed } = glidesFor(scope, was.places, places, going, {
          carried: dropped.current === pressed.current,
          pace: paceNow.current,
        });
        for (const part of landed) land(part);
        for (const { part, animation, fades, lands } of started) {
          const each = { animation, fades, lands };
          going.set(part, each);
          // On its way again, it's marked again where it lands.
          if (lands) part.removeAttribute('data-landed');
          animation.addEventListener('finish', () => {
            if (going.get(part) === each) going.delete(part);
            if (going.size === 0) scope.style.minHeight = '';
            if (lands) land(part);
            release();
          });
        }
        if (moved) keep = Math.max(keep, was.height);
      }
      // Shorter now, it keeps its height until its parts are in place, so none is cut off on its
      // way.
      if (going.size > 0 && keep > height + 0.5) scope.style.minHeight = `${String(keep)}px`;
    } finally {
      release();
    }
  }, [release]);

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

  // Whether the content is read, as the showing's glide (queued after these effects) finds it:
  // the showing that reads it glides from places taken before it was, so it moves nothing.
  useLayoutEffect(() => {
    readyNow.current = ready;
    paceNow.current = pace;
  });
  useLayoutEffect(settle);

  const whenLanded = useCallback(
    (done: () => void) => {
      waiting.current.push(done);
      settle();
    },
    [settle],
  );

  return (
    <Settle value={settle}>
      <Landed value={whenLanded}>
        <div ref={box} className={className} hidden={hidden} data-glide-scope>
          {children}
        </div>
      </Landed>
    </Settle>
  );
}

/** Glides its scope's parts each time the component calling it shows a change. */
export function useGlide(): void {
  const settle = useContext(Settle);
  useLayoutEffect(settle);
}

/**
 * `value` as it shows once the change that brought it has landed: while a part its scope's change
 * sends to another's place is on its way, the one before, so a column's count changes as the card
 * it counts arrives, not as it sets off. Outside a scope, or with nothing on its way, at once.
 */
export function useLanded<T>(value: T): T {
  const whenLanded = useContext(Landed);
  const [shown, setShown] = useState(value);
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
    if (Object.is(value, shown)) return;
    whenLanded(() => {
      setShown(latest.current);
    });
  }, [value, shown, whenLanded]);
  return shown;
}
