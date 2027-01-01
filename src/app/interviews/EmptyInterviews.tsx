import { useId } from 'react';
import { Blank } from '../../ui/components/Blank';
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
        <Blank className={styles['cardSlot']}>
          <Blank is="line" className={styles['whenSlot']} />
          <Blank is="line" className={styles['whatSlot']} />
          <Blank is="line" className={styles['whereSlot']} />
          <span className={styles['waysSlot']}>
            <Blank is="line" className={styles['readySlot']} />
            <Blank is="line" className={styles['changeSlot']} />
          </span>
        </Blank>
        <p className={styles['next']}>
          An interview you add, or one in your calendar with a company on your board, lands here
          with a way to get ready for it.
        </p>
      </section>
    </div>
  );
}
