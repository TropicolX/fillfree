import { useEffect, useRef, useState } from 'react';

/**
 * A box that scrolls what it holds, watched: whether it holds more than fits (`scrolls`), and
 * whether any of it is past its top (`above`) or its foot (`below`) where it's scrolled to. An
 * edge with more past it says so with a hairline, so what's cut there reads as more to scroll to,
 * not as a fault. Its first answer goes on the box as its `ref`.
 */
export function useScrolled(): [
  (box: HTMLElement | null) => void,
  { scrolls: boolean; above: boolean; below: boolean },
] {
  // Held as state, not a ref: the box is a new element each time the card shows its chips again.
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [scrolls, setScrolls] = useState(false);
  const [above, setAbove] = useState(false);
  const [below, setBelow] = useState(false);
  const measure = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (box === null) return;
    // Where it stood when last measured: at its end or not, how tall it was and how much it held.
    let before = { atEnd: false, height: box.clientHeight, holds: box.scrollHeight };
    measure.current = () => {
      // Scrolled to its end, it stays at its end when it's the box that changed height, not what
      // it holds: its foot rises a little as it starts to scroll, and what had just been
      // scrolled to there ("Listening…") was left against its edge, a hairline under it.
      if (before.atEnd && box.clientHeight !== before.height && box.scrollHeight === before.holds) {
        box.scrollTop = box.scrollHeight;
      }
      const past = box.scrollHeight - box.clientHeight;
      setScrolls(past > 1);
      setAbove(box.scrollTop > 1);
      setBelow(past - box.scrollTop > 1);
      before = {
        atEnd: box.scrollTop > 0 && past - box.scrollTop <= 1,
        height: box.clientHeight,
        holds: box.scrollHeight,
      };
    };
    const again = () => {
      measure.current();
    };
    again();
    box.addEventListener('scroll', again, { passive: true });
    const watching = new ResizeObserver(again);
    watching.observe(box);
    return () => {
      measure.current = () => undefined;
      box.removeEventListener('scroll', again);
      watching.disconnect();
    };
  }, [box]);
  // What it holds can change with any render (a follow-up appears, a status line under the box).
  useEffect(() => {
    measure.current();
  });
  return [setBox, { scrolls, above, below }];
}
