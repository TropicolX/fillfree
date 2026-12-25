import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type AnimationEvent,
  type CSSProperties,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import lands from './landing.module.css';

/** Where a draft lands on the highlighter: as `landing.module.css` draws it. */
const LANDS = '(prefers-reduced-motion: no-preference) and (forced-colors: none)';

/**
 * A draft just written, landing (DESIGN 6, the tap card, onboarding's why card and a question's own
 * card): written in over
 * its box a line at a time on the highlighter, then each line's mark wiping off, while the box under
 * it holds the words to change all along. Where motion isn't wanted it's in the box at once. A key,
 * a press anywhere or a scroll of the box finishes the writing. What holds the box takes `step`.
 */
export function useDraftLanding() {
  // Being written in, then written and its marks wiping off.
  const [on, setOn] = useState<false | 'writing' | 'written'>(false);
  const done = useCallback(() => {
    setOn(false);
  }, []);
  const written = useCallback(() => {
    setOn((now) => now && 'written');
  }, []);
  return {
    on,
    done,
    written,
    /** Lands the draft just shown, where motion is wanted. */
    start: () => {
      setOn(matchMedia(LANDS).matches && 'writing');
    },
    /**
     * The box's class while the draft lands over it: its words unseen, and its caret there once the
     * draft is written, the drawn caret's until then.
     */
    under: on
      ? `${lands['under'] ?? ''} ${on === 'writing' ? (lands['beingWritten'] ?? '') : ''}`
      : '',
    /**
     * Whether the draft is still being written, for the `inert` of what uses it, its card's
     * buttons: there, faded and out of reach, so all of the draft is in before it's used.
     */
    writing: on === 'writing',
  };
}

export type Landing = ReturnType<typeof useDraftLanding>;
type Box = RefObject<HTMLTextAreaElement | null>;

/**
 * The draft as it lands, over its box, drawn as the box is by its own class (`look`): a screen
 * reader, and their typing, have the box.
 */
export function LandsOver({
  landing,
  box,
  words,
  look,
}: {
  landing: Landing;
  box: Box;
  words: string;
  look: string | undefined;
}) {
  if (!landing.on) return null;
  return <Over box={box} words={words} look={look} written={landing.written} done={landing.done} />;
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
  look = '',
  written,
  done,
}: {
  box: Box;
  words: string;
  look: string | undefined;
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
    if (under === null || drawn === null || !(frame instanceof HTMLElement)) return;
    const place = () => {
      // How far a line's mark reaches past its words: nothing while the lines are found, the draft
      // there with no mark on it, as a browser may not count a mark's edge where a line is full.
      const mark = drawn.firstElementChild;
      const bleed = mark === null ? 0 : parseFloat(getComputedStyle(mark).paddingLeft);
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
  }, [box, lines]);
  // A key, a press anywhere or a scroll of the box finishes the writing: the box has the draft. A key
  // does so before the browser acts on it, so Tab finds what follows the box there to take focus.
  useEffect(() => {
    const under = box.current;
    const key = () => {
      flushSync(done);
    };
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', done, true);
    under?.addEventListener('scroll', done);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', done, true);
      under?.removeEventListener('scroll', done);
    };
  }, [box, done]);
  // Words changed with no key or press, dropped into the box say: the box has them at once.
  const drafted = useRef(words);
  useLayoutEffect(() => {
    if (words !== drafted.current) done();
  }, [words, done]);
  // Found from the draft drawn as the box draws it, before it's shown.
  useLayoutEffect(() => {
    const text = over.current?.firstChild;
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
      className={`${look} ${lands['over'] ?? ''}`}
      style={{ '--letters': String(letters) } as CSSProperties}
    >
      {lines === undefined
        ? words
        : lines.map((line, index) => {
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
                    <span className={lands['ink']}>{line.words}</span>
                  </span>
                )}
                {line.after}
                {line.wraps && <br />}
              </Fragment>
            );
          })}
    </div>
  );
}
