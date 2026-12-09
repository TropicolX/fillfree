import { useEffect, useRef, useState } from 'react';

/**
 * Something about a story the person changes with a tap, saved as it's tapped: a theme, or
 * keeping it private. What they last tapped is shown while it's saved and after, until the bank
 * hands over the story again (`story`, the object the bank last gave), so a change made elsewhere
 * shows. Where its save fails, it's dropped for what the bank has, and `failed` says so. Only the
 * last tap's save says how it went, as it saved every tap before it too.
 */
export function useSaved<T>(
  saved: T,
  story: object,
): {
  shown: T;
  failed: boolean;
  tap: (next: T, save: () => Promise<void>) => void;
} {
  const [tapped, setTapped] = useState<{ value: T; over?: object }>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const read = useRef(story);
  useEffect(() => {
    read.current = story;
  });
  const shown =
    tapped !== undefined && (tapped.over === undefined || tapped.over === story)
      ? tapped.value
      : saved;
  const tap = (next: T, save: () => Promise<void>) => {
    const mine = ++latest.current;
    setTapped({ value: next });
    setFailed(false);
    save().then(
      () => {
        if (latest.current === mine) setTapped({ value: next, over: read.current });
      },
      () => {
        if (latest.current !== mine) return;
        setTapped(undefined);
        setFailed(true);
      },
    );
  };
  return { shown, failed, tap };
}
