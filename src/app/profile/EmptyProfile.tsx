import type { ReactNode } from 'react';
import { Blank } from '../../ui/components/Blank';
import panel from './profile-panel.module.css';
import styles from './profiles-page.module.css';

/*
 * The Profiles page with no profile yet (DESIGN 7, "An empty page shows what comes"): a profile's
 * rows in the page's own label column, each value a slot as long as real words would be, and what
 * fills them in.
 */
export function EmptyProfile() {
  return (
    <div className={styles['page']}>
      <div className={panel['panel']} data-framed="false">
        <Row label="Contact">
          <Entry lines={['contactName', 'contactWhere']} />
        </Row>
        <Row label="Experience">
          <Entry lines={['roleLong', 'roleWhen']} />
          <Entry lines={['roleShort', 'roleWhenShort']} />
        </Row>
        <Row label="Education">
          <Entry lines={['degree', 'degreeWhen']} />
        </Row>
        <Row label="Skills">
          <span className={panel['chips']}>
            {['skillShort', 'skill', 'skillLong', 'skillLonger'].map((each) => (
              <Blank
                key={each}
                is="mark"
                className={`${styles['skillSlot'] ?? ''} ${styles[each] ?? ''}`}
              />
            ))}
          </span>
        </Row>
        <Row label="Links">
          <Entry lines={['link']} />
        </Row>
      </div>
      <p className={styles['next']}>Your resume fills these in, and you check each one.</p>
    </div>
  );
}

/** A row as a profile has it: its label, then what's read under it. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={panel['row']}>
      <span className={panel['label']}>{label}</span>
      <div className={panel['entries']}>{children}</div>
    </div>
  );
}

/** One entry, its lines of words, each as long as `lines` names. */
function Entry({ lines }: { lines: readonly string[] }) {
  return (
    <span className={styles['entrySlots']}>
      {lines.map((each) => (
        <Blank key={each} is="line" className={styles[each]} />
      ))}
    </span>
  );
}
