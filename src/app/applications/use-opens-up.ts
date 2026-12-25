import { type RefObject, useLayoutEffect, useRef } from 'react';
import { tokenOf } from '../../ui/components/glide-read';
import { timeOf } from '../../ui/components/moment';

/*
 * How an ended stage's well opens and closes (DESIGN 7, "What's ended, along the foot"): by its
 * height, so the columns over it give way as it rises and take the room back as it goes, and the
 * page keeps its foot in sight all the way. A board taller than the window has the wells pinned over
 * its cards, and there the page scrolls to where the opened one is. With reduced motion it's just
 * there, in sight.
 */

/**
 * Moves `well` between its line and its cards as `open` changes. What it gives back is called as
 * it's pressed, before the change shows.
 */
export function useOpensUp(well: RefObject<HTMLElement | null>, open: boolean): () => void {
  const before = useRef<DOMRect>(undefined);
  const going = useRef<Animation>(undefined);
  useLayoutEffect(() => {
    const from = before.current;
    before.current = undefined;
    if (from === undefined) return;
    // Once this change is all shown, as React Aria shows a list's cards after the list.
    queueMicrotask(() => {
      const box = well.current;
      if (box === null) return;
      going.current?.cancel();
      const to = box.getBoundingClientRect();
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Lower than where it was pinned: the page goes to it.
      const under = open && to.top > from.top + 1;
      if (still || under) {
        if (open) box.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
        return;
      }
      // At the pace of the cards going to and from their companies, so its foot never cuts one.
      const animation = box.animate(
        [
          { height: `${String(from.height)}px`, overflow: 'clip' },
          { height: `${String(to.height)}px`, overflow: 'clip' },
        ],
        { duration: timeOf('--duration-slow', 320, box), easing: tokenOf(box, '--ease-in-out') },
      );
      going.current = animation;
      if (!open) return;
      const follow = () => {
        box.scrollIntoView({ block: 'nearest' });
        if (animation.playState === 'running') requestAnimationFrame(follow);
      };
      requestAnimationFrame(follow);
    });
  }, [open, well]);
  return () => {
    before.current = well.current?.getBoundingClientRect();
  };
}
