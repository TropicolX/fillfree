import { useContext } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import type { Shared } from './seen';
import styles from './application.module.css';

/**
 * The last how-you-work answer kept on this page for the profile forms get alone, where there are
 * others, with the link that keeps it for every profile, or for that one again (DESIGN 6, "For
 * every profile"). What it says is read out as it changes.
 */
export function KeptFor({
  shared,
  onShare,
}: {
  shared: Shared;
  onShare: (every: boolean) => void;
}) {
  const shown = useContext(ShownAt);
  const { name, every, state } = shared;
  return (
    <div className={styles['keptFor']} aria-busy={state === 'saving'}>
      <p aria-live="polite" className={styles['reading']}>
        {every ? 'Kept for every profile.' : `Your answer on how you work is kept for ${name}.`}
      </p>
      {state === 'failed' && (
        <Failure
          error={ERRORS.sharedUnchanged}
          role="status"
          className={styles['refused']}
          {...shown}
        />
      )}
      <div className={styles['takeBack']}>
        <Button
          variant="link"
          isDisabled={state === 'saving'}
          onPress={() => {
            onShare(!every);
          }}
        >
          {every ? `Keep it for ${name} only` : 'Keep it for every profile'}
        </Button>
      </div>
    </div>
  );
}
