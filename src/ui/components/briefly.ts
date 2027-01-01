import { useEffect, useState } from 'react';

/** How long a button says what it did, before it can be pressed for the same again. */
const SAID_FOR = 2_500;

/** That something was just done, for as long as its button says so: "Downloaded". */
export function useBriefly(): readonly [boolean, () => void] {
  const [times, setTimes] = useState(0);
  const [over, setOver] = useState(0);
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
    times !== over,
    () => {
      setTimes((was) => was + 1);
    },
  ];
}
