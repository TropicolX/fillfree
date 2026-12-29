import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { CHANGE_FEED } from '../router';
import styles from './feed.module.css';
import { lookWords, type LookingFor } from './look-for-words';

/*
 * A company fillfree doesn't know, and the press that looks for its jobs (DESIGN 7, "A company by
 * its name").
 */

/** Why a look came to nothing, where it wasn't that there's no such company. */
export function lookFailure({ is }: LookingFor): ErrorEntry | undefined {
  if (is === 'no-answer') return ERRORS.companyUnasked;
  return is === 'unkept' ? ERRORS.companyUnkept : undefined;
}

/** The way on: to look for it, or once it isn't found, to where it's added by its page. */
export function onwards({ is }: LookingFor, onLook: () => void) {
  if (is === 'not-found') {
    return {
      label: 'Add its page',
      onPress: () => {
        location.assign(CHANGE_FEED);
      },
    };
  }
  return { label: 'Look for them', onPress: onLook, pending: is === 'looking' };
}

/** After the last of a few jobs, which may only have its name in them. */
export function LookForThem({ looking, onLook }: { looking: LookingFor; onLook: () => void }) {
  const { label, onPress, pending } = { pending: false, ...onwards(looking, onLook) };
  const error = lookFailure(looking);
  return (
    <>
      <div className={styles['elsewhere']} data-glide data-fades-out>
        <p className={styles['range']}>{lookWords(looking)}</p>
        <Button variant="link" isPending={pending} onPress={onPress}>
          {label}
        </Button>
      </div>
      {error && <Failure error={error} step="jobs" className={styles['problem']} />}
    </>
  );
}
