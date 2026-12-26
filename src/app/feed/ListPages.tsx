import type { PageOf } from '../../lib/pages';
import { figure } from '../../lib/written-in';
import { Pages } from '../../ui/components/Pages';
import styles from './feed.module.css';
import { jobsCount } from './jobs-count';

/**
 * The line under a list of more than one page (DESIGN 7, "The jobs in pages"): which of the jobs
 * are on this one, and the way to each of the others.
 */
export function ListPages({
  at: { page, pages, from, to },
  count,
  addressOf,
  onTurn,
}: {
  at: PageOf;
  /** How many jobs every page has. */
  count: number;
  addressOf: (page: number) => string;
  /** Says a press is turning to a page here, before its address is opened. */
  onTurn: (page: number) => void;
}) {
  if (pages === 1) return null;
  const first = from + 1 === to ? '' : `${figure(from + 1)} to `;
  return (
    <div className={styles['pages']} data-glide data-fades-out>
      <p className={styles['range']}>{`${first}${figure(to)} of ${jobsCount(count)}`}</p>
      <Pages page={page} pages={pages} addressOf={addressOf} onTurn={onTurn} />
    </div>
  );
}
