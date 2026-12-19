import { useEffect, type RefObject } from 'react';
import { timeOf } from '../../ui/components/moment';

/*
 * A step sits in the window's middle, its column's margins taking the room above and below it
 * (DESIGN 7, "Onboarding's pages use the window"), and it never moves under the person: once
 * they've pressed, typed or dropped a file on it, as something opens it grows down from where it
 * is, its top held, and as something folds away it goes back to the middle, gliding there. What
 * opens while it's on its way (an AI's line that follows its ways folding, a frame later) goes
 * with it to the new middle, so where it comes to rest doesn't hang on which frame each lands in.
 * Until then, as what it shows comes in, it stays in the middle; a new window size puts it there
 * at once, as it does while the page's fonts come in, and with reduced motion it's there at once.
 */

const STILL = '(prefers-reduced-motion: reduce)';

const windowSize = () => `${String(innerWidth)} ${String(innerHeight)}`;

/** Where the column's top would be with no margin above it. */
const baseOf = (column: HTMLElement) =>
  column.offsetTop - Number.parseFloat(getComputedStyle(column).marginTop);

/** How far up or down a glide still going has the column drawn from its place. */
function drawnOff(column: HTMLElement): number {
  const transform = getComputedStyle(column).transform;
  return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
}

export function useSettle(column: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const drawn = column.current;
    if (drawn === null) return;
    let top = drawn.offsetTop;
    let height = drawn.offsetHeight;
    let size = windowSize();
    let ready = false;
    let gliding: Animation | undefined;
    // Until when it's on its way back to the middle, with or without a glide to show it.
    let settling = 0;
    // Whether the person has done anything on the step yet.
    let acted = false;
    const act = () => {
      acted = true;
    };
    drawn.addEventListener('pointerdown', act);
    drawn.addEventListener('keydown', act);
    addEventListener('drop', act, true);
    void document.fonts.ready.then(() => {
      ready = true;
      top = drawn.offsetTop;
      height = drawn.offsetHeight;
    });
    const watch = new ResizeObserver(() => {
      const now = windowSize();
      if (now !== size || !ready || !acted) {
        drawn.style.marginTop = '';
      } else if (drawn.offsetHeight > height && performance.now() >= settling) {
        // Held where it was: the room it takes comes off the margin under it.
        drawn.style.marginTop = `${String(top - baseOf(drawn))}px`;
      } else if (drawn.offsetHeight !== height) {
        // Folded away, or grown on its way back: to the middle, from where it's drawn now.
        drawn.style.marginTop = '';
        const from = top - drawn.offsetTop + drawnOff(drawn);
        const duration = timeOf('--duration-slow', 320, drawn);
        settling = performance.now() + duration;
        gliding?.cancel();
        gliding = undefined;
        if (Math.abs(from) >= 1 && !matchMedia(STILL).matches) {
          gliding = drawn.animate(
            [{ transform: `translateY(${String(from)}px)` }, { transform: 'none' }],
            {
              duration,
              easing:
                getComputedStyle(drawn).getPropertyValue('--ease-in-out').trim() || 'ease-in-out',
            },
          );
        }
      }
      size = now;
      top = drawn.offsetTop;
      height = drawn.offsetHeight;
    });
    watch.observe(drawn);
    // A window only taller or shorter leaves the column's size as it was, so it's told apart.
    const resized = () => {
      drawn.style.marginTop = '';
      size = windowSize();
      top = drawn.offsetTop;
      height = drawn.offsetHeight;
    };
    addEventListener('resize', resized);
    return () => {
      watch.disconnect();
      removeEventListener('resize', resized);
      drawn.removeEventListener('pointerdown', act);
      drawn.removeEventListener('keydown', act);
      removeEventListener('drop', act, true);
      gliding?.cancel();
    };
  }, [column]);
}
