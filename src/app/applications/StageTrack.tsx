import { VisuallyHidden } from 'react-aria-components';
import type { ApplicationRecord, Stage } from '../../tracker/record';
import moment from '../../ui/components/moment.module.css';
import { Skeleton } from '../../ui/components/Skeleton';
import { shortDay } from '../short-day';
import { STAGE_NAMES } from './board';
import { trackOf } from './stage-track';
import styles from './application.module.css';

/*
 * Where an application stands, in its page's head (DESIGN, "An application's page", "The stage
 * track"): each stage on its way a segment as the side panel's bar draws one, its name under it
 * and the day it got there under that.
 */

const PLACES = 5;

export function StageTrack({
  record,
  now,
  reached,
}: {
  record: ApplicationRecord;
  now: number;
  /**
   * The stage a move from the page just took it on to, further along the way: its segment fills
   * from the left once it's the one it's at, and Offer then pops (DESIGN, "The stage track").
   */
  reached?: Stage | undefined;
}) {
  return (
    <ol className={styles['track']} aria-label="Stages">
      {trackOf(record).map(({ stage, state, at: day }) => (
        <li
          key={stage}
          className={styles['trackStage']}
          data-state={state}
          {...((stage === 'rejected' || stage === 'withdrawn') && { 'data-end': '' })}
          aria-current={state === 'current' ? 'step' : undefined}
          {...(state === 'current' &&
            stage === reached &&
            stage === 'offer' && { 'data-offered': '' })}
        >
          <Segment filling={state === 'current' && stage === reached} />
          <span className={styles['trackName']}>{STAGE_NAMES[stage]}</span>
          {/* Its line kept with no day, so every name sits on one line and the head's height
              holds from one application to the next. */}
          <span className={styles['trackDay']}>{day === undefined ? '' : shortDay(day, now)}</span>
          {state === 'upcoming' && <VisuallyHidden>not yet</VisuallyHidden>}
        </li>
      ))}
    </ol>
  );
}

/**
 * A stage's segment. Just reached, it's the track's tint with the highlighter filling it from the
 * left (`--moment-segment`).
 */
function Segment({ filling }: { filling: boolean }) {
  return (
    <span
      className={styles['trackSegment']}
      aria-hidden="true"
      {...(filling && { 'data-filling': '' })}
    >
      {filling && <span className={`${styles['trackFill'] ?? ''} ${moment['fill'] ?? ''}`} />}
    </span>
  );
}

/** The track's place while the application is read: its segments still, its words as lines. */
export function StageTrackHeld() {
  return (
    <div className={styles['track']}>
      {Array.from({ length: PLACES }, (_, index) => (
        <div key={index} className={styles['trackStage']} data-state="upcoming">
          <span className={styles['trackSegment']} />
          <Skeleton type="small" width="medium" />
          <Skeleton type="small" width="short" />
        </div>
      ))}
    </div>
  );
}
