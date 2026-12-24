import { useId } from 'react';
import { FitView } from '../feed/FitView';
import type { FitHere } from './fit-here';
import styles from './how-you-fit.module.css';

/**
 * How the person fits the job beside the panel, while there's no form to fill (DESIGN 7, "How they
 * fit, beside a posting"): what the Jobs page says of the same fit, under the letter page's name
 * for it, after whatever leads on from here.
 */
export function HowYouFit({ fit }: { fit: FitHere }) {
  const heading = useId();
  return (
    <section className={styles['part']} aria-labelledby={heading} data-glide="fit">
      <h2 id={heading} className={styles['heading']}>
        How you fit this job
      </h2>
      <FitView fit={fit} named={fit.named} />
    </section>
  );
}
