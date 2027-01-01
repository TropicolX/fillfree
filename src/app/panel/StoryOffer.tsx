import { useContext, useEffect, useId, useRef } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import styles from './story-offer.module.css';

/**
 * Where an offer stands: asked, being kept, kept, or a keep that failed and can be tried again.
 */
export type OfferState = 'offered' | 'keeping' | 'kept' | 'failed';

interface StoryOfferProps {
  /** The new facts in what they wrote, each as they wrote it (`newFacts`). */
  facts: readonly string[];
  state: OfferState;
  /** "Keep it": one story of these facts, each confirmed. */
  onKeep: () => void;
  /** "No thanks". */
  onDrop: () => void;
}

/**
 * "Keep this as a story?" (SPEC 4.14's passive capture; DESIGN 6): the new facts in an answer
 * they typed or a draft they changed, offered to keep, under the card that comes next. A quiet
 * block, not a card: it stops nothing. Kept, it says so with a check by each fact, and its
 * heading takes the keyboard, as the button pressed is gone. While it's being kept, neither
 * button does anything, so a second press keeps no second story; "Keep it"
 * keeps the keyboard meanwhile, for a keep that fails to be tried again from it.
 */
export function StoryOffer({ facts, state, onKeep, onDrop }: StoryOfferProps) {
  const heading = useId();
  const shown = useContext(ShownAt);
  const title = useRef<HTMLHeadingElement>(null);
  // Whether "Keep it" was pressed here, so the heading takes focus only from it.
  const pressed = useRef(false);
  const kept = state === 'kept';
  const keeping = state === 'keeping';

  useEffect(() => {
    if (kept && pressed.current) title.current?.focus();
  }, [kept]);

  return (
    <section className={styles['offer']} aria-labelledby={heading} aria-busy={keeping}>
      <h2 id={heading} ref={title} tabIndex={-1} className={styles['title']}>
        {kept ? 'Kept as a story' : 'Keep this as a story?'}
      </h2>
      <ul className={styles['facts']}>
        {facts.map((fact) => (
          <li key={fact} className={styles['fact']}>
            {kept && (
              <svg
                className={styles['check']}
                viewBox="0 0 24 24"
                strokeWidth="2.2"
                aria-hidden="true"
              >
                <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
            <span>“{fact}”</span>
          </li>
        ))}
      </ul>
      {!kept && (
        <>
          <p className={styles['why']}>fillfree can use it in later answers.</p>
          {state === 'failed' && (
            <Failure error={ERRORS.storyKept} className={styles['failed']} {...shown} />
          )}
          <div className={styles['actions']}>
            <Button
              variant="secondary"
              isPending={keeping}
              working="Keeping it"
              onPress={() => {
                pressed.current = true;
                onKeep();
              }}
            >
              Keep it
            </Button>
            <Button variant="link" isDisabled={keeping} onPress={onDrop}>
              No thanks
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
