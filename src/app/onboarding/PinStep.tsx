import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import type { Profile } from '../../profiles/profile';
import { at, timeOf } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { Waiting } from '../../ui/components/Waiting';
import { OwnPaper } from './OwnPaper';
import { useEnterToContinue } from './enter';
import { PIN_STEPS, type Browser } from './pin-words';
import { PinDrawing } from './PinDrawing';
import { isPinned, whenPinned, type ToolbarApi } from './pinned';
import styles from './pin-step.module.css';
import { Acts, StepPage } from './StepPage';

/** What the browser says of fillfree's place on the toolbar, or that it can't say. */
type Pinned = 'yes' | 'no' | 'unknown';

/**
 * Setup's "your toolbar" (SPEC 4.1, step 6): where the extensions menu is and what pins fillfree in
 * it, in this browser's own words, with the toolbar drawn across the desk, and the moment it's
 * pinned, noticed with nothing to press. Pinned, the step is finished; going on without leaves it in
 * "finish setting up". Where the browser can't say, "Continue" finishes it.
 */
export function PinStep({
  bar,
  own,
  toolbar,
  browser,
  onPinned,
  onLanded,
  onContinue,
}: {
  bar: ReactNode;
  /** Their own paper, which the drawn toolbar's menu hangs over. */
  own: Profile | undefined;
  toolbar: ToolbarApi;
  browser: Browser;
  /** The step is finished; `now` says whether it was pinned on this visit, for its moment. */
  onPinned: (now: boolean) => void;
  /**
   * Pinned on this visit, its moment has landed: the icon in its place and the menu's room shut,
   * as the step says it's pinned, for the bar to say so with it.
   */
  onLanded?: () => void;
  /** On to the practice run; `finished` says whether this step is done. */
  onContinue: (finished: boolean) => void;
}) {
  // None until the browser has said, moments after the step comes in.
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
  const isPinnedNow = pinned === 'yes';
  const titled = isPinnedNow && (!landing || announced);
  return (
    <StepPage
      bar={bar}
      state={titled ? 'pinned' : 'waiting'}
      title={
        titled ? (
          <>
            fillfree is{' '}
            <Highlighter size="setup" {...(landing ? { sweepAt: 3 } : {})}>
              pinned.
            </Highlighter>
          </>
        ) : (
          'pin it to your toolbar.'
        )
      }
      lead={
        titled
          ? 'It’s in your toolbar now, one press away on any job page.'
          : 'Then fillfree is one press away on any job page.'
      }
      // Said as it happens, before the title comes to say it to everyone else.
      says={isPinnedNow ? 'fillfree is pinned.' : ''}
      deskAs="part"
      desk={
        <div className={styles['desk']}>
          <OwnPaper className={styles['own']} profile={own} />
          <PinDrawing
            className={styles['drawing']}
            pinned={isPinnedNow}
            landing={landing}
            browser={browser}
          />
        </div>
      }
    >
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
      {/* The browser says within moments whether it's pinned: what there is to press waits for it,
          so nothing that's pressed here is ever swapped for something else. */}
      {pinned === 'no' && (
        <div className={styles['waits']}>
          <Waiting>Waiting for you to pin it</Waiting>
          <Button
            variant="link"
            onPress={() => {
              onContinue(false);
            }}
          >
            Go on without pinning
          </Button>
        </div>
      )}
      {pinned === 'unknown' && (
        <>
          <p className={styles['note']}>
            Continue once it’s pinned. This browser doesn’t say when.
          </p>
          <Acts>
            <Button
              variant="primary"
              big
              onPress={() => {
                onContinue(true);
              }}
            >
              Continue
            </Button>
          </Acts>
        </>
      )}
      {titled && (
        <Acts>
          <Button
            variant="primary"
            big
            onPress={() => {
              onContinue(true);
            }}
          >
            Try it on a practice form
          </Button>
        </Acts>
      )}
    </StepPage>
  );
}
