import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { at, timeOf } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { useEnterToContinue } from './enter';
import { PIN_STEPS, type Browser } from './pin-words';
import { PinDrawing } from './PinDrawing';
import { isPinned, whenPinned, type ToolbarApi } from './pinned';
import styles from './pin-step.module.css';
import { StepPage } from './StepPage';

/** What the browser says of fillfree's place on the toolbar, or that it can't say. */
type Pinned = 'yes' | 'no' | 'unknown';

/**
 * Onboarding's step 5, "pin it" (SPEC 4.1, step 6): where the extensions menu is and what pins
 * fillfree in it, in this browser's own words, and the moment it's pinned, noticed with nothing to
 * click. Pinned, the step is finished; "continue without pinning" leaves it in "finish setting
 * up". Where the browser can't say, "continue" finishes it.
 */
export function PinStep({
  bar,
  beside,
  toolbar,
  browser,
  onPinned,
  onLanded,
  onContinue,
}: {
  bar: ReactNode;
  /** What setup has given fillfree so far, beside the title: first setup only. */
  beside?: ReactNode;
  toolbar: ToolbarApi;
  browser: Browser;
  /** The step is finished; `now` says whether it was pinned on this visit, for its moment. */
  onPinned: (now: boolean) => void;
  /**
   * Pinned on this visit, its moment has landed: the icon in its place and the menu's room shut,
   * as the step says it's pinned, for what's beside it and the bar to say so with it.
   */
  onLanded?: () => void;
  /** On to the practice run; `finished` says whether this step is done. */
  onContinue: (finished: boolean) => void;
}) {
  // Nothing shows until the browser has said, so the title never changes as the page opens.
  const [pinned, setPinned] = useState<Pinned>();
  // Pinned while the step is open: SPEC 4.1's medium moment plays, once.
  const [landing, setLanding] = useState(false);
  const said = useRef(onPinned);
  useEffect(() => {
    said.current = onPinned;
  });
  useEffect(() => {
    let open = true;
    void isPinned(toolbar).then((answer) => {
      if (!open) return;
      const now = answer === undefined ? 'unknown' : answer ? 'yes' : 'no';
      setPinned(now);
      if (now === 'yes') said.current(false);
    });
    return () => {
      open = false;
    };
  }, [toolbar]);
  // Listening, and asking each second, only while it isn't pinned yet; leaving the step stops it.
  useEffect(() => {
    if (pinned !== 'no') return;
    return whenPinned(toolbar, () => {
      setPinned('yes');
      setLanding(true);
      said.current(true);
    });
  }, [pinned, toolbar]);
  // Pinned on this visit, the step says so once the drawing has (DESIGN 5.4, "Pin it"): the icon
  // travels to its place and lands, the menu's room closes, and only then do the steps' checks
  // pop, "fillfree is pinned." sweep in and its way on rise, each where it stays.
  const [announced, setAnnounced] = useState(false);
  const landed = useRef(onLanded);
  useEffect(() => {
    landed.current = onLanded;
  });
  useEffect(() => {
    if (!landing) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const later = setTimeout(
      () => {
        setAnnounced(true);
        landed.current?.();
      },
      still ? 0 : timeOf('--moment-travel', 600) + timeOf('--duration-slow', 320),
    );
    return () => {
      clearTimeout(later);
    };
  }, [landing]);
  const finished = pinned === 'yes' || pinned === 'unknown';
  useEnterToContinue(() => {
    onContinue(finished);
  }, pinned !== undefined);
  if (pinned === undefined) return null;
  const done = pinned === 'yes';
  const titled = done && (!landing || announced);
  return (
    <StepPage
      bar={bar}
      {...(beside !== undefined && { beside })}
      // The step's display headline, lowercase (DESIGN 4).
      title={
        titled ? (
          <>
            fillfree is{' '}
            <Highlighter size="step" {...(landing ? { sweepAt: 0 } : {})}>
              pinned.
            </Highlighter>
          </>
        ) : (
          <>
            pin it to your <Highlighter size="step">toolbar.</Highlighter>
          </>
        )
      }
      lead={
        titled
          ? 'It’s in your toolbar now, one click away on any job page.'
          : 'Then fillfree is one click away on any job page.'
      }
    >
      <PinDrawing pinned={done} landing={landing} browser={browser} />
      <ol className={styles['steps']} aria-label="How to pin fillfree">
        {PIN_STEPS[browser].map((words, index) => (
          <li key={words} className={styles['step']}>
            {/* Pinned, a checked disc covers the number in its place, as a step marker swaps
                ring for check (DESIGN 5.4); pinned on this visit, it pops in over the number, so
                the place is never empty. */}
            <span className={styles['marker']} aria-hidden="true">
              {index + 1}
              {titled && (
                <span
                  className={`${styles['disc'] ?? ''} ${landing ? (moment['pop'] ?? '') : ''}`}
                  {...(landing ? at(index === 0 ? 0 : 1) : {})}
                >
                  <svg className={styles['check']} viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </span>
              )}
            </span>
            {words}
          </li>
        ))}
      </ol>
      {!done && (
        <p className={styles['note']}>
          {/* Listening: a dot in the accent, as a live thing is marked, breathing for as long as
              the page watches for the pin (DESIGN 5.4's one loop). */}
          {pinned === 'no' && <span className={styles['listening']} aria-hidden="true" />}
          {pinned === 'no'
            ? 'This page notices the moment it’s pinned, with nothing more to click.'
            : 'This browser doesn’t say when it’s pinned, so continue once it is.'}
        </p>
      )}
      {/* Said to screen readers as it happens; the title says it to everyone else. */}
      <p role="status" className={styles['said']}>
        {done ? 'fillfree is pinned.' : ''}
      </p>
      {/* Its way on comes in with the title, once the menu's room has shut, so it rises where it
          stays rather than riding up with the steps. */}
      <div
        className={`${styles['actions'] ?? ''} ${titled && landing ? (moment['up'] ?? '') : ''}`}
        {...(titled && landing ? at(1) : {})}
      >
        {done ? (
          titled && (
            <Button
              variant="primary"
              onPress={() => {
                onContinue(true);
              }}
            >
              Try it on a practice form
            </Button>
          )
        ) : pinned === 'unknown' ? (
          <Button
            variant="primary"
            onPress={() => {
              onContinue(true);
            }}
          >
            Continue
          </Button>
        ) : (
          <Button
            variant="link"
            onPress={() => {
              onContinue(false);
            }}
          >
            Continue without pinning
          </Button>
        )}
      </div>
    </StepPage>
  );
}
