import type { ReactNode } from 'react';
import { Button } from '../../ui/components/Button';
import styles from './answer-once.module.css';

/**
 * What's under a card's answers, on one row while there's room: its "Save" where a press isn't the
 * whole answer, the ways to leave it, and the keys its answers take.
 */
export function CardFoot({
  save,
  onLater,
  laterWords = 'Ask me when it comes up',
  onDeclineAll,
  keys,
}: {
  save?: ReactNode;
  /** Leaves the question for a form to ask, or keeps what was said. */
  onLater: (() => void) | undefined;
  laterWords?: string | undefined;
  /** Only on the self-ID cards: "prefer not to say" to each of them. */
  onDeclineAll?: (() => void) | undefined;
  /** "Press 1 to 4". */
  keys: string | undefined;
}) {
  return (
    <div className={styles['foot']}>
      {save}
      {onLater !== undefined && (
        <Button variant="link" onPress={onLater}>
          {laterWords}
        </Button>
      )}
      {onDeclineAll !== undefined && (
        <Button variant="link" onPress={onDeclineAll}>
          Prefer not to say to all of these
        </Button>
      )}
      {keys !== undefined && <span className={styles['keys']}>{keys}</span>}
    </div>
  );
}
