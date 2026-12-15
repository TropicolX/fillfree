import { useEffect, useRef, useState } from 'react';

/** How long a step just ticked stays where it was, ticked: long enough to see the tick. */
export const HELD_FOR = 600;

/**
 * The steps ticked a moment ago, each kept where it was, ticked, for `HELD_FOR`, by its id, with
 * what its list needs to show it. `hold` starts one's moment, whose `gone` is heard as the moment
 * ends, before it leaves the list; `release` ends it at once with no `gone`, where it's unticked
 * or its tick isn't kept. A moment still running as the list goes ends with it, unheard.
 */
export function useHeld<T>() {
  const [held, setHeld] = useState<ReadonlyMap<string, T>>(() => new Map());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const running = timers.current;
    return () => {
      for (const timer of running.values()) clearTimeout(timer);
    };
  }, []);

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
    setHeld((now) => new Map(now).set(id, shown));
    timers.current.set(
      id,
      setTimeout(() => {
        gone();
        release(id);
      }, HELD_FOR),
    );
  };

  return { held, hold, release };
}
