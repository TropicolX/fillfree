import { useId } from 'react';
import {
  Button as AriaButton,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
} from 'react-aria-components';
import { ChoiceBox } from '../../ui/components/Choice';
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
  onOpen,
}: {
  name: string;
  /** The choice that unsets it: "Any level". */
  any: string;
  options: readonly FilterOption<T>[];
  /** What to know of its choices, under them. */
  note?: string | undefined;
  value: T | undefined;
  onChange: (value: T | undefined) => void;
  onOpen?: () => void;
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
      onOpenChange={(isOpen) => {
        if (isOpen) onOpen?.();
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

/**
 * A filter that takes several choices at once: its list stays open as they're ticked, and its pill
 * says one by name, two as "Intern and junior", and more by how many, "3 levels". Its "any" choice
 * unticks the others, and is ticked where none of them is.
 */
export function FilterPicks<T extends string>({
  name,
  any,
  many,
  options,
  values,
  onChange,
  onOpen,
}: {
  name: string;
  /** The choice that unsets it: "Any level". */
  any: string;
  /** What more than two are, counted: "levels". */
  many: string;
  options: readonly FilterOption<T>[];
  values: readonly T[] | undefined;
  /** What's ticked now, in the options' order; nothing where none is. */
  onChange: (values: readonly T[] | undefined) => void;
  onOpen?: () => void;
}) {
  const chosen = options.filter(({ id }) => values?.includes(id));
  const none = chosen.length === 0;
  return (
    <Select
      aria-label={name}
      selectionMode="multiple"
      value={none ? [ANY] : chosen.map(({ id }) => id)}
      onChange={(keys) => {
        // "Any" pressed while others are ticked takes their place; they take its as one is ticked.
        const ticked =
          !none && keys.includes(ANY) ? [] : options.filter(({ id }) => keys.includes(id));
        onChange(ticked.length === 0 ? undefined : ticked.map(({ id }) => id));
      }}
      onOpenChange={(isOpen) => {
        if (isOpen) onOpen?.();
      }}
      className={styles['filter']}
    >
      <AriaButton className={styles['pill']} data-set={!none || undefined}>
        <SelectValue className={styles['pillWords']}>
          {() => (none ? name : pickedWords(chosen, many))}
        </SelectValue>
        <Chevron />
      </AriaButton>
      <PillList items={[{ id: ANY, label: any }, ...options]} ticks />
    </Select>
  );
}

function pickedWords(chosen: readonly FilterOption<string>[], many: string): string {
  if (chosen.length > 2) return `${String(chosen.length)} ${many}`;
  const [first = '', second] = chosen.map(({ short, label }) => short ?? label);
  return second === undefined ? first : `${first} and ${second.toLowerCase()}`;
}

/** A pill's floating list, under it, each choice ticked in a box or the one chosen with a check. */
export function PillList({
  items,
  note,
  ticks = false,
}: {
  items: readonly { id: string; label: string }[];
  note?: string | undefined;
  /** Several can be chosen. */
  ticks?: boolean;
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
                {ticks && <ChoiceBox isSelected={isSelected} />}
                <span className={select['itemLabel']}>{option.label}</span>
                {isSelected && !ticks && (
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
