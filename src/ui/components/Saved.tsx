import { DrawnCheck } from './DrawnCheck';
import { at, type Stagger } from './moment';
import moment from './moment.module.css';
import styles from './saved.module.css';

/**
 * What was just kept by itself: a check that draws itself, then how, as "Saved" or "Fixed"
 * (DESIGN.md section 6, "Saved"). As it `lands` it comes in, `after` as many staggers.
 */
export function Saved({
  how = 'Saved',
  lands,
  after = 0,
}: {
  how?: string;
  lands: boolean;
  after?: Stagger;
}) {
  return (
    <span
      className={`${styles['saved'] ?? ''} ${lands ? (moment['in'] ?? '') : ''}`}
      {...(lands ? at(after) : {})}
    >
      <DrawnCheck />
      {how}
    </span>
  );
}
