import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import lands from './landing.module.css';
import styles from './tap-card.module.css';

/** Where a draft lands on the highlighter: as `landing.module.css` draws it. */
const LANDS = '(prefers-reduced-motion: no-preference) and (forced-colors: none)';

/**
 * A draft just written, landing (DESIGN 6, the tap card and onboarding's why card): drawn over its
 * box on the highlighter, each line's mark wiping off, while the box under it holds the words to
 * change all along. Where motion isn't wanted it's in the box at once. A key, a press or a scroll
 * hands it straight to the box. The card holding the box takes `holds`.
 */
export function useDraftLanding() {
  const [on, setOn] = useState(false);
  const done = useCallback(() => {
    setOn(false);
  }, []);
  return {
    on,
    done,
    /** Lands the draft just shown, where motion is wanted. */
    start: () => {
      setOn(matchMedia(LANDS).matches);
    },
    /** The box's class while the draft lands over it: its words unseen, its caret there. */
    under: on ? (styles['under'] ?? '') : '',
    /** What hands the draft straight to the box. */
    handOver: { onKeyDown: done, onPointerDown: done, onScroll: done },
  };
}

type Landing = ReturnType<typeof useDraftLanding>;
type Box = RefObject<HTMLTextAreaElement | null>;

/** The draft as it lands, over its box: a screen reader, and their typing, have the box. */
export function LandsOver({ landing, box, words }: { landing: Landing; box: Box; words: string }) {
  if (!landing.on) return null;
  return <Over box={box} words={words} done={landing.done} />;
}

function Over({ box, words, done }: { box: Box; words: string; done: () => void }) {
  const over = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const under = box.current;
    const drawn = over.current;
    const frame = drawn?.offsetParent;
    const mark = drawn?.firstElementChild;
    if (under === null || drawn === null || !(frame instanceof HTMLElement) || mark == null) return;
    const place = () => {
      // Where the box lies inside the frame's border, to the fraction of a pixel it's drawn at.
      const at = under.getBoundingClientRect();
      const inside = frame.getBoundingClientRect();
      const edge = getComputedStyle(frame);
      drawn.style.top = `${String(at.top - inside.top - parseFloat(edge.borderTopWidth))}px`;
      drawn.style.left = `${String(at.left - inside.left - parseFloat(edge.borderLeftWidth))}px`;
      drawn.style.width = `${String(at.width)}px`;
      drawn.style.height = `${String(at.height)}px`;
      // Its words where the box's are: the mark's edge out of the box's padding, as a browser may
      // not take a margin off every line, and beside the box's scroll bar where it has one (a
      // pixel either way is rounding).
      const own = getComputedStyle(under);
      const bleed = parseFloat(getComputedStyle(mark).paddingLeft);
      const borders = parseFloat(own.borderLeftWidth) + parseFloat(own.borderRightWidth);
      const gap = under.offsetWidth - under.clientWidth - borders;
      const bar = gap > 1 ? gap : 0;
      drawn.style.paddingLeft = `${String(parseFloat(own.paddingLeft) - bleed)}px`;
      drawn.style.paddingRight = `${String(parseFloat(own.paddingRight) - bleed + bar)}px`;
    };
    place();
    // The box grows to fit a long draft once it's in, and takes the window's width: the draft
    // follows it.
    const watch = new ResizeObserver(place);
    watch.observe(under);
    return () => {
      watch.disconnect();
    };
  }, [box]);
  return (
    <div ref={over} aria-hidden="true" className={`${styles['box'] ?? ''} ${styles['over'] ?? ''}`}>
      <span className={lands['landing']} onAnimationEnd={done}>
        {words}
      </span>
    </div>
  );
}
