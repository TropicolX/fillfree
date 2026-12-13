import { useLayoutEffect, useRef, useState } from 'react';
import {
  type KeptInterview,
  type KeptInterviews,
  WENT,
  type Went,
} from '../../calendars/kept-interviews';
import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button } from '../../ui/components/Button';
import { Segmented } from '../../ui/components/Tabs';
import { focusOnceReachable } from '../../ui/focus-once-reachable';
import { WENT_WORDS } from './interview-words';
import styles from './application.module.css';

/*
 * "How did it go?" on the card of an interview that's over (DESIGN 7, "After it"): a segmented
 * choice, each kept as it's made and lit once it's kept. It stays while they're on the page, as
 * arrow keys choose; on a later visit the card says what they chose, with "Change" bringing the
 * choice back. A choice not kept leaves the pills as they were and says so under them.
 */

/** "How did it go?" on a card: what they said, and what keeps a choice. */
export interface Rating {
  went: Went | undefined;
  /** Keeps how it went: false where it's gone meanwhile; rejected where it isn't kept. */
  onRate: (went: Went) => Promise<boolean>;
}

/** An interview's "How did it go?" as its card offers it, its choice kept through `changes`. */
export function ratingFor(interview: KeptInterview, changes: Pick<KeptInterviews, 'rate'>): Rating {
  return { went: interview.went, onRate: (went) => changes.rate(interview.uid, went) };
}

const OPTIONS = WENT.map((id) => ({ id, title: WENT_WORDS[id].pill }));

export function HowItWent({
  rating,
  describedBy,
}: {
  rating: Rating;
  /** The id of its card's line saying when it was, which tells one card's from another's. */
  describedBy: string;
}) {
  // Nothing said yet, it's open; once open, it stays for the visit.
  const [open, setOpen] = useState(rating.went === undefined);
  const [failed, setFailed] = useState<ErrorEntry | undefined>(undefined);
  const part = useRef<HTMLDivElement>(null);
  /** "Change" was pressed: the lit pill takes focus once it shows. */
  const changing = useRef(false);
  useLayoutEffect(() => {
    if (!changing.current || part.current === null) return;
    changing.current = false;
    focusOnceReachable(part.current.querySelector<HTMLElement>('input:checked'));
  });

  const rate = async (went: Went) => {
    try {
      await rating.onRate(went);
      setFailed(undefined);
    } catch (error) {
      logger.error('Interviews: how an interview went couldn’t be saved', error);
      setFailed(ERRORS.interviewWentUnsaved);
    }
  };

  if (!open && rating.went !== undefined) {
    return (
      <p className={styles['wentSaid']}>
        <span>{WENT_WORDS[rating.went].pill}</span>
        <Button
          variant="link"
          aria-label="Change how it went"
          aria-describedby={describedBy}
          onPress={() => {
            changing.current = true;
            setOpen(true);
          }}
        >
          Change
        </Button>
      </p>
    );
  }
  return (
    <div ref={part} className={styles['howItWent']}>
      <span className={styles['howItWentLabel']} aria-hidden="true">
        How did it go?
      </span>
      <Segmented
        label="How did it go?"
        options={OPTIONS}
        // Lit as kept: a choice not kept leaves the pills as they were.
        value={rating.went}
        describedBy={describedBy}
        onChange={(id) => {
          const went = WENT.find((each) => each === id);
          if (went !== undefined) void rate(went);
        }}
      />
      {failed !== undefined && (
        <Failure error={failed} step="interviews" className={styles['problem']} />
      )}
    </div>
  );
}
