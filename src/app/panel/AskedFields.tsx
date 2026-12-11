import type { Ask } from '../../agent/loop';
import styles from './asked-fields.module.css';

/** The most fields the card lists: the rest are counted under them. */
const MOST = 5;

/**
 * What a run stopped for the person to answer, on its card (DESIGN 6, "The agent's stop for the
 * person's answers"): each field in the page's order, quoted in the form's own words, five at
 * most with the rest counted, as every one is ringed on the page while the card shows; or, where
 * its AI named no field on the page, its words, said to be its own, so they're never taken for
 * the form's.
 */
export function AskedFields({ ask }: { ask: Ask }) {
  if ('said' in ask) {
    return (
      <div className={styles['said']}>
        <span className={styles['whose']}>In your AI’s words</span>
        <p className={styles['words']}>{ask.said}</p>
      </div>
    );
  }
  const shown = ask.fields.slice(0, MOST);
  const more = ask.fields.length - shown.length;
  return (
    <div className={styles['asked']}>
      <ul className={styles['fields']}>
        {shown.map(({ id, words }) => (
          <li key={id} className={styles['field']}>
            “{words}”
          </li>
        ))}
      </ul>
      {more > 0 && <p className={styles['more']}>And {String(more)} more, ringed on the page.</p>}
    </div>
  );
}
