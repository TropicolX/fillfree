import { Button as AriaButton, Select, SelectValue } from 'react-aria-components';
import { Chevron, PillList } from './FilterPill';
import type { JobsOrder } from '../../job-board/job-list';
import styles from './search.module.css';

const ORDERS: readonly { id: JobsOrder; label: string }[] = [
  { id: 'newest', label: 'Newest first' },
  { id: 'fit', label: 'Best fit first' },
];

/**
 * The Jobs list's order (DESIGN 7, "The Jobs head"): a pill at the count line's end that says
 * the order, opening a floating list of both, as the search's filters do.
 */
export function OrderPill({
  order,
  onChange,
}: {
  order: JobsOrder;
  onChange: (order: JobsOrder) => void;
}) {
  return (
    <Select
      aria-label="Order"
      value={order}
      onChange={(key) => {
        onChange(key === 'fit' ? 'fit' : 'newest');
      }}
      className={styles['filter']}
    >
      <AriaButton className={styles['pill']}>
        <SelectValue className={styles['pillWords']} />
        <Chevron />
      </AriaButton>
      <PillList items={ORDERS} />
    </Select>
  );
}
