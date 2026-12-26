import { useId } from 'react';
import {
  Button as AriaButton,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
} from 'react-aria-components';
import select from '../../ui/components/select.module.css';
import styles from './search.module.css';

/** The "any" choice's key: a value no filter has. */
const ANY = '*';

export interface FilterOption<T extends string> {
  id: T;
  /** Its words in the list. */
  label: string;
  /** Its words on the pill once chosen, where shorter than the list's. */
  short?: string;
}

/**
 * One of the Jobs page's filters (DESIGN 7, "The Jobs page's search"): a pill that says its name
 * until something is chosen, then the choice on the highlighter, opening a floating list that
 * starts with its "any" choice, which unsets it.
 */
export function FilterPill<T extends string>({
  name,
  any,
  options,
  note,
  value,
  onChange,
}: {
  name: string;
  /** The choice that unsets it: "Any level". */
  any: string;
  options: readonly FilterOption<T>[];
  /** What to know of its choices, under them. */
  note?: string;
  value: T | undefined;
  onChange: (value: T | undefined) => void;
}) {
  const items = [{ id: ANY, label: any }, ...options];
  const chosen = options.find(({ id }) => id === value);
  return (
    <Select
      aria-label={name}
      value={chosen === undefined ? ANY : chosen.id}
      onChange={(key) => {
        onChange(options.find(({ id }) => id === key)?.id);
      }}
      className={styles['filter']}
    >
      <AriaButton className={styles['pill']} data-set={chosen !== undefined || undefined}>
        <SelectValue className={styles['pillWords']}>
          {() => (chosen === undefined ? name : (chosen.short ?? chosen.label))}
        </SelectValue>
        <Chevron />
      </AriaButton>
      <PillList items={items} note={note} />
    </Select>
  );
}

/** A pill's floating list, under it, the chosen choice bold with a check. */
export function PillList({
  items,
  note,
}: {
  items: readonly { id: string; label: string }[];
  note?: string | undefined;
}) {
  const noted = useId();
  return (
    <Popover className={styles['popover']} placement="bottom start">
      <ListBox
        className={`${select['list'] ?? ''} ${styles['choices'] ?? ''}`}
        items={items}
        aria-describedby={note === undefined ? undefined : noted}
      >
        {(option) => (
          <ListBoxItem id={option.id} className={select['item']} textValue={option.label}>
            {({ isSelected }) => (
              <>
                <span className={select['itemLabel']}>{option.label}</span>
                {isSelected && (
                  <svg
                    className={select['check']}
                    viewBox="0 0 24 24"
                    strokeWidth="2.5"
                    aria-hidden="true"
                  >
                    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </>
            )}
          </ListBoxItem>
        )}
      </ListBox>
      {note !== undefined && (
        <p id={noted} className={styles['note']}>
          {note}
        </p>
      )}
    </Popover>
  );
}

/** The pill's chevron, in its words' colour. */
export function Chevron() {
  return (
    <svg className={styles['chevron']} viewBox="0 0 24 24" strokeWidth="2.2" aria-hidden="true">
      <path d="M6 9.5l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
