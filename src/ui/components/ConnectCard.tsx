import { useId, type ReactNode } from 'react';
import { Highlighter } from './Brand';
import styles from './connect-card.module.css';

/** How a connect card looks: open to connect, connected, or not something this device can use. */
export type ConnectLook = 'open' | 'connected' | 'unavailable';

/**
 * One way to give fillfree an AI (DESIGN.md section 7, "Setup on their own paper"): who it's for or
 * what it is, one plain line on what it costs, and its button beside them. `small`, one of several
 * in a grid, has its button under its words. Once connected, "Connected" on the highlighter says
 * how it's in use in the button's place; one this device can't use says why, and has no button.
 */
export function ConnectCard({
  title,
  line,
  look = 'open',
  inUse,
  action,
  small = false,
}: {
  title: string;
  /** What it is and what it costs, in one plain line (SPEC 4.1), or why it can't be used here. */
  line: ReactNode;
  look?: ConnectLook;
  /** Once connected, how it's in use: "using its free models". */
  inUse?: ReactNode;
  /** The card's button, or a line on what's happening now. */
  action?: ReactNode;
  small?: boolean;
}) {
  const id = useId();
  return (
    <div
      className={styles['card']}
      data-look={look}
      data-small={small || undefined}
      role="group"
      aria-labelledby={id}
    >
      <div className={styles['head']}>
        <h2 id={id} className={styles['title']}>
          {title}
        </h2>
        <div className={styles['line']}>{line}</div>
      </div>
      {look === 'connected' ? (
        <p className={styles['inUse']}>
          <Highlighter size="label">Connected</Highlighter> {inUse}
        </p>
      ) : (
        look === 'open' && action !== undefined && <div className={styles['action']}>{action}</div>
      )}
    </div>
  );
}
