import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button } from '../../ui/components/Button';
import { detailsIn } from './details';
import type { Proposed as Row } from './proposed';
import { bySource } from './sources';
import styles from './application.module.css';
import { writtenIn } from '../../lib/written-in';

/** Under a value fillfree shows for review, here and on Profiles' form. */
export const UNSURE = 'fillfree isn’t sure of this. Check it once it’s in.';

/**
 * A value as a person reads it: a date written as one ("2027-03-01") in words, as their browser's
 * English writes one ("1 March 2027", "March 1, 2027"), held together on one line; anything
 * else as it is. The page shows a date its own way.
 */
function readable(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const at = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return value;
  return new Intl.DateTimeFormat(writtenIn(), { dateStyle: 'long', timeZone: 'UTC' })
    .format(at)
    .replace(/\s/g, '\u00a0');
}

/**
 * What a run will put in, before the person says "Fill it" (SPEC 4.7: "shows the proposed
 * values, and fills them only after the user confirms"): a row a field, its question whole in the
 * form's words over what goes in, under a line saying where it comes from, each source once, the
 * answers kept from earlier forms first (DESIGN 7, "Kept answers at "Fill it""). What fillfree
 * isn't sure of is on the highlighter, as on "check your profile", with a line saying so. "Fill
 * it" under it is the yes. Once they've had fillfree fill a form (`fold`), what it takes from
 * their contact details is one row, "Your details", until "Show them", and again at "Hide them"
 * (DESIGN 7, "What goes in, folded once they've filled a form").
 */
export function WhatGoesIn({ rows, fold = false }: { rows: readonly Row[]; fold?: boolean }) {
  const heading = useId();
  const source = useId();
  const [shown, setShown] = useState(false);
  // At their press the keyboard goes with the link: shown, to the first of the rows, whose line
  // ends in "Hide them"; folded again, to "Show them".
  const pressed = useRef(false);
  const first = useRef<HTMLLIElement>(null);
  const show = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!pressed.current) return;
    if (shown) first.current?.focus();
    else show.current?.focus();
  }, [shown]);
  if (rows.length === 0) return null;
  const details = fold ? detailsIn(rows) : undefined;
  const toggle = (to: boolean) => {
    pressed.current = true;
    setShown(to);
  };
  const item = (row: Row) => {
    if (details?.ids.has(row.id) !== true) return <Value key={row.id} {...row} />;
    if (shown) {
      if (row.id !== details.at) return <Value key={row.id} {...row} />;
      return (
        <Value
          key={row.id}
          {...row}
          at={first}
          end={
            <Button
              variant="link"
              onPress={() => {
                toggle(false);
              }}
            >
              Hide them
            </Button>
          }
        />
      );
    }
    if (row.id !== details.at) return null;
    return (
      <li key={row.id} className={styles['leftItem']}>
        {/* "Show them" at the end of the line over the details, as "Show all" ends a folded
            log's line. */}
        <span className={styles['detailsHead']}>
          <span className={styles['why']}>Your details</span>
          <span className={styles['showThem']}>
            <Button
              ref={show}
              variant="link"
              onPress={() => {
                toggle(true);
              }}
            >
              Show them
            </Button>
          </span>
        </span>
        <span className={styles['question']}>{details.line}</span>
      </li>
    );
  };
  return (
    <section className={styles['left']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['leftTitle']}>
        What goes in
      </h2>
      <div className={styles['sources']} data-glide-rows>
        {bySource(rows).map(({ words, rows: theirs }, at) => (
          <div
            key={words}
            role="group"
            aria-labelledby={`${source}-${String(at)}`}
            className={styles['source']}
          >
            <p id={`${source}-${String(at)}`} className={styles['from']}>
              {words}
            </p>
            <ul className={styles['leftList']}>{theirs.map(item)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * One field's row: its question over what goes in, and what's said of it; the first of the
 * details shown ends its question's line in "Hide them" (`end`).
 */
function Value({
  asked,
  value,
  sure,
  said,
  at,
  end,
}: Row & { at?: RefObject<HTMLLIElement | null>; end?: ReactNode }) {
  // The question whole, as "Still to do on the page" shows it: on a row it's the label, and a cut
  // can drop what the answer means.
  const question = <span className={styles['why']}>{asked}</span>;
  return (
    <li ref={at} tabIndex={at === undefined ? undefined : -1} className={styles['leftItem']}>
      {end === undefined ? (
        question
      ) : (
        <span className={styles['detailsHead']}>
          {question}
          <span className={styles['showThem']}>{end}</span>
        </span>
      )}
      <span className={styles['question']}>
        <span className={sure ? undefined : styles['doubt']}>{readable(value)}</span>
      </span>
      {said !== undefined && <span className={styles['why']}>{said}</span>}
      {!sure && <span className={styles['why']}>{UNSURE}</span>}
    </li>
  );
}
