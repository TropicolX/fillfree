import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { linesOf, type Line } from '../../ui/components/lines-of';
import swept from '../../ui/components/swept.module.css';
import styles from './story-card.module.css';

/**
 * A story as they told it, while their AI reads it (DESIGN 7, "A story's waits show the story, and
 * each step has a way back"): all of it, the highlighter going over it a line at a time at the pace
 * a draft is written in, and staying on it. It's gone over once: a window made wider or narrower
 * moves the words, and their marks with them.
 */
export function ReadBack({ words }: { words: string }) {
  const story = useRef<HTMLParagraphElement>(null);
  // None while they're found, from the whole story drawn as it lies.
  const [lines, setLines] = useState<readonly Line[]>();
  const [over, setOver] = useState(false);
  const brokenAt = useRef<number>(undefined);
  useLayoutEffect(() => {
    const drawn = story.current;
    if (drawn === null) return;
    const watch = new ResizeObserver(() => {
      if (brokenAt.current === undefined || drawn.clientWidth === brokenAt.current) return;
      setOver(true);
      setLines(undefined);
    });
    watch.observe(drawn);
    return () => {
      watch.disconnect();
    };
  }, []);
  useLayoutEffect(() => {
    const drawn = story.current;
    const text = drawn?.firstChild;
    if (lines !== undefined || drawn === null || !(text instanceof Text)) return;
    brokenAt.current = drawn.clientWidth;
    setLines(linesOf(text));
  }, [lines]);
  let from = 0;
  return (
    <p
      ref={story}
      className={styles['told']}
      data-over={over || undefined}
      style={{ '--letters': String(words.length) } as CSSProperties}
    >
      {lines === undefined
        ? words
        : lines.map((line, at) => {
            const before = from;
            from += line.words.length;
            return (
              <Fragment key={at}>
                {line.words !== '' && (
                  <span
                    className={swept['swept']}
                    style={
                      {
                        '--line-from': String(before),
                        '--line-letters': String(line.words.length),
                      } as CSSProperties
                    }
                  >
                    {line.words}
                  </span>
                )}
                {line.after}
                {line.wraps && <br />}
              </Fragment>
            );
          })}
    </p>
  );
}
