import { Stamp } from '../../ui/components/Stamp';
import type { Finish } from './run-words';
import styles from './run-said.module.css';

/**
 * A run's status line, in a sentence or two, and at a finish (DESIGN 7, "The finish") what was
 * done in bold over what's the person's now, with practice done's stamp landing beside it. The
 * one status element throughout, so each change is heard.
 */
export function RunSaid({ said, className }: { said: string | Finish; className?: string }) {
  return (
    <div className={styles['said']}>
      {typeof said !== 'string' && <Stamp className={styles['stamp']} />}
      <p role="status" className={className}>
        {typeof said === 'string' ? (
          said
        ) : (
          <>
            <strong className={styles['done']}>{said.done}</strong> {said.next}
          </>
        )}
      </p>
    </div>
  );
}
