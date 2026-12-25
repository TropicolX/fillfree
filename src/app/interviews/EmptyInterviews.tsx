import { useId } from 'react';
import { Slot } from '../../ui/components/Slot';
import parts from '../applications/application.module.css';
import styles from './interviews.module.css';

/*
 * The Interviews page with none yet (DESIGN 7, "An empty page shows what comes"): "Coming up" as
 * it will be, an interview card's slot under it, and what lands there.
 */
export function EmptyInterviews() {
  const named = useId();
  return (
    <div className={styles['page']}>
      <section className={parts['part']} aria-labelledby={named}>
        <h2 id={named} className={parts['partTitle']}>
          Coming up
        </h2>
        <Slot className={styles['cardSlot']}>
          <Slot line className={styles['whenSlot']} />
          <Slot line className={styles['whatSlot']} />
          <Slot line className={styles['whereSlot']} />
          <span className={styles['waysSlot']}>
            <Slot line className={styles['readySlot']} />
            <Slot line className={styles['changeSlot']} />
          </span>
        </Slot>
        <p className={styles['next']}>
          An interview you add, or one in your calendar with a company on your board, lands here
          with a way to get ready for it.
        </p>
      </section>
    </div>
  );
}
