import { useState } from 'react';
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import type { JobSearch } from '../../jobs/search';
import { Button } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { Field } from '../../ui/components/Field';
import { Select } from '../../ui/components/Select';
import { Chevron } from './FilterPill';
import styles from './search.module.css';

/** An amount as the pill says it: "$120,000", "£50,000". */
const amount = (atLeast: number, currency: string) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  }).format(atLeast);

/** The pay filter's pill: its name, or what it's set to. */
export const payWords = ({ pay, showsPay }: JobSearch): string | undefined =>
  pay === undefined
    ? showsPay === true
      ? 'Shows pay'
      : undefined
    : `${amount(pay.atLeast, pay.currency)}+ a year`;

/** What the pay filter changes. */
type PayPart = Pick<JobSearch, 'pay' | 'showsPay'>;

/**
 * The Jobs page's pay filter (DESIGN 7, "The Jobs page's search"): a pill opening a small panel,
 * "At least" an amount a year in a currency, and "Only jobs that show pay". The list follows as
 * they type; "Done" closes it.
 */
export function PayFilter({
  search,
  currencies,
  onChange,
}: {
  search: JobSearch;
  /** The currencies the jobs that show pay are paid in, the commonest first. */
  currencies: readonly string[];
  onChange: (part: PayPart) => void;
}) {
  const said = payWords(search);
  return (
    <DialogTrigger>
      <AriaButton className={styles['pill']} data-set={said !== undefined || undefined}>
        <span className={styles['pillWords']}>{said ?? 'Pay'}</span>
        <Chevron />
      </AriaButton>
      <Popover
        className={`${styles['popover'] ?? ''} ${styles['payPopover'] ?? ''}`}
        placement="bottom start"
      >
        <Dialog aria-label="Pay" className={styles['panel']}>
          {({ close }) => (
            <PayPanel search={search} currencies={currencies} onChange={onChange} close={close} />
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

/** The panel's fields, drawn afresh each time it opens, so they start from the search as it is. */
function PayPanel({
  search,
  currencies,
  onChange,
  close,
}: {
  search: JobSearch;
  currencies: readonly string[];
  onChange: (part: PayPart) => void;
  close: () => void;
}) {
  const offered =
    search.pay === undefined || currencies.includes(search.pay.currency)
      ? currencies
      : [search.pay.currency, ...currencies];
  const [currency, setCurrency] = useState(search.pay?.currency ?? offered[0] ?? 'USD');
  const [typed, setTyped] = useState(search.pay === undefined ? '' : String(search.pay.atLeast));
  const payAtLeast = (words: string, paidIn: string) => {
    const digits = words.replace(/[^\d]/g, '').slice(0, 12);
    const atLeast = Number(digits);
    onChange({
      pay: digits === '' || atLeast === 0 ? undefined : { atLeast, currency: paidIn },
      showsPay: search.showsPay,
    });
  };
  return (
    <>
      {offered.length === 0 ? (
        <p className={styles['panelLine']}>No job here shows its pay yet.</p>
      ) : (
        <>
          <div className={styles['payRow']}>
            <Field
              label="At least"
              inputMode="numeric"
              value={typed}
              onChange={(words) => {
                setTyped(words);
                payAtLeast(words, currency);
              }}
            />
            <Select
              label="Currency"
              options={offered.map((code) => ({ id: code, label: code }))}
              value={currency}
              onChange={(key) => {
                if (typeof key !== 'string') return;
                setCurrency(key);
                payAtLeast(typed, key);
              }}
            />
            <span className={styles['perYear']}>a year</span>
          </div>
          <Checkbox
            isSelected={search.showsPay === true}
            onChange={(shows) => {
              onChange({ pay: search.pay, showsPay: shows || undefined });
            }}
          >
            Only jobs that show pay
          </Checkbox>
        </>
      )}
      <Button variant="secondary" onPress={close}>
        Done
      </Button>
    </>
  );
}
