import { useEffect, useRef, useState, type CSSProperties } from 'react';

/** How long a step just ticked stays where it was, ticked: long enough to see the tick. */
export const HELD_FOR = 600;

/** A step's row in its moment, ticked: it fades out over the moment's last part (`leaving`). */
export const LEAVING = { '--held-for': `${String(HELD_FOR)}ms` } as CSSProperties;

/** A step held where it is: what its list shows for it, and whether it's shown ticked. */
export interface Held<T> {
  shown: T;
  ticked: boolean;
  /** Unticked in its moment, and that kept: it waits only for the list to have it so. */
  saved?: boolean;
}

/**
 * The steps ticked a moment ago, each kept where it was, ticked, for `HELD_FOR`, by its id, with
 * what its list needs to show it. `hold` starts one's moment, whose `gone` is heard as the moment
 * ends, before it leaves the list; `release` ends it at once with no `gone`, where its tick isn't
 * kept. Unticked in its moment, `keep` holds it where it is, unticked, and gives back what to say
 * once the untick is kept or isn't: kept, it's let go as `unticked` says the list has it unticked
 * too, so it never leaves its place on the way. A moment still running as the list goes ends with
 * it, unheard.
 */
export function useHeld<T>(unticked: (id: string) => boolean) {
  const [held, setHeld] = useState<ReadonlyMap<string, Held<T>>>(() => new Map());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const running = timers.current;
    return () => {
      for (const timer of running.values()) clearTimeout(timer);
    };
  }, []);

  // Let go as the list catches up, in the same showing, so it's never shown without the step.
  const caught = [...held].filter(([id, each]) => each.saved === true && unticked(id));
  if (caught.length > 0) {
    setHeld((now) => {
      const next = new Map(now);
      for (const [id, each] of caught) if (next.get(id) === each) next.delete(id);
      return next.size === now.size ? now : next;
    });
  }

  const release = (id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setHeld((now) => {
      if (!now.has(id)) return now;
      const next = new Map(now);
      next.delete(id);
      return next;
    });
  };

  const hold = (id: string, shown: T, gone: () => void) => {
    clearTimeout(timers.current.get(id));
    setHeld((now) => new Map(now).set(id, { shown, ticked: true }));
    timers.current.set(
      id,
      setTimeout(() => {
        gone();
        release(id);
      }, HELD_FOR),
    );
  };

  const keep = (id: string, shown: T) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    const kept: Held<T> = { shown, ticked: false };
    setHeld((now) => new Map(now).set(id, kept));
    // Says of this keep only: ticked again since, it's that tick's moment now.
    return (saved: boolean) => {
      setHeld((now) => {
        if (now.get(id) !== kept) return now;
        const next = new Map(now);
        if (saved) next.set(id, { ...kept, saved });
        else next.delete(id);
        return next;
      });
    };
  };

  return { held, hold, keep, release };
}
