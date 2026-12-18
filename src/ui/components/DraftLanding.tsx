import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import lands from './landing.module.css';
import styles from './tap-card.module.css';

/** Where a draft lands on the highlighter: as `landing.module.css` draws it. */
const LANDS = '(prefers-reduced-motion: no-preference) and (forced-colors: none)';

/**
 * A draft just written, landing (DESIGN 6, the tap card and onboarding's why card): drawn over its
 * box on the highlighter, each line's mark wiping off, while the box under it holds the words to
 * change all along. Where motion isn't wanted it's in the box at once. A key, a press, a scroll or
 * a new size hands it straight to the box. The card holding the box takes `holds`.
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
    if (under === null || drawn === null || !(frame instanceof HTMLElement)) return;
    // Where the box lies inside the frame's border, to the fraction of a pixel it's drawn at.
    const at = under.getBoundingClientRect();
    const inside = frame.getBoundingClientRect();
    const edge = getComputedStyle(frame);
    drawn.style.top = `${String(at.top - inside.top - parseFloat(edge.borderTopWidth))}px`;
    drawn.style.left = `${String(at.left - inside.left - parseFloat(edge.borderLeftWidth))}px`;
    drawn.style.width = `${String(at.width)}px`;
    drawn.style.height = `${String(at.height)}px`;
    const watch = new ResizeObserver(() => {
      const now = under.getBoundingClientRect();
      if (now.width !== at.width || now.height !== at.height) done();
    });
    watch.observe(under);
    return () => {
      watch.disconnect();
    };
  }, [box, done]);
  return (
    <div ref={over} aria-hidden="true" className={`${styles['box'] ?? ''} ${styles['over'] ?? ''}`}>
      <span className={lands['landing']} onAnimationEnd={done}>
        {words}
      </span>
    </div>
  );
}
