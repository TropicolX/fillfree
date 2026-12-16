import { VisuallyHidden } from 'react-aria-components';
import type { ApplicationRecord } from '../../tracker/record';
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

export function StageTrack({ record, now }: { record: ApplicationRecord; now: number }) {
  return (
    <ol className={styles['track']} aria-label="Stages">
      {trackOf(record).map(({ stage, state, at }) => (
        <li
          key={stage}
          className={styles['trackStage']}
          data-state={state}
          {...((stage === 'rejected' || stage === 'withdrawn') && { 'data-end': '' })}
          aria-current={state === 'current' ? 'step' : undefined}
        >
          <span className={styles['trackSegment']} aria-hidden="true" />
          <span className={styles['trackName']}>{STAGE_NAMES[stage]}</span>
          {/* Its line kept with no day, so every name sits on one line and the head's height
              holds from one application to the next. */}
          <span className={styles['trackDay']}>{at === undefined ? '' : shortDay(at, now)}</span>
          {state === 'upcoming' && <VisuallyHidden>not yet</VisuallyHidden>}
        </li>
      ))}
    </ol>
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
