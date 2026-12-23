import {
  Fragment,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type AnimationEvent,
  type CSSProperties,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import lands from './landing.module.css';
import moment from './moment.module.css';
import styles from './tap-card.module.css';

/** Where a draft lands on the highlighter: as `landing.module.css` draws it. */
const LANDS = '(prefers-reduced-motion: no-preference) and (forced-colors: none)';

/**
 * A draft just written, landing (DESIGN 6, the tap card and onboarding's why card): written in over
 * its box a line at a time on the highlighter, then each line's mark wiping off, while the box under
 * it holds the words to change all along. What follows the box waits for the last line. Where
 * motion isn't wanted it's in the box at once. A key, a press or a scroll hands it straight to the
 * box. The card holding the box takes `holds`.
 */
export function useDraftLanding() {
  // Being written in, then written and its marks wiping off.
  const [on, setOn] = useState<false | 'writing' | 'written'>(false);
  // What follows the box rose in as this draft's last line was written, rather than handed over.
  const [rose, setRose] = useState(false);
  const done = useCallback(() => {
    setOn(false);
  }, []);
  const written = useCallback(() => {
    setOn((now) => now && 'written');
    setRose(true);
  }, []);
  return {
    on,
    done,
    written,
    /** Lands the draft just shown, where motion is wanted. */
    start: () => {
      setOn(matchMedia(LANDS).matches && 'writing');
      setRose(false);
    },
    /**
     * The box's class while the draft lands over it: its words unseen, and its caret there once the
     * draft is written, the drawn caret's until then.
     */
    under: on
      ? `${styles['under'] ?? ''} ${on === 'writing' ? (styles['beingWritten'] ?? '') : ''}`
      : '',
    /**
     * The class of what follows the box, its notes and buttons: held, their room kept, while the
     * draft is written in, so all of it is in before it can be used, and rising in as its last line
     * is (`data-at` staggers them). Handed to the box first, or with no motion, they're there.
     */
    follows: on === 'writing' ? (styles['held'] ?? '') : rose ? (moment['up'] ?? '') : '',
    /**
     * What hands the draft straight to the box. A key does so before the browser acts on it, so
     * Tab finds what follows the box there to take focus.
     */
    handOver: {
      onKeyDown: () => {
        flushSync(done);
      },
      onPointerDown: done,
      onScroll: done,
    },
  };
}

type Landing = ReturnType<typeof useDraftLanding>;
type Box = RefObject<HTMLTextAreaElement | null>;

/** The draft as it lands, over its box: a screen reader, and their typing, have the box. */
export function LandsOver({ landing, box, words }: { landing: Landing; box: Box; words: string }) {
  if (!landing.on) return null;
  return <Over box={box} words={words} written={landing.written} done={landing.done} />;
}

/** A line of the draft as its box breaks it: its words, then the spaces it ends on, and how. */
interface Line {
  words: string;
  /** The spaces after the words, and the line's own end where the draft has one there. */
  after: string;
  /** Whether the box breaks the line there itself, the draft going on (a `<br>` holds it). */
  wraps: boolean;
}

/**
 * The draft's lines where its box breaks them, from where each letter is drawn: a letter below the
 * last starts a line, spaces staying on the line they end, as a box hangs them there.
 */
function linesOf(text: Text): Line[] {
  const lines: Line[] = [];
  let words = '';
  let after = '';
  let above: number | undefined;
  const letter = document.createRange();
  for (let at = 0; at < text.data.length; at += 1) {
    const char = text.data.charAt(at);
    if (char === '\n') {
      lines.push({ words, after: after + char, wraps: false });
      [words, after, above] = ['', '', undefined];
      continue;
    }
    if (/\s/u.test(char)) {
      after += char;
      continue;
    }
    letter.setStart(text, at);
    letter.setEnd(text, at + 1);
    const drawn = letter.getClientRects()[0];
    if (drawn !== undefined) {
      if (above !== undefined && drawn.top > above + drawn.height / 2) {
        lines.push({ words, after, wraps: true });
        [words, after] = ['', ''];
      }
      above = drawn.top;
    }
    words += after + char;
    after = '';
  }
  lines.push({ words, after, wraps: false });
  return lines;
}

function Over({
  box,
  words,
  written,
  done,
}: {
  box: Box;
  words: string;
  written: () => void;
  done: () => void;
}) {
  const over = useRef<HTMLDivElement>(null);
  // The draft's lines, none while they're found, and the box's inside width they're broken at.
  const [lines, setLines] = useState<Line[]>();
  const brokenAt = useRef<number>(undefined);
  useLayoutEffect(() => {
    const under = box.current;
    const drawn = over.current;
    const frame = drawn?.offsetParent;
    const mark = drawn?.firstElementChild;
    if (under === null || drawn === null || !(frame instanceof HTMLElement) || mark == null) return;
    // How far a line's mark reaches past its words, from the whole draft drawn as one: its lines,
    // drawn in its place, reach as far.
    const bleed = parseFloat(getComputedStyle(mark).paddingLeft);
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
      const borders = parseFloat(own.borderLeftWidth) + parseFloat(own.borderRightWidth);
      const gap = under.offsetWidth - under.clientWidth - borders;
      const bar = gap > 1 ? gap : 0;
      drawn.style.paddingLeft = `${String(parseFloat(own.paddingLeft) - bleed)}px`;
      drawn.style.paddingRight = `${String(parseFloat(own.paddingRight) - bleed + bar)}px`;
    };
    place();
    // The box grows to fit a long draft once it's in, and takes the window's width: the draft
    // follows it. A new width breaks its lines anew, before it's drawn: a scroll bar going as the
    // box grows does, and they're written again.
    const watch = new ResizeObserver(() => {
      place();
      if (brokenAt.current === undefined || under.clientWidth === brokenAt.current) return;
      brokenAt.current = undefined;
      flushSync(() => {
        setLines(undefined);
      });
    });
    watch.observe(under);
    return () => {
      watch.disconnect();
    };
  }, [box]);
  // Words changed with no key or press, dropped into the box say: the box has them at once.
  const drafted = useRef(words);
  useLayoutEffect(() => {
    if (words !== drafted.current) done();
  }, [words, done]);
  // Found from the whole draft drawn as one, before it's shown.
  useLayoutEffect(() => {
    const text = over.current?.firstElementChild?.firstChild;
    const under = box.current;
    if (lines !== undefined || !(text instanceof Text) || under === null) return;
    brokenAt.current = under.clientWidth;
    setLines(linesOf(text));
  }, [lines, box]);
  const mark = `${lands['landing'] ?? ''} ${lands['written'] ?? ''}`;
  const last = lines?.findLastIndex((line) => line.words !== '');
  const letters = lines?.reduce((all, line) => all + line.words.length, 0) ?? 0;
  // The box's caret shows as the last line is written, and the box has the draft as its mark has
  // wiped off.
  const ended = (event: AnimationEvent) => {
    if (event.pseudoElement !== '') return;
    if (event.animationName.includes('typed')) written();
    if (event.animationName.includes('landed')) done();
  };
  let from = 0;
  return (
    <div
      ref={over}
      aria-hidden="true"
      className={`${styles['box'] ?? ''} ${styles['over'] ?? ''}`}
      style={{ '--letters': String(letters) } as CSSProperties}
    >
      {lines === undefined ? (
        <span key="whole" className={lands['landing']}>
          {words}
        </span>
      ) : (
        lines.map((line, index) => {
          const before = from;
          from += line.words.length;
          return (
            <Fragment key={index}>
              {line.words !== '' && (
                <span
                  className={mark}
                  style={
                    {
                      '--line-from': String(before),
                      '--line-letters': String(line.words.length),
                    } as CSSProperties
                  }
                  onAnimationEnd={index === last ? ended : undefined}
                >
                  {line.words}
                </span>
              )}
              {line.after}
              {line.wraps && <br />}
            </Fragment>
          );
        })
      )}
    </div>
  );
}
