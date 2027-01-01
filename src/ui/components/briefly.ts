import { useEffect, useState } from 'react';

/** How long a button says what it did, before it can be pressed for the same again. */
const SAID_FOR = 2_500;

/**
 * That something was just done, for as long as its button says so: "Downloaded". Where it was done
 * to something, `to`, it's no longer said once another is in its place.
 */
export function useBriefly(to?: unknown): readonly [boolean, () => void] {
  const [last, setLast] = useState<{ times: number; to?: unknown }>({ times: 0 });
  const [over, setOver] = useState(0);
  const { times } = last;
  useEffect(() => {
    if (times === over) return undefined;
    const timer = setTimeout(() => {
      setOver(times);
    }, SAID_FOR);
    return () => {
      clearTimeout(timer);
    };
  }, [times, over]);
  return [
    times !== over && last.to === to,
    () => {
      setLast((was) => ({ times: was.times + 1, to }));
    },
  ];
}
