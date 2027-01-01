import { useContext } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { TargetBar, useFilling } from '../../ui/components/Progress';
import { weekWords } from '../applications/head-words';
import type { FinishSends } from './finish-week';
import styles from './finish-week.module.css';

/**
 * Under the finish card's words (DESIGN 7, "The finish", its week): "I sent it" as the card's
 * outline pill, where the page has an application not yet sent, then the week as the head's bar
 * has it, in the card's colours, "1 of 5 sent this week" or the count alone with no goal. A send
 * while the card shows fills its segment.
 */
export function FinishWeek({
  week,
  onSent,
  sending = false,
  unsent = false,
}: Omit<FinishSends, 'sent'>) {
  const shown = useContext(ShownAt);
  const words = week === undefined ? undefined : weekWords(week.sent, week.goal);
  // The segment a send has filled since the card first showed.
  const filling = useFilling(week?.sent);
  if (onSent === undefined && words === undefined) return null;
  return (
    <div className={styles['week']}>
      {onSent !== undefined && (
        <div className={styles['sentIt']}>
          <Button variant="secondary" isPending={sending} working="Saving" onPress={onSent}>
            I sent it
          </Button>
          {unsent && <Failure error={ERRORS.sentUnkept} {...shown} />}
        </div>
      )}
      {week !== undefined && words !== undefined && (
        <div className={styles['count']}>
          {week.goal !== null && (
            <div className={styles['bar']}>
              <TargetBar
                done={week.sent}
                of={week.goal}
                {...(filling === undefined ? {} : { filling })}
              />
            </div>
          )}
          <p className={styles['words']}>{words}</p>
        </div>
      )}
    </div>
  );
}
