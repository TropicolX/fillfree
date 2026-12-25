import { useEffect, useState } from 'react';

/** The sides of a sideways scroll with more past them. */
export type More = 'start' | 'end' | 'both' | undefined;

/**
 * A box that scrolls sideways, watched for the sides where what it holds runs on past its edge,
 * where it's scrolled to: "start", "end", "both", or none where all it holds shows. Its padding is
 * room, not more to see: what reaches into it still shows. Kept as it scrolls and as it or what it
 * holds is resized. Its first answer goes on the box as its `ref`; its last is the box, once it's
 * there.
 */
export function useSideways(): [(box: HTMLElement | null) => void, More, HTMLElement | null] {
  // Held as state, not a ref: the box is there only once what it holds is read.
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [more, setMore] = useState<More>(undefined);
  useEffect(() => {
    if (box === null) return;
    const measure = () => {
      setMore(moreOf(box));
    };
    measure();
    box.addEventListener('scroll', measure, { passive: true });
    const watching = new ResizeObserver(measure);
    for (const each of [box, ...box.children]) watching.observe(each);
    return () => {
      box.removeEventListener('scroll', measure);
      watching.disconnect();
    };
  }, [box]);
  return [setBox, more, box];
}

/** The sides a box has more past, where it's scrolled to now, as `useSideways` reads them. */
export function moreOf(box: HTMLElement): More {
  const { overflowX, paddingLeft, paddingRight } = getComputedStyle(box);
  // How wide what it holds is counts its padding after that only where it scrolls.
  const after = overflowX === 'clip' ? 0 : parseFloat(paddingRight);
  const start = box.scrollLeft - parseFloat(paddingLeft) > 1;
  const end = box.scrollWidth - after - box.clientWidth - box.scrollLeft > 1;
  return start && end ? 'both' : start ? 'start' : end ? 'end' : undefined;
}
