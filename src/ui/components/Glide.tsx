import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react';
import { timeOf } from './moment';

/*
 * What a press changes on a page goes from where it was to where it is (DESIGN.md section 5.4,
 * "The dashboard's changes move, never cut"). A scope keeps where each of its parts marked
 * `data-glide` was as it was last shown; once a part that changes has shown its change, each part
 * that moved glides from its old place to its new one, and one that's new fades up 4px once they've
 * made its room. A glide still going when the page changes again carries on, or goes on from where
 * it's drawn. Only a change soon after a press moves, and only once the page's own content is read:
 * a page opening, or reading what it shows, is still.
 */

/** How long after a press what changes on the page is taken as the press's. */
const AFTER_A_PRESS = 2000;

/**
 * Where a part is: against the nearest marked part it's `within`, else the scope, so a scroll moves
 * nothing.
 */
interface Place {
  x: number;
  y: number;
  within: Element;
  /** How tall it is, so one taking a smaller one's place waits for its room. */
  height: number;
}

/** A glide going: its animation, and whether it fades the part in as well as moving it. */
interface Going {
  animation: Animation;
  fades: boolean;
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

/**
 * The name a part is marked with, as `data-glide="<name>"`, if it has one: a part shown in the
 * place of one gone under the same name, as a step's edit form takes its row's, is that part.
 */
const nameOf = (part: Element) => {
  const name = part.getAttribute('data-glide');
  return name === null || name === '' || name === 'true' ? undefined : name;
};

/** Where `part`, now `at`, was as last shown: as itself, else as a part gone with its name. */
function placeBefore(
  part: Element,
  at: Place,
  was: ReadonlyMap<Element, Place>,
): Place | undefined {
  const place = was.get(part);
  const name = nameOf(part);
  if (place !== undefined || name === undefined) return place;
  for (const [other, before] of was) {
    if (!other.isConnected && before.within === at.within && nameOf(other) === name) return before;
  }
  return undefined;
}

/** Where each marked part in `scope` is laid out, with no glide going counted in. */
function placesIn(scope: HTMLElement, going: ReadonlyMap<Element, Going>): Map<Element, Place> {
  const places = new Map<Element, Place>();
  const origin = scope.getBoundingClientRect();
  for (const part of scope.querySelectorAll('[data-glide]')) {
    const parent = part.parentElement?.closest('[data-glide]');
    const within =
      parent !== null && parent !== undefined && scope.contains(parent) ? parent : scope;
    const from = within === scope ? origin : within.getBoundingClientRect();
    const at = part.getBoundingClientRect();
    const off = going.has(part) ? offsetOf(part) : { x: 0, y: 0 };
    places.set(part, {
      x: at.left - from.left - off.x,
      y: at.top - from.top - off.y,
      within,
      height: at.height,
    });
  }
  return places;
}

/** A design token's value, as `scope` has it. */
const tokenOf = (scope: Element, name: string) =>
  getComputedStyle(scope).getPropertyValue(name).trim();

/** Glides `part` to its place from `from` against it, fading it on from `opacity`. */
function glideFrom(
  part: Element,
  from: { x: number; y: number },
  opacity: number,
  scope: Element,
): Animation {
  const away = `translate(${String(from.x)}px, ${String(from.y)}px)`;
  return part.animate(
    opacity < 1
      ? [
          { opacity, transform: away },
          { opacity: 1, transform: 'none' },
        ]
      : [{ transform: away }, { transform: 'none' }],
    { duration: timeOf('--duration-base', 200, scope), easing: tokenOf(scope, '--ease-in-out') },
  );
}

/**
 * Fades in a part that's new, rising 4px, or one that took a smaller one's place: once the parts
 * that moved have made its room, so it never shows over one still on its way out of it. With
 * reduced motion nothing moves, so it only fades in, at once.
 */
function fadeUp(
  part: Element,
  { rise, still, afterRoom }: { rise: boolean; still: boolean; afterRoom: boolean },
  scope: Element,
): Animation {
  return part.animate(
    still || !rise
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
    {
      duration: still
        ? timeOf('--duration-quick', 120, scope)
        : timeOf('--duration-base', 200, scope),
      delay: afterRoom ? timeOf('--duration-quick', 120, scope) : 0,
      fill: 'backwards',
      easing: tokenOf(scope, '--ease-out'),
    },
  );
}

const Settle = createContext<() => void>(() => undefined);

/**
 * Where the parts that glide are, as a box: `ready` once what it shows is read, so reading it moves
 * nothing.
 */
export function GlideScope({
  className,
  ready,
  children,
}: {
  className?: string | undefined;
  ready: boolean;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  /** Where its parts were as last shown, and whether its content was read then. */
  const shown = useRef<{ places: Map<Element, Place>; ready: boolean } | undefined>(undefined);
  const pressed = useRef(Number.NEGATIVE_INFINITY);
  const gliding = useRef(new Map<Element, Going>());
  const readyNow = useRef(ready);

  useEffect(() => {
    const press = () => {
      pressed.current = performance.now();
    };
    addEventListener('pointerdown', press, true);
    addEventListener('keydown', press, true);
    // A window made wider or narrower moves its parts with no change to glide: they're read again.
    const scope = box.current;
    const resized = new ResizeObserver(() => {
      if (scope !== null && shown.current !== undefined) {
        shown.current = { places: placesIn(scope, gliding.current), ready: shown.current.ready };
      }
    });
    if (scope !== null) resized.observe(scope);
    return () => {
      removeEventListener('pointerdown', press, true);
      removeEventListener('keydown', press, true);
      resized.disconnect();
    };
  }, []);

  const glide = useCallback(() => {
    const scope = box.current;
    if (scope === null) return;
    const going = gliding.current;
    for (const [part, each] of going) {
      if (!scope.contains(part)) {
        each.animation.cancel();
        going.delete(part);
      }
    }
    const was = shown.current;
    const places = placesIn(scope, going);
    shown.current = { places, ready: readyNow.current };
    if (was?.ready !== true || performance.now() - pressed.current > AFTER_A_PRESS) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = (part: Element, each: Going) => {
      going.set(part, each);
      each.animation.addEventListener('finish', () => {
        if (going.get(part) === each) going.delete(part);
      });
    };
    const added: Element[] = [];
    const grown: Element[] = [];
    let moved = false;
    for (const [part, at] of places) {
      const before = placeBefore(part, at, was.places);
      if (before === undefined) added.push(part);
      else if (!was.places.has(part) && at.height > before.height + 0.5) grown.push(part);
      else if (!still && apart(before, at)) {
        // One gliding already goes on from where it's drawn, faded in as far as it is; one whose
        // place didn't change keeps its glide as it was.
        const now = going.get(part);
        const off = now === undefined ? { x: 0, y: 0, opacity: 1 } : offsetOf(part);
        now?.animation.cancel();
        const from = { x: before.x + off.x - at.x, y: before.y + off.y - at.y };
        const fades = now?.fades === true;
        start(part, { animation: glideFrom(part, from, fades ? off.opacity : 1, scope), fades });
        moved = true;
      }
    }
    for (const part of added) {
      start(part, {
        animation: fadeUp(part, { rise: true, still, afterRoom: moved }, scope),
        fades: true,
      });
    }
    // One in a smaller one's place shows at once unless something has to move out of its way.
    if (moved) {
      for (const part of grown) {
        start(part, {
          animation: fadeUp(part, { rise: false, still, afterRoom: true }, scope),
          fades: true,
        });
      }
    }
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

  // Whether the content is read, as the showing's glide (queued after these effects) finds it:
  // the showing that reads it glides from places taken before it was, so it moves nothing.
  useLayoutEffect(() => {
    readyNow.current = ready;
  });
  useLayoutEffect(settle);

  return (
    <Settle value={settle}>
      <div ref={box} className={className}>
        {children}
      </div>
    </Settle>
  );
}

/** Glides its scope's parts each time the component calling it shows a change. */
export function useGlide(): void {
  const settle = useContext(Settle);
  useLayoutEffect(settle);
}
