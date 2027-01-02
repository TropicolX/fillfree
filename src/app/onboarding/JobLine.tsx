import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ToggleButton } from 'react-aria-components';
import { Fold, send } from '../../ui/components/Plane';
import styles from './job-line.module.css';

/** Invented jobs, the nearest first. */
const JOBS = [
  ['Product Designer', 'Brightwater'],
  ['Fleet Planner', 'Northwind Freight'],
  ['Dock Scheduler', 'Harbour Ferries'],
  ['Night Cook', 'Kelp Kitchen'],
  ['Deck Officer', 'Coastal Crossings'],
  ['Backend Developer', 'Inkwell Maps'],
] as const;

/** Each place in the line, near to far: across and down from the right and top, size and turn. */
const PLACES = [
  [-578, 206, 1.3, -5],
  [-430, 138, 1.02, 3],
  [-322, 92, 0.8, -3],
  [-214, 62, 0.63, 4],
  [-126, 44, 0.5, -4],
  [-54, 34, 0.4, 3],
] as const;

/** The first place in the line that's drawn at under three quarters. */
const FAR = 3;

/** How full each of an application's fields ends. */
const FIELDS = [100, 79, 93, 60, 88] as const;

/** The line's own pace: a rest, a field at a time, and a look at it done. */
const REST = 700;
const FIELD = 460;
const DONE = 500;
/** How often a paused line looks whether it's to go on. */
const LOOK = 100;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

/** Puts a job at a place in the line; at once where it isn't to be seen going there. */
function stand(place: HTMLElement, at: number, isAtOnce = false) {
  const [x, y, size, turn] = PLACES[at] ?? PLACES[0];
  place.style.transitionDuration = isAtOnce ? '0s' : '';
  place.style.zIndex = String(PLACES.length - at);
  place.toggleAttribute('data-far', at >= FAR);
  place.style.transform = `translate(${String(x)}px, ${String(y)}px) rotate(${String(turn)}deg) scale(${String(size)})`;
}

/**
 * The welcome's jobs (DESIGN.md section 7, "Setup on their own paper"): applications coming up a line
 * out of the distance. The one in front is filled, a field at a time, folds into a plane and goes,
 * and the rest each take a step forward; it comes back as the next job, at the far end. It goes on
 * only while `isGoing`, the page is in view and motion is wanted: else the line stands. A picture of
 * what fillfree does, so it's hidden from screen readers; the button that pauses it isn't, as
 * anything that moves for longer than a moment has to have one (WCAG 2.2.2).
 */
export function JobLine({ isGoing }: { isGoing: boolean }) {
  const line = useRef<HTMLDivElement>(null);
  const going = useRef(isGoing);
  const [isPaused, setPaused] = useState(false);
  const paused = useRef(isPaused);
  useEffect(() => {
    going.current = isGoing;
    paused.current = isPaused;
  });
  useEffect(() => {
    const queue = [...(line.current?.children ?? [])].filter(
      (each): each is HTMLElement => each instanceof HTMLElement,
    );
    const gone = new AbortController();
    const { signal } = gone;
    const isOver = () => signal.aborted;
    const stands = () =>
      !going.current ||
      document.hidden ||
      matchMedia('(prefers-reduced-motion: reduce)').matches ||
      // On a narrow window the line isn't there.
      line.current?.offsetParent === null;
    /** A while of the line's own time, which stops while it's paused. */
    const pass = async (ms: number) => {
      await wait(ms, signal);
      while (paused.current && !isOver()) await wait(LOOK, signal);
    };
    const walk = async () => {
      while (!isOver()) {
        await pass(REST);
        const [front] = queue;
        if (isOver() || front === undefined) return;
        if (stands()) continue;
        const paper = front.querySelector<HTMLElement>('[data-paper]');
        const fold = front.querySelector<HTMLElement>('[data-paper] + *');
        if (paper === null || fold === null) return;
        const fields = [...paper.querySelectorAll<HTMLElement>('s')];
        for (const field of fields) {
          field.dataset['is'] = 'filling';
          await pass(FIELD);
          field.dataset['is'] = 'filled';
        }
        await pass(DONE);
        if (isOver()) return;
        await send(paper, fold);
        queue.push(...queue.splice(0, 1));
        for (const [at, place] of queue.slice(0, -1).entries()) stand(place, at);
        await pass(REST);
        if (isOver()) return;
        // It comes back as the next job, at the far end, blank.
        for (const field of fields) delete field.dataset['is'];
        front.style.opacity = '0';
        stand(front, queue.length - 1, true);
        paper.style.visibility = '';
        front.getBoundingClientRect();
        front.style.transitionDuration = '';
        front.style.opacity = '';
      }
    };
    void walk();
    return () => {
      gone.abort();
    };
  }, []);
  return (
    <>
      <div ref={line} className={styles['line']} aria-hidden="true">
        {JOBS.map(([title, company], at) => {
          const [x, y, size, turn] = PLACES[at] ?? PLACES[0];
          return (
            <div
              key={title}
              className={styles['place']}
              data-far={at >= FAR ? '' : undefined}
              style={{
                zIndex: PLACES.length - at,
                transform: `translate(${String(x)}px, ${String(y)}px) rotate(${String(turn)}deg) scale(${String(size)})`,
              }}
            >
              <div data-paper="" data-theme="light" className={styles['paper']}>
                <strong>{title}</strong>
                <small>{company}</small>
                {FIELDS.map((full) => (
                  <s key={full} style={{ '--full': `${String(full)}%` } as CSSProperties}>
                    <i />
                  </s>
                ))}
              </div>
              <Fold />
            </div>
          );
        })}
      </div>
      {isGoing && (
        <ToggleButton
          className={styles['hold'] ?? ''}
          isSelected={isPaused}
          onChange={setPaused}
          aria-label="Pause the jobs"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {isPaused ? (
              <path d="M8 4.600v14.800L19.500 12Z" />
            ) : (
              <path d="M7 5h3.400v14H7Zm6.600 0H17v14h-3.400Z" />
            )}
          </svg>
        </ToggleButton>
      )}
    </>
  );
}
