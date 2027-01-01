import { Failure } from '../../errors/Failure';
import type { Pointed } from '../../feed/pointed-at';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import styles from './feed.module.css';
import { asksWhere, lookFailure, lookWords, type LookingFor, whereWords } from './look-for-words';
import { LookThere } from './LookThere';

/*
 * A company fillfree doesn't know, and the press that looks for its jobs (DESIGN 7, "A company by
 * its name").
 */

/** The way on: to look for it by its name. */
export const onwards = ({ is }: LookingFor, onLook: () => void) => ({
  label: 'Look for them',
  onPress: onLook,
  pending: is === 'looking',
  working: 'Looking',
});

/** After the last of a few jobs, which may only have its name in them. */
export function LookForThem({
  looking,
  onLook,
}: {
  looking: LookingFor;
  onLook: (pointed?: Pointed) => void;
}) {
  const { label, onPress, pending, working } = onwards(looking, () => {
    onLook();
  });
  const error = lookFailure(looking);
  if (asksWhere(looking)) {
    return (
      <div className={styles['whereItIs']} data-glide data-fades-out>
        <p className={styles['range']}>{lookWords(looking)}</p>
        <p className={styles['range']}>{whereWords(looking)}</p>
        <LookThere looking={looking} onLook={onLook} />
      </div>
    );
  }
  return (
    <>
      <div className={styles['elsewhere']} data-glide data-fades-out>
        <p className={styles['range']}>{lookWords(looking)}</p>
        <NeedsInternet>
          <Button variant="link" isPending={pending} working={working} onPress={onPress}>
            {label}
          </Button>
        </NeedsInternet>
      </div>
      {error && <Failure error={error} step="jobs" className={styles['problem']} />}
    </>
  );
}
