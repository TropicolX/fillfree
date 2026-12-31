import { ErrorCode } from '../../errors/Failure';
import { OutcomeWords } from '../ai-sign-in/OutcomeWords';
import type { Outcome } from '../ai-sign-in/use-sign-in';
import styles from './your-ai.module.css';

/** Under a connection's row: why its test failed, or a sign-in ended without a model answering. */
export function RowOutcome({ outcome }: { outcome: Outcome }) {
  return (
    <div className={styles['result']} data-status={outcome.quiet === true ? undefined : 'failed'}>
      <p className={styles['resultWords']}>
        <OutcomeWords outcome={outcome} />
      </p>
      {outcome.code !== undefined && <ErrorCode error={{ code: outcome.code }} step="settings" />}
    </div>
  );
}
